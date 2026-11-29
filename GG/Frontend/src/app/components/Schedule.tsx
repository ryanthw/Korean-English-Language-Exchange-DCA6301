import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { motion } from 'motion/react';
import {
  Calendar,
  CalendarCheck,
  CalendarPlus,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  Plus,
  UserRound,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { Skeleton } from './ui/skeleton';
import { EmptyState } from './ui/empty-state';
import { ErrorBanner } from './ui/error-banner';
import { friendlyLoadError } from '@/lib/loadError';
import { getFriendsList, type FriendRow } from '@/api/friendsApi';
import { getUserAvailability, replaceUserAvailability } from '@/api/availabilityApi';
import { createMeetingApi, deleteMeetingApi, getMeetingsForUserApi, type MeetingRow } from '@/api/meetingsApi';
import {
  GRID_DAYS,
  GRID_HOURS,
  apiSlotsToGridKeys,
  availabilitySnapshot,
  gridKeysToApiSlots,
  gridTimeToApi,
  gridTimeEndApi,
  nextDateIsoForWeekday,
} from '@/lib/scheduleAvailability';
import {
  SCHEDULE_CELL_CLASS,
  SCHEDULE_CELL_HIGHLIGHT_CLASS,
  gridCellState,
  modalCellState,
  type ScheduleCellState,
} from '@/lib/scheduleCellState';

/** Legend swatch: same fill and icon as the cell, so the legend teaches the non-color cue too. */
function CellLegendItem({ state, label }: { state: ScheduleCellState; label: string }) {
  const Icon = CELL_ICON[state];
  const fill = SCHEDULE_CELL_CLASS[state]
    .split(' ')
    .filter((c) => !c.startsWith('hover:'))
    .join(' ');
  return (
    <div className="flex items-center gap-2">
      <span className={`inline-flex size-4 shrink-0 items-center justify-center rounded ${fill} ${state === 'empty' ? 'border border-border' : ''}`}>
        {Icon ? <Icon className="size-3" aria-hidden="true" /> : null}
      </span>
      <span className="text-muted-foreground">{label}</span>
    </div>
  );
}

/** Icon per cell state: the non-color cue (empty cells have none). */
const CELL_ICON: Record<ScheduleCellState, LucideIcon | null> = {
  empty: null,
  free: Check,
  meeting: CalendarCheck,
  partner: UserRound,
  both: CheckCheck,
  selected: CalendarPlus,
};

interface Meeting {
  id: string;
  partnerId: string;
  partnerName: string;
  dayOfWeek: string;
  date: string;
  time: string;
  duration: string;
  topic: string;
  user1Id: number;
  user2Id: number;
  startTimeApi: string;
}

const daysOfWeekKo = ['월요일', '화요일', '수요일', '목요일', '금요일', '토요일', '일요일'];

const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;

function formatMeetingDate(isoDate: string, lang: 'en' | 'ko') {
  const d = new Date(`${isoDate}T12:00:00`);
  if (lang === 'ko') {
    return d.toLocaleDateString('ko-KR', { year: 'numeric', month: 'numeric', day: 'numeric' });
  }
  return d.toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', year: 'numeric' });
}

function mondayOf(date: Date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay(); // 0 Sunday..6 Saturday
  const mondayDiff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + mondayDiff);
  return d;
}

function normalizeMeetingDayName(raw: string) {
  const value = String(raw || '').trim();
  if (!value) return '';
  const lowered = value.toLowerCase();
  const exact = GRID_DAYS.find((d) => d.toLowerCase() === lowered);
  if (exact) return exact;
  const short = GRID_DAYS.find((d) => d.toLowerCase().slice(0, 3) === lowered.slice(0, 3));
  if (short) return short;
  return value;
}

function normalizeMeetingTimeLabel(raw: string) {
  const m = String(raw || '').trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return String(raw || '').slice(0, 5);
  return `${String(Number(m[1])).padStart(2, '0')}:${m[2]}`;
}

/** Placeholder shaped like the availability grid (header row + one row per hour block). */
function ScheduleGridSkeleton({ label }: { label: string }) {
  return (
    <div className="space-y-1 py-2" role="status" aria-busy="true" aria-label={label}>
      {Array.from({ length: 9 }, (_, i) => (
        <div key={i} className="grid grid-cols-8 gap-1">
          {Array.from({ length: 8 }, (_, j) => (
            <Skeleton key={j} className={i === 0 ? 'h-6' : 'h-5 sm:h-6'} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function Schedule() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { userId } = useAuth();
  const { t, language } = useLanguage();
  const [view, setView] = useState<'availability' | 'meetings'>('availability');
  const [myKeys, setMyKeys] = useState<Set<string>>(new Set());
  const [friends, setFriends] = useState<FriendRow[]>([]);
  const [friendsError, setFriendsError] = useState(false);
  // 'ready' only after a successful load: autosave and editing need the saved slots first (task 038).
  const [availStatus, setAvailStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const loadAvail = availStatus === 'loading';
  const [isPaintingAvailability, setIsPaintingAvailability] = useState(false);
  const [paintAvailabilityTo, setPaintAvailabilityTo] = useState<boolean>(false);

  const [meetings, setMeetings] = useState<Meeting[]>([]);
  // 'error' only if the first load fails; a failed 10 s refresh keeps the list already on screen.
  const [meetingsStatus, setMeetingsStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [meetingsError, setMeetingsError] = useState<string | null>(null);
  const meetingsLoadedRef = useRef(false);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [modalPartnerId, setModalPartnerId] = useState('');
  const [modalPartnerKeys, setModalPartnerKeys] = useState<Set<string>>(new Set());
  const [loadModalPartner, setLoadModalPartner] = useState(false);
  // A failed partner load isn't "no availability" (task 038 review). Bumping the counter retries.
  const [modalPartnerError, setModalPartnerError] = useState(false);
  const [modalPartnerRetry, setModalPartnerRetry] = useState(0);
  const [modalSelectedDay, setModalSelectedDay] = useState<string | null>(null);
  const [modalSelectedTime, setModalSelectedTime] = useState<string | null>(null);
  const [modalTopic, setModalTopic] = useState('');
  const [scheduling, setScheduling] = useState(false);
  const [isDraggingModalSlot, setIsDraggingModalSlot] = useState(false);
  const [highlightMeetingId, setHighlightMeetingId] = useState<string | null>(null);
  const [highlightSlotKey, setHighlightSlotKey] = useState<string | null>(null);
  const [weekOffset, setWeekOffset] = useState(0);
  const clickScheduleTimeoutRef = useRef<number | null>(null);
  const meetingCardClickTimeoutRef = useRef<number | null>(null);
  // The slots as last loaded or confirmed saved (task 038).
  const savedSnapshotRef = useRef<string | null>(null);
  // The slots the server will hold once the save in flight lands: the loaded slots, or the last
  // grid sent. Autosave compares the grid with this, so undoing an edit while it is still saving
  // saves the undo too (task 038 re-review). null until this user's slots have loaded.
  const sentSnapshotRef = useRef<string | null>(null);
  // `t` is a new function on every LanguageProvider render; reading it through a ref keeps
  // loadMine stable, so switching language doesn't reload availability (task 038, D2).
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  }, [t]);
  // Whose grid this is, and which load is the latest: a late response for an older load or
  // another user is dropped (task 038 review).
  const gridUserIdRef = useRef<string | null>(null);
  const loadSeqRef = useRef(0);
  // An edit waiting for its 600 ms debounce or for the save in flight. Sent early when the page
  // unmounts (in-app navigation; closing or reloading the tab doesn't run it) (task 038 review).
  const pendingSaveRef = useRef<{ userId: string; keys: Set<string>; snapshot: string } | null>(null);
  // One save at a time: PUT replaces every slot, so overlapping saves could land out of order and
  // leave an older grid on the server (task 038 re-review).
  const savingRef = useRef(false);

  const flushPendingSave = useCallback(async () => {
    // The save in flight sends the pending edit when it finishes.
    if (savingRef.current) return;
    savingRef.current = true;
    try {
      for (let pending = pendingSaveRef.current; pending; pending = pendingSaveRef.current) {
        pendingSaveRef.current = null;
        if (pending.userId !== gridUserIdRef.current) continue;
        sentSnapshotRef.current = pending.snapshot;
        try {
          await replaceUserAvailability(pending.userId, gridKeysToApiSlots(pending.keys));
          // What was sent, not the current grid: an edit made during the request still saves.
          if (pending.userId === gridUserIdRef.current) savedSnapshotRef.current = pending.snapshot;
        } catch {
          // Back to the last confirmed save, so the next edit retries (task 038, D3). One toast
          // id, so repeated failures replace each other instead of stacking.
          if (pending.userId === gridUserIdRef.current) sentSnapshotRef.current = savedSnapshotRef.current;
          toast.error(tRef.current('Could not save your availability', '가능 시간을 저장하지 못했습니다'), {
            id: 'availability-save-error',
          });
        }
      }
    } finally {
      savingRef.current = false;
    }
  }, []);

  const loadMine = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    if (gridUserIdRef.current !== userId) {
      // Another account: drop the previous one's grid and unsaved edit.
      gridUserIdRef.current = userId;
      pendingSaveRef.current = null;
      savedSnapshotRef.current = null;
      sentSnapshotRef.current = null;
      setMyKeys(new Set());
    }
    if (!userId) {
      setAvailStatus('idle');
      return;
    }
    setAvailStatus('loading');
    try {
      const keys = apiSlotsToGridKeys(await getUserAvailability(userId));
      if (seq !== loadSeqRef.current) return;
      savedSnapshotRef.current = availabilitySnapshot(keys);
      sentSnapshotRef.current = savedSnapshotRef.current;
      setMyKeys(keys);
      setAvailStatus('ready');
    } catch {
      if (seq !== loadSeqRef.current) return;
      // Leave the grid alone: autosaving it now would replace the saved slots with nothing. One
      // toast id, so repeated Retry failures don't stack (task 038 re-review).
      toast.error(tRef.current('Could not load your availability', '내 일정을 불러오지 못했습니다'), {
        id: 'availability-load-error',
      });
      setAvailStatus('error');
    }
  }, [userId]);

  const loadFriends = useCallback(async () => {
    if (!userId) return;
    try {
      const list = await getFriendsList(userId);
      setFriends(list);
      setFriendsError(false);
    } catch {
      setFriends([]);
      setFriendsError(true);
    }
  }, [userId]);

  useEffect(() => {
    loadMine();
    loadFriends();
  }, [loadMine, loadFriends]);

  const mapMeetingRowsToCards = useCallback(
    (rows: MeetingRow[]) => {
      if (!userId) return [] as Meeting[];
      return rows.map((row) => {
        const normalizedDay = normalizeMeetingDayName(String(row.day_of_week || ''));
        const normalizedTime = normalizeMeetingTimeLabel(String(row.start_time || ''));
        const partnerId =
          Number(row.user1_id) === Number(userId) ? String(row.user2_id) : String(row.user1_id);
        const friend = friends.find((f) => String(f.id) === partnerId);
        const partnerName =
          [friend?.firstName, friend?.lastName].filter(Boolean).join(' ') ||
          friend?.email ||
          `User ${partnerId}`;
        return {
          id: String(row.id),
          partnerId,
          partnerName,
          dayOfWeek: normalizedDay,
          date: nextDateIsoForWeekday(normalizedDay),
          time: normalizedTime,
          duration: '60 min',
          topic: String(row.topic || t('Language exchange', '언어 교환')),
          user1Id: Number(row.user1_id),
          user2Id: Number(row.user2_id),
          startTimeApi: String(row.start_time || ''),
        };
      });
    },
    [friends, t, userId]
  );

  const loadMeetings = useCallback(async () => {
    if (!userId) {
      setMeetings([]);
      return;
    }
    try {
      const rows = await getMeetingsForUserApi(userId);
      setMeetings(mapMeetingRowsToCards(rows));
      meetingsLoadedRef.current = true;
      setMeetingsStatus('ready');
    } catch (e) {
      if (!meetingsLoadedRef.current) {
        setMeetingsError(friendlyLoadError(e, tRef.current, tRef.current("We couldn't load your meetings.", '미팅을 불러오지 못했어요.')));
        setMeetingsStatus('error');
      }
    }
  }, [mapMeetingRowsToCards, userId]);

  useEffect(() => {
    void loadMeetings();
  }, [loadMeetings]);

  useEffect(() => {
    if (!userId) return;
    const intervalId = window.setInterval(() => {
      void loadMeetings();
    }, 10000);
    const onFocus = () => {
      void loadMeetings();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [loadMeetings, userId]);

  useEffect(() => {
    let cancelled = false;
    setModalPartnerError(false);
    if (!showScheduleModal || !modalPartnerId) {
      if (!showScheduleModal) setModalPartnerKeys(new Set());
      return () => {
        cancelled = true;
      };
    }
    (async () => {
      setLoadModalPartner(true);
      try {
        const slots = await getUserAvailability(modalPartnerId);
        if (!cancelled) setModalPartnerKeys(apiSlotsToGridKeys(slots));
      } catch {
        if (!cancelled) {
          setModalPartnerKeys(new Set());
          setModalPartnerError(true);
        }
      } finally {
        if (!cancelled) setLoadModalPartner(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [showScheduleModal, modalPartnerId, modalPartnerRetry]);

  const openScheduleModal = () => {
    const defaultPartner = friends.length ? String(friends[0].id) : '';
    setModalPartnerId(defaultPartner);
    setModalSelectedDay(null);
    setModalSelectedTime(null);
    setModalTopic(t('Language exchange', '언어 교환'));
    setShowScheduleModal(true);
  };

  const openScheduleModalForSlot = (day: string, time: string) => {
    const defaultPartner = modalPartnerId || (friends.length ? String(friends[0].id) : '');
    setModalPartnerId(defaultPartner);
    setModalSelectedDay(day);
    setModalSelectedTime(time);
    setModalTopic(t('Language exchange', '언어 교환'));
    setShowScheduleModal(true);
  };

  const modalPartnerLabel = useMemo(() => {
    const f = friends.find((x) => String(x.id) === modalPartnerId);
    if (!f) return '';
    return [f.firstName, f.lastName].filter(Boolean).join(' ') || f.email || '';
  }, [friends, modalPartnerId]);

  useEffect(() => {
    const requestedPartnerId = searchParams.get('partnerId');
    const shouldOpen = searchParams.get('open') === '1';
    if (!requestedPartnerId || !shouldOpen) return;
    // Like the disabled button: without loaded availability the modal would show the user as
    // having no free times (task 038 re-review). The link waits for the load; after a failed
    // load it opens once Retry succeeds.
    if (availStatus !== 'ready') return;
    if (!friends.length) return;
    const exists = friends.some((f) => String(f.id) === String(requestedPartnerId));
    setModalPartnerId(exists ? String(requestedPartnerId) : String(friends[0].id));
    setModalSelectedDay(null);
    setModalSelectedTime(null);
    setModalTopic(t('Language exchange', '언어 교환'));
    setShowScheduleModal(true);
    setSearchParams({}, { replace: true });
  }, [availStatus, friends, searchParams, setSearchParams, t]);

  const weekStartDate = useMemo(() => {
    const baseMonday = mondayOf(new Date());
    const d = new Date(baseMonday);
    d.setDate(d.getDate() + weekOffset * 7);
    return d;
  }, [weekOffset]);

  const weekDays = useMemo(
    () =>
      GRID_DAYS.map((dayName, index) => {
        const d = new Date(weekStartDate);
        d.setDate(weekStartDate.getDate() + index);
        return {
          dayName,
          dateIso: d.toISOString().slice(0, 10),
          monthDay: language === 'ko'
            ? `${d.getMonth() + 1}/${d.getDate()}`
            : d.toLocaleDateString('en-US', { month: 'numeric', day: 'numeric' }),
        };
      }),
    [language, weekStartDate]
  );

  const weekRangeLabel = useMemo(() => {
    const start = weekDays[0]?.dateIso;
    const end = weekDays[6]?.dateIso;
    if (!start || !end) return '';
    const s = new Date(`${start}T12:00:00`);
    const e = new Date(`${end}T12:00:00`);
    if (language === 'ko') {
      return `${s.getFullYear()}년 ${s.getMonth() + 1}월 ${s.getDate()}일 - ${e.getMonth() + 1}월 ${e.getDate()}일`;
    }
    return `${s.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} - ${e.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    })}`;
  }, [language, weekDays]);

  const monthPickerValue = useMemo(() => {
    const y = weekStartDate.getFullYear();
    const m = String(weekStartDate.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  }, [weekStartDate]);

  const modalCellStateOf = (day: string, time: string): ScheduleCellState => {
    const key = `${day}-${time}`;
    return modalCellState(
      myKeys.has(key),
      modalPartnerKeys.has(key),
      modalSelectedDay === day && modalSelectedTime === time,
    );
  };

  const pickModalSlot = (day: string, time: string, showRecommendationToast = true) => {
    const key = `${day}-${time}`;
    const bothFree = myKeys.has(key) && modalPartnerKeys.has(key);
    if (showRecommendationToast && !bothFree) {
      toast.message(
        t(
          'Scheduled anyway — highlighted both-free slots are recommended.',
          '선택한 시간으로 예약합니다. 강조된 색상은 둘 다 가능한 추천 시간입니다.'
        )
      );
    }
    setModalSelectedDay(day);
    setModalSelectedTime(time);
  };

  const submitScheduleMeeting = async () => {
    if (!userId || !modalPartnerId) {
      toast.error(t('Select a partner', '파트너를 선택하세요'));
      return;
    }
    if (!modalSelectedDay || !modalSelectedTime) {
      toast.error(t('Pick a time on the grid', '표에서 시간을 선택하세요'));
      return;
    }
    const u1 = parseInt(String(userId), 10);
    const u2 = parseInt(modalPartnerId, 10);
    if (!u1 || !u2) {
      toast.error(t('Invalid user or partner id', '사용자 정보가 올바르지 않습니다'));
      return;
    }
    setScheduling(true);
    try {
      const selectedDateIso =
        weekDays.find((d) => d.dayName === modalSelectedDay)?.dateIso ||
        nextDateIsoForWeekday(modalSelectedDay);
      const meetingTopic =
        modalTopic.trim() ||
        t('Language exchange', '언어 교환');

      const data = await createMeetingApi({
        user1_id: u1,
        user2_id: u2,
        day_of_week: modalSelectedDay,
        start_time: gridTimeToApi(modalSelectedTime),
        end_time: gridTimeEndApi(modalSelectedTime),
        topic: meetingTopic,
      });
      const dateIso = selectedDateIso;
      setMeetings((prev) => {
        if (data?.id == null) return prev;
        return [
          ...prev,
          {
            id: String(data.id),
            partnerId: modalPartnerId,
            partnerName: modalPartnerLabel || `User ${modalPartnerId}`,
            dayOfWeek: modalSelectedDay,
            date: dateIso,
            time: modalSelectedTime,
            duration: '60 min',
            topic: meetingTopic,
            user1Id: u1,
            user2Id: u2,
            startTimeApi: gridTimeToApi(modalSelectedTime),
          },
        ];
      });
      toast.success(t('Meeting scheduled', '미팅이 예약되었습니다'));
      setHighlightSlotKey(`${modalSelectedDay}-${modalSelectedTime}`);
      void loadMeetings();
      setShowScheduleModal(false);
    } catch (err: unknown) {
      const ax = err as { response?: { data?: { message?: string } } };
      const msg =
        ax?.response?.data?.message ||
        t('Could not schedule meeting', '미팅 예약에 실패했습니다');
      toast.error(msg);
    } finally {
      setScheduling(false);
    }
  };

  const beginAvailabilityPaint = (day: string, time: string) => {
    const key = `${day}-${time}`;
    const shouldEnable = !myKeys.has(key);
    setPaintAvailabilityTo(shouldEnable);
    setIsPaintingAvailability(true);
    setMyKeys((prev) => {
      const next = new Set(prev);
      if (shouldEnable) next.add(key);
      else next.delete(key);
      return next;
    });
  };

  const paintAvailabilityCell = (day: string, time: string) => {
    if (!isPaintingAvailability) return;
    const key = `${day}-${time}`;
    setMyKeys((prev) => {
      const next = new Set(prev);
      if (paintAvailabilityTo) next.add(key);
      else next.delete(key);
      return next;
    });
  };

  useEffect(() => {
    if (!isPaintingAvailability) return;
    const endPaint = () => setIsPaintingAvailability(false);
    window.addEventListener('mouseup', endPaint);
    return () => window.removeEventListener('mouseup', endPaint);
  }, [isPaintingAvailability]);

  useEffect(() => {
    return () => {
      if (clickScheduleTimeoutRef.current) {
        window.clearTimeout(clickScheduleTimeoutRef.current);
      }
      if (meetingCardClickTimeoutRef.current) {
        window.clearTimeout(meetingCardClickTimeoutRef.current);
      }
    };
  }, []);

  const handleDeleteMeeting = useCallback(
    async (meeting: Meeting) => {
      try {
        await deleteMeetingApi({
          user1_id: meeting.user1Id,
          user2_id: meeting.user2Id,
          day_of_week: meeting.dayOfWeek,
          start_time: meeting.startTimeApi,
        });
        setMeetings((prev) => prev.filter((m) => m.id !== meeting.id));
        toast.success(t('Meeting deleted', '미팅이 삭제되었습니다'));
        void loadMeetings();
      } catch {
        toast.error(t('Could not delete meeting', '미팅 삭제에 실패했습니다'));
      }
    },
    [loadMeetings, t]
  );

  useEffect(() => {
    if (!isDraggingModalSlot) return;
    const endDrag = () => setIsDraggingModalSlot(false);
    window.addEventListener('mouseup', endDrag);
    return () => window.removeEventListener('mouseup', endDrag);
  }, [isDraggingModalSlot]);

  useEffect(() => {
    // PUT replaces every slot, so save only user edits to successfully loaded data (task 038).
    // The snapshot check also covers an account switch: in that render the status is still
    // 'ready' with the previous account's grid, but loadMine has already cleared the snapshot,
    // so that grid is never queued for the new account (task 038 re-review).
    if (!userId || availStatus !== 'ready' || gridUserIdRef.current !== userId) return;
    if (sentSnapshotRef.current === null) return;
    const snapshot = availabilitySnapshot(myKeys);
    if (snapshot === sentSnapshotRef.current) {
      pendingSaveRef.current = null;
      return;
    }
    pendingSaveRef.current = { userId, keys: myKeys, snapshot };
    const timer = window.setTimeout(() => void flushPendingSave(), 600);
    return () => window.clearTimeout(timer);
  }, [availStatus, myKeys, userId, flushPendingSave]);

  // Navigating away within 600 ms of an edit still saves it (task 038 review). React doesn't
  // run this when the tab is closed or reloaded, so an edit in its last 600 ms is lost then.
  useEffect(() => () => void flushPendingSave(), [flushPendingSave]);

  const meetingKeys = useMemo(() => {
    const set = new Set<string>();
    meetings.forEach((meeting) => {
      if (meeting.dayOfWeek && meeting.time) {
        set.add(`${meeting.dayOfWeek}-${meeting.time}`);
      }
    });
    return set;
  }, [meetings]);

  const meetingBySlot = useMemo(() => {
    const map = new Map<string, Meeting[]>();
    meetings.forEach((meeting) => {
      const key = `${meeting.dayOfWeek}-${meeting.time}`;
      const prev = map.get(key) || [];
      prev.push(meeting);
      map.set(key, prev);
    });
    return map;
  }, [meetings]);

  // `day` stays the English key used for slot lookups; this is only what the user reads or hears.
  const localizedDayName = (day: string) =>
    language === 'ko' ? daysOfWeekKo[GRID_DAYS.indexOf(day as (typeof GRID_DAYS)[number])] || day : day;

  const meetingHoverLabel = (day: string, time: string) => {
    const entries = meetingBySlot.get(`${day}-${time}`) || [];
    if (!entries.length) return `${localizedDayName(day)} ${time}: ${cellLabel(cellStateOf(day, time))}`;
    const names = [...new Set(entries.map((m) => m.partnerName).filter(Boolean))];
    return `${localizedDayName(day)} ${time} • ${names
      .map((name) => t('Scheduled with', '예약 상대') + ` ${name}`)
      .join(', ')}`;
  };

  const openMeetingFromSlot = (day: string, time: string) => {
    const entries = meetingBySlot.get(`${day}-${time}`) || [];
    const target = entries[0];
    if (!target) return;
    setView('meetings');
    setHighlightMeetingId(target.id);
  };

  const jumpBackToAvailabilityFromMeeting = (meeting: Meeting) => {
    const slotKey = `${meeting.dayOfWeek}-${meeting.time}`;
    setView('availability');
    setHighlightSlotKey(slotKey);
  };

  useEffect(() => {
    if (view !== 'meetings' || !highlightMeetingId) return;
    const el = document.getElementById(`meeting-card-${highlightMeetingId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    const timer = window.setTimeout(() => setHighlightMeetingId(null), 2200);
    return () => window.clearTimeout(timer);
  }, [highlightMeetingId, view]);

  useEffect(() => {
    if (view !== 'availability' || !highlightSlotKey) return;
    const timer = window.setTimeout(() => setHighlightSlotKey(null), 2200);
    return () => window.clearTimeout(timer);
  }, [highlightSlotKey, view]);

  const cellStateOf = (day: string, time: string): ScheduleCellState =>
    gridCellState(myKeys.has(`${day}-${time}`), meetingKeys.has(`${day}-${time}`));

  const cellClass = (day: string, time: string) => {
    const highlighted = highlightSlotKey === `${day}-${time}`;
    return `${SCHEDULE_CELL_CLASS[cellStateOf(day, time)]}${highlighted ? ` ${SCHEDULE_CELL_HIGHLIGHT_CLASS}` : ''}`;
  };

  const cellLabel = (state: ScheduleCellState) => {
    switch (state) {
      case 'free':
        return t('Available', '가능');
      case 'meeting':
        return t('Scheduled meeting', '예약된 미팅');
      case 'partner':
        return t('Partner available', '파트너 가능');
      case 'both':
        return t('Both available', '둘 다 가능');
      case 'selected':
        return t('Selected', '선택됨');
      default:
        return t('Not available', '불가');
    }
  };

  const renderCellIcon = (state: ScheduleCellState) => {
    const Icon = CELL_ICON[state];
    return Icon ? <Icon className="mx-auto size-3 sm:size-3.5" aria-hidden="true" /> : null;
  };

  return (
    <div className="size-full overflow-y-auto bg-muted/30">
      <div className="max-w-5xl mx-auto p-2 sm:p-3">
        <div className="mb-3">
          <h2 className="text-xl sm:text-2xl font-bold text-foreground mb-1">
            {t('Calls & meetings', '통화 · 미팅')}
          </h2>
          <p className="text-muted-foreground">
            {t('Manage availability, meetings, and call links', '가능 시간 · 미팅 · 통화 링크 관리')}
          </p>
        </div>

        <div className="flex flex-wrap gap-2 mb-3">
          <button
            type="button"
            onClick={() => setView('availability')}
            className={`px-4 py-2 rounded-full text-xs sm:text-sm font-medium transition-colors ${
              view === 'availability'
                ? 'bg-accent-blue text-accent-blue-foreground shadow-sm'
                : 'bg-card text-foreground border border-border hover:bg-muted/50'
            }`}
          >
            <div className="flex items-center gap-2">
              <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              {t('Availability', '가능 시간')}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setView('meetings')}
            className={`px-4 py-2 rounded-full text-xs sm:text-sm font-medium transition-colors ${
              view === 'meetings'
                ? 'bg-accent-blue text-accent-blue-foreground shadow-sm'
                : 'bg-card text-foreground border border-border hover:bg-muted/50'
            }`}
          >
            <div className="flex items-center gap-2">
              <Calendar className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              {t('Meetings', '미팅')} ({meetings.length})
            </div>
          </button>
        </div>

        <div className="mb-3 flex flex-wrap items-center justify-between gap-y-1 rounded-xl border border-border bg-card px-3 py-2">
          <button
            type="button"
            onClick={() => setWeekOffset((prev) => prev - 1)}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm text-foreground hover:bg-muted"
          >
            <ChevronLeft className="w-4 h-4" />
            {t('Prev week', '이전 주')}
          </button>
          <div className="hidden sm:block text-xs sm:text-sm font-medium text-foreground opacity-0 select-none">{weekRangeLabel}</div>
          <div className="flex items-center gap-1">
            <input
              type="month"
              value={monthPickerValue}
              onChange={(e) => {
                const raw = e.target.value;
                const m = raw.match(/^(\d{4})-(\d{2})$/);
                if (!m) return;
                const year = Number(m[1]);
                const month = Number(m[2]) - 1;
                if (!Number.isFinite(year) || !Number.isFinite(month)) return;
                const baseMonday = mondayOf(new Date());
                const targetMonday = mondayOf(new Date(year, month, 1));
                const diffWeeks = Math.round((targetMonday.getTime() - baseMonday.getTime()) / ONE_WEEK_MS);
                setWeekOffset(diffWeeks);
              }}
              className="rounded-md border border-border px-2 py-1 text-xs sm:text-sm text-foreground"
              aria-label={t('Jump to month', '월 이동')}
            />
            <button
              type="button"
              onClick={() => setWeekOffset((prev) => prev + 1)}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm text-foreground hover:bg-muted"
            >
              {t('Next week', '다음 주')}
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {view === 'availability' && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-card rounded-2xl border border-border p-3"
          >
            <div className="mb-3 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
              <div>
                <h3 className="font-semibold text-foreground mb-1">
                  {t('Set Your Available Times', '가능한 시간 설정')}
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={availStatus !== 'ready' || !userId}
                  onClick={openScheduleModal}
                  className="px-4 py-2 rounded-lg bg-accent-blue text-accent-blue-foreground text-sm font-medium hover:bg-accent-blue/90 disabled:opacity-50 inline-flex items-center gap-2"
                >
                  <Plus className="w-4 h-4" />
                  {t('Schedule a meeting', '미팅 예약하기')}
                </button>
              </div>
            </div>
            <p className="mb-3 text-xs sm:text-sm text-muted-foreground text-center">
              {weekRangeLabel}
            </p>

            <div className="overflow-x-auto">
              {/* The grid is editable only once loaded: edits made before that would never save (task 038 review). */}
              {loadAvail || availStatus === 'idle' ? (
                <ScheduleGridSkeleton label={t('Loading your availability…', '내 일정 불러오는 중…')} />
              ) : availStatus === 'error' ? (
                // No grid: an empty one would read as "no availability" and could be saved over it (task 038, D1).
                <ErrorBanner
                  className="my-6"
                  message={t("We couldn't load your availability.", '내 일정을 불러오지 못했어요.')}
                  onRetry={() => void loadMine()}
                />
              ) : (
                <table className="w-full border-separate border-spacing-0 table-fixed">
                  <thead>
                    <tr>
                      <th className="px-2 py-1 text-left text-xs font-medium text-foreground border-b border-border bg-muted/30">
                        {t('Time', '시간')}
                      </th>
                      {weekDays.map((day, index) => (
                        <th
                          key={day.dayName}
                          className="px-1 py-1 text-center text-xs font-medium text-foreground border-b border-border bg-muted/30"
                        >
                          <div>{language === 'ko' ? daysOfWeekKo[index] : day.dayName.slice(0, 3)}</div>
                          <div className="text-[10px] font-normal text-muted-foreground">{day.monthDay}</div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {GRID_HOURS.map((time) => (
                      <tr key={time}>
                        <td className="px-2 py-1 text-xs text-muted-foreground border-b border-border whitespace-nowrap bg-card">
                          {time}
                        </td>
                        {weekDays.map((day) => (
                          <td key={`${day.dayName}-${time}`} className="p-0.5 border-b border-border bg-card">
                            {(() => {
                              const slotMeetings = meetingBySlot.get(`${day.dayName}-${time}`) || [];
                              const hasMeeting = slotMeetings.length > 0;
                              return (
                            <button
                              type="button"
                              aria-label={meetingHoverLabel(day.dayName, time)}
                              onMouseDown={() => {
                                if (hasMeeting) return;
                                const isBlue = myKeys.has(`${day.dayName}-${time}`);
                                // Blue cells are reserved for scheduling on single click.
                                if (!isBlue) {
                                  beginAvailabilityPaint(day.dayName, time);
                                }
                              }}
                              onMouseEnter={() => paintAvailabilityCell(day.dayName, time)}
                              onMouseUp={() => setIsPaintingAvailability(false)}
                              onDoubleClick={() => {
                                if (clickScheduleTimeoutRef.current) {
                                  window.clearTimeout(clickScheduleTimeoutRef.current);
                                  clickScheduleTimeoutRef.current = null;
                                }
                                if (hasMeeting) {
                                  const target = slotMeetings[0];
                                  if (target) void handleDeleteMeeting(target);
                                  return;
                                }
                                const key = `${day.dayName}-${time}`;
                                if (!myKeys.has(key)) return;
                                setMyKeys((prev) => {
                                  const next = new Set(prev);
                                  next.delete(key);
                                  return next;
                                });
                                toast.message(t('Availability removed', '가능 시간이 삭제되었습니다'));
                              }}
                              onClick={() => {
                                if (hasMeeting) {
                                  if (clickScheduleTimeoutRef.current) {
                                    window.clearTimeout(clickScheduleTimeoutRef.current);
                                  }
                                  clickScheduleTimeoutRef.current = window.setTimeout(() => {
                                    openMeetingFromSlot(day.dayName, time);
                                    clickScheduleTimeoutRef.current = null;
                                  }, 220);
                                  return;
                                }
                                if (myKeys.has(`${day.dayName}-${time}`) && friends.length > 0) {
                                  if (clickScheduleTimeoutRef.current) {
                                    window.clearTimeout(clickScheduleTimeoutRef.current);
                                  }
                                  clickScheduleTimeoutRef.current = window.setTimeout(() => {
                                    openScheduleModalForSlot(day.dayName, time);
                                    clickScheduleTimeoutRef.current = null;
                                  }, 220);
                                }
                              }}
                              className={`group w-full h-5 sm:h-6 rounded transition-colors cursor-pointer relative ${cellClass(day.dayName, time)}`}
                            >
                              {renderCellIcon(cellStateOf(day.dayName, time))}
                              {hasMeeting ? (
                                <span className="pointer-events-none absolute left-1/2 top-0 z-20 hidden -translate-x-1/2 -translate-y-full rounded bg-foreground px-2 py-1 text-[10px] text-background shadow-md group-hover:block whitespace-nowrap">
                                  {[...new Set(slotMeetings.map((m) => m.partnerName).filter(Boolean))]
                                    .map((name) => `${t('With', '상대')}: ${name}`)
                                    .join(' | ')}
                                </span>
                              ) : null}
                            </button>
                              );
                            })()}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-3 text-xs sm:text-sm">
              <CellLegendItem state="free" label={t('Available (click to schedule)', '가능 (클릭해 미팅 예약)')} />
              <CellLegendItem state="meeting" label={t('Scheduled meeting', '예약된 미팅')} />
              <CellLegendItem state="empty" label={t('Not available', '불가')} />
            </div>

          </motion.div>
        )}

        {view === 'meetings' && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
              className="space-y-3"
          >
            <button
              type="button"
              onClick={openScheduleModal}
              className="w-full bg-accent-blue text-accent-blue-foreground py-3 rounded-lg text-sm font-medium hover:bg-accent-blue/90 flex items-center justify-center gap-2"
            >
              <Plus className="w-5 h-5" />
              {t('Schedule New Call/Meeting', '새 통화/미팅 예약')}
            </button>

            {friendsError ? (
              <ErrorBanner
                message={t("We couldn't load your partners.", '파트너를 불러오지 못했어요.')}
                onRetry={() => void loadFriends()}
              />
            ) : null}

            {meetingsStatus === 'loading' ? (
              <div className="space-y-3" role="status" aria-busy="true" aria-label={t('Loading meetings…', '미팅 불러오는 중…')}>
                {[0, 1].map((i) => (
                  <div key={i} className="rounded-2xl border border-border bg-card p-4 space-y-3">
                    <Skeleton className="h-4 w-40 max-w-full" />
                    <Skeleton className="h-3 w-28" />
                    <Skeleton className="h-8 w-32" />
                  </div>
                ))}
              </div>
            ) : null}

            {meetingsStatus === 'error' ? (
              <ErrorBanner message={meetingsError ?? undefined} onRetry={() => void loadMeetings()} />
            ) : null}

            {meetings.map((meeting) => (
              <div
                key={meeting.id}
                id={`meeting-card-${meeting.id}`}
                className={`bg-card rounded-2xl border p-4 transition-all ${
                  highlightMeetingId === meeting.id
                    ? 'border-destructive ring-2 ring-destructive/30'
                    : 'border-border hover:border-accent-blue/40'
                }`}
                role="button"
                tabIndex={0}
                onClick={() => {
                  if (meetingCardClickTimeoutRef.current) {
                    window.clearTimeout(meetingCardClickTimeoutRef.current);
                  }
                  meetingCardClickTimeoutRef.current = window.setTimeout(() => {
                    jumpBackToAvailabilityFromMeeting(meeting);
                    meetingCardClickTimeoutRef.current = null;
                  }, 220);
                }}
                onDoubleClick={() => {
                  if (meetingCardClickTimeoutRef.current) {
                    window.clearTimeout(meetingCardClickTimeoutRef.current);
                    meetingCardClickTimeoutRef.current = null;
                  }
                  void handleDeleteMeeting(meeting);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    jumpBackToAvailabilityFromMeeting(meeting);
                  } else if (e.key === 'Delete' || e.key === 'Backspace') {
                    e.preventDefault();
                    void handleDeleteMeeting(meeting);
                  }
                }}
              >
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <h3 className="font-semibold text-foreground mb-1">{meeting.partnerName}</h3>
                    <p className="text-sm text-muted-foreground">{meeting.topic}</p>
                  </div>
                  <div className="flex items-center gap-2 text-sm text-accent-blue">
                    <Users className="w-4 h-4" />
                    <span>{t('1-on-1', '1:1')}</span>
                  </div>
                </div>
                <div className="flex items-center gap-3 text-xs sm:text-sm text-muted-foreground">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4" />
                    <span>{formatMeetingDate(meeting.date, language)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4" />
                    <span>
                      {meeting.time} ({meeting.duration})
                    </span>
                  </div>
                </div>
                <div className="mt-3">
                  <Link
                    to={`/call/${meeting.id}`}
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-accent-green px-3 py-2 text-xs font-semibold text-accent-green-foreground hover:bg-accent-green/90"
                  >
                    {t('Join in-app call', '앱 내 통화 참여')}
                  </Link>
                </div>
              </div>
            ))}

            {meetingsStatus === 'ready' && meetings.length === 0 && (
              <EmptyState
                icon={Calendar}
                title={t('No scheduled meetings yet', '예정된 미팅이 없습니다')}
                body={t('Schedule a call with a partner to get started.', '파트너와 통화를 예약해 보세요.')}
              />
            )}
          </motion.div>
        )}

        {showScheduleModal && (
            <div className="fixed inset-0 bg-overlay flex items-center justify-center p-3 sm:p-4 z-50 overflow-y-auto">
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="bg-card rounded-2xl p-3 sm:p-4 max-w-5xl w-full max-h-[90vh] overflow-y-auto my-auto shadow-xl"
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                if (
                  scheduling ||
                  !userId ||
                  !modalPartnerId ||
                  !modalSelectedDay ||
                  !modalSelectedTime ||
                  !friends.length
                ) {
                  return;
                }
                e.preventDefault();
                void submitScheduleMeeting();
              }}
            >
              <h3 className="text-xl font-bold text-foreground mb-1">
                {t('Schedule Call/Meeting', '통화/미팅 예약')}
              </h3>
              <div className="space-y-4 mt-4">
                <div>
                  <label className="block text-sm font-medium text-foreground mb-2">
                    {t('Partner', '파트너')}
                  </label>
                  <select
                    value={modalPartnerId}
                    onChange={(e) => {
                      setModalPartnerId(e.target.value);
                      setModalSelectedDay(null);
                      setModalSelectedTime(null);
                    }}
                    className="w-full max-w-md px-3 py-2.5 rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-accent-blue"
                  >
                    <option value="">{t('— Select friend —', '— 친구 선택 —')}</option>
                    {friends.map((f) => (
                      <option key={f.id} value={String(f.id)}>
                        {[f.firstName, f.lastName].filter(Boolean).join(' ') || f.email || `User ${f.id}`}
                      </option>
                    ))}
                  </select>
                  {!friends.length ? (
                    <p className="text-xs text-accent-gold mt-1">
                      {t('Add friends first to schedule a meeting.', '미팅을 잡으려면 먼저 친구를 추가하세요.')}
                    </p>
                  ) : null}
                  {modalPartnerId && !loadModalPartner && modalPartnerError ? (
                    <div role="alert" className="flex flex-wrap items-center gap-2 mt-1">
                      <p className="text-xs text-destructive">
                        {t(
                          "Could not load this friend's availability.",
                          '상대의 가능 시간을 불러오지 못했습니다.'
                        )}
                      </p>
                      <button
                        type="button"
                        onClick={() => setModalPartnerRetry((n) => n + 1)}
                        className="text-xs font-medium text-accent-blue hover:text-accent-blue/80 underline"
                      >
                        {t('Retry', '다시 시도')}
                      </button>
                    </div>
                  ) : modalPartnerId && !loadModalPartner && !modalPartnerKeys.size ? (
                    <p className="text-xs text-accent-gold mt-1">
                      {t(
                        'No availability from this friend yet — ask them to save times on Schedule.',
                        '상대의 가능 시간이 없습니다. 상대에게 일정 탭에서 저장을 요청하세요.'
                      )}
                    </p>
                  ) : null}
                </div>

                <div className="overflow-x-auto rounded-xl border border-border">
                  {loadAvail || loadModalPartner ? (
                    <ScheduleGridSkeleton label={t('Loading availability…', '일정 불러오는 중…')} />
                  ) : (
                    <table className="w-full border-collapse min-w-[600px]">
                      <thead>
                        <tr>
                          <th className="px-2 py-0.5 text-left text-xs font-medium text-foreground border-b bg-muted/30">
                            {t('Time', '시간')}
                          </th>
                          {weekDays.map((day, index) => (
                            <th
                              key={day.dayName}
                              className="px-1 py-0.5 text-center text-xs font-medium text-foreground border-b bg-muted/30"
                            >
                              <div>{language === 'ko' ? daysOfWeekKo[index] : day.dayName.slice(0, 3)}</div>
                              <div className="text-[10px] font-normal text-muted-foreground">{day.monthDay}</div>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {GRID_HOURS.map((time) => (
                          <tr key={time}>
                            <td className="px-2 py-0.5 text-xs text-muted-foreground border-b whitespace-nowrap">
                              {time}
                            </td>
                            {weekDays.map((day) => (
                              <td key={`m-${day.dayName}-${time}`} className="p-0.5 border-b">
                                <button
                                  type="button"
                                  title={`${day.dayName} ${day.dateIso} ${time}`}
                                  onMouseDown={() => {
                                    setIsDraggingModalSlot(true);
                                    pickModalSlot(day.dayName, time, true);
                                  }}
                                  onMouseEnter={() => {
                                    if (isDraggingModalSlot) pickModalSlot(day.dayName, time, false);
                                  }}
                                  onMouseUp={() => setIsDraggingModalSlot(false)}
                                  aria-label={`${localizedDayName(day.dayName)} ${time}: ${cellLabel(modalCellStateOf(day.dayName, time))}`}
                                  className={`w-full h-5 sm:h-6 rounded transition-colors cursor-pointer ${SCHEDULE_CELL_CLASS[modalCellStateOf(day.dayName, time)]}`}
                                >
                                  {renderCellIcon(modalCellStateOf(day.dayName, time))}
                                </button>
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm">
                  <CellLegendItem state="free" label={t('You', '나')} />
                  <CellLegendItem state="partner" label={t('Partner', '파트너')} />
                  <CellLegendItem
                    state="both"
                    label={t('Both free is recommended, but any slot can be selected', '둘 다 가능 시간 추천, 다른 시간도 선택 가능')}
                  />
                </div>

                {modalSelectedDay && modalSelectedTime ? (
                  <p className="text-sm text-foreground">
                    {t('Selected:', '선택:')}{' '}
                    <span className="font-medium">
                      {language === 'ko'
                        ? daysOfWeekKo[GRID_DAYS.indexOf(modalSelectedDay as (typeof GRID_DAYS)[number])] ||
                          modalSelectedDay
                        : modalSelectedDay}{' '}
                      {weekDays.find((d) => d.dayName === modalSelectedDay)?.dateIso || ''} {modalSelectedTime}
                    </span>
                  </p>
                ) : null}

                <div>
                  <label className="block text-sm font-medium text-foreground mb-2">
                    {t('Topic (optional)', '주제 (선택)')}
                  </label>
                  <input
                    type="text"
                    value={modalTopic}
                    onChange={(e) => setModalTopic(e.target.value)}
                    placeholder={t('e.g., Conversation practice', '예: 회화 연습')}
                    className="w-full px-3 py-2.5 rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-accent-blue"
                  />
                </div>
              </div>
              <div className="flex gap-3 mt-6">
                <button
                  type="button"
                  disabled={scheduling}
                  onClick={() => setShowScheduleModal(false)}
                  className="flex-1 bg-muted text-foreground py-3 rounded-lg font-medium hover:bg-muted-foreground/30 disabled:opacity-50"
                >
                  {t('Cancel', '취소')}
                </button>
                <button
                  type="button"
                  disabled={
                    scheduling ||
                    !userId ||
                    !modalPartnerId ||
                    !modalSelectedDay ||
                    !modalSelectedTime ||
                    !friends.length
                  }
                  onClick={submitScheduleMeeting}
                  className="flex-1 bg-accent-blue text-accent-blue-foreground py-3 rounded-lg font-medium hover:bg-accent-blue/90 disabled:opacity-50 inline-flex items-center justify-center gap-2"
                >
                  {scheduling ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  {t('Schedule', '예약')}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </div>
    </div>
  );
}

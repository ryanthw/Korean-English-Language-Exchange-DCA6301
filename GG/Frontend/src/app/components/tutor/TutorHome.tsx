import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { BookOpen, Loader2, MessageCircle, NotebookPen, Trash2, UserRoundCog } from 'lucide-react';
import { toast } from 'sonner';
import {
  createTutorSession,
  deleteSession,
  listScenarios,
  listTutorSessions,
  type TutorScenario,
  type TutorSession,
} from '../../../api/tutor';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { LIFT_CLASS } from '../motion/motionPresets';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../ui/alert-dialog';
import { PrivacyNoticeDialog } from './PrivacyNoticeDialog';
import { acknowledgeNotice, hasAcknowledgedNotice } from './privacyNotice';
import { TUTOR_PERSONA } from './persona';
import { TutorAvatar } from './TutorAvatar';
import { TutorErrorBanner } from './TutorErrorBanner';
import { classifyTutorError, type TutorErrorInfo } from './tutorErrors';
import {
  appendSessions,
  DIFFICULTY_LABEL,
  groupByDifficulty,
  hasMorePages,
  HISTORY_PAGE_SIZE,
  nextBefore,
  sessionLink,
  sessionTitle,
  STATUS_LABEL,
} from './tutorHistory';

// /tutor: persona, scenario cards, Free conversation, history (task 041).
// Starting a session shows the privacy notice first (once per user per device).

type StartTarget = { scenarioId: number | null };

export function TutorHome() {
  const { t, language } = useLanguage();
  const { userId } = useAuth();
  const navigate = useNavigate();

  const [scenarios, setScenarios] = useState<TutorScenario[]>([]);
  const [sessions, setSessions] = useState<TutorSession[]>([]);
  const [moreAvailable, setMoreAvailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const [starting, setStarting] = useState<StartTarget | null>(null);
  const startingRef = useRef(false);
  const [startError, setStartError] = useState<TutorErrorInfo | null>(null);
  const lastTarget = useRef<StartTarget | null>(null);
  const [profileIncomplete, setProfileIncomplete] = useState(false);
  const [noticeFor, setNoticeFor] = useState<StartTarget | null>(null);

  const [toDelete, setToDelete] = useState<TutorSession | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const [scn, hist] = await Promise.all([listScenarios(), listTutorSessions({ limit: HISTORY_PAGE_SIZE })]);
      setScenarios(Array.isArray(scn) ? scn : []);
      const list = Array.isArray(hist) ? hist : [];
      setSessions(list);
      setMoreAvailable(hasMorePages(list.length));
      setProfileIncomplete(!Array.isArray(scn) || scn.length === 0);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const start = useCallback(
    async (target: StartTarget) => {
      if (startingRef.current) return;
      startingRef.current = true;
      lastTarget.current = target;
      setStarting(target);
      setStartError(null);
      try {
        const { session } = await createTutorSession({ scenarioId: target.scenarioId });
        navigate(`/tutor/${session.id}`);
      } catch (err) {
        const info = classifyTutorError(err);
        if (info.kind === 'profile') setProfileIncomplete(true);
        else setStartError(info);
      } finally {
        startingRef.current = false;
        setStarting(null);
      }
    },
    [navigate],
  );

  const requestStart = (target: StartTarget) => {
    if (hasAcknowledgedNotice(userId)) void start(target);
    else setNoticeFor(target);
  };

  const loadMore = async () => {
    const before = nextBefore(sessions);
    if (before === undefined || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await listTutorSessions({ limit: HISTORY_PAGE_SIZE, before });
      const list = Array.isArray(page) ? page : [];
      setSessions((cur) => appendSessions(cur, list));
      setMoreAvailable(hasMorePages(list.length));
    } catch {
      toast.error(t("Couldn't load more sessions.", '세션을 더 불러오지 못했어요.'));
    } finally {
      setLoadingMore(false);
    }
  };

  const confirmDelete = async () => {
    const target = toDelete;
    if (!target) return;
    try {
      await deleteSession(target.id);
      setSessions((cur) => cur.filter((s) => s.id !== target.id));
    } catch {
      toast.error(t("Couldn't delete that session. Please try again.", '세션을 삭제하지 못했어요. 다시 시도해 주세요.'));
    }
  };

  const formatDate = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString(language === 'ko' ? 'ko-KR' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  };

  const groups = groupByDifficulty(scenarios);
  const busy = starting !== null;

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 p-4 pb-8">
      <section className="flex items-start gap-3 rounded-2xl border border-border bg-card p-4">
        <TutorAvatar size={56} />
        <div className="min-w-0">
          <h1 className="text-lg font-semibold text-foreground">
            {t(...TUTOR_PERSONA.name)} · {t('AI Tutor', 'AI 튜터')}
          </h1>
          <p className="mt-1 break-keep text-sm text-foreground">{t(...TUTOR_PERSONA.greeting)}</p>
          <p className="mt-1 break-keep text-xs text-muted-foreground">{t(...TUTOR_PERSONA.personality)}</p>
        </div>
      </section>

      {startError ? (
        <TutorErrorBanner
          error={startError}
          retrying={busy}
          onRetry={lastTarget.current ? () => void start(lastTarget.current as StartTarget) : undefined}
        />
      ) : null}

      {loading ? (
        <div className="flex justify-center py-10" role="status">
          <Loader2 className="h-6 w-6 animate-spin text-accent-purple" aria-hidden />
          <span className="sr-only">{t('Loading…', '불러오는 중…')}</span>
        </div>
      ) : loadFailed ? (
        <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          <p>{t("We couldn't load the tutor.", '튜터를 불러오지 못했어요.')}</p>
          <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => void load()}>
            {t('Try again', '다시 시도')}
          </Button>
        </div>
      ) : (
        <>
          {profileIncomplete ? (
            <section className="rounded-xl border border-accent-gold/30 bg-accent-gold-soft p-4">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <UserRoundCog className="h-4 w-4 text-accent-gold" aria-hidden />
                {t('Complete your profile', '프로필을 완성해 주세요')}
              </h2>
              <p className="mt-1 break-keep text-sm text-foreground">
                {t(
                  'Choose the language you want to practice and your level, so the tutor can match you.',
                  '연습하고 싶은 언어와 수준을 선택하면 튜터가 맞춰 드려요.',
                )}
              </p>
              <Button asChild size="sm" className="mt-3">
                <Link to="/edit-profile">{t('Edit profile', '프로필 수정')}</Link>
              </Button>
            </section>
          ) : (
            <>
              <section aria-labelledby="tutor-free" className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                <Button
                  id="tutor-free"
                  type="button"
                  className="w-full sm:w-auto"
                  disabled={busy}
                  onClick={() => requestStart({ scenarioId: null })}
                >
                  {starting && starting.scenarioId === null ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  ) : (
                    <MessageCircle className="h-4 w-4" aria-hidden />
                  )}
                  {t('Free conversation', '자유 대화')}
                </Button>
                <Button asChild variant="outline" className="w-full sm:w-auto">
                  <Link to="/tutor/vocabulary">
                    <BookOpen className="h-4 w-4" aria-hidden />
                    {t('View vocabulary', '단어장 보기')}
                  </Link>
                </Button>
                <Button asChild variant="outline" className="w-full sm:w-auto">
                  <Link to="/journal">
                    <NotebookPen className="h-4 w-4" aria-hidden />
                    {t('Daily journal', '오늘의 일기')}
                  </Link>
                </Button>
              </section>

              {groups.map((group) => {
                const label = DIFFICULTY_LABEL[group.difficulty] ?? [group.difficulty, group.difficulty];
                return (
                  <section key={group.difficulty} aria-label={t(...label)}>
                    <h2 className="mb-2 text-sm font-semibold text-foreground">{t(...label)}</h2>
                    <ul className="grid gap-2 sm:grid-cols-2">
                      {group.items.map((sc) => {
                        const isStarting = starting?.scenarioId === sc.id;
                        return (
                          <li key={sc.id}>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => requestStart({ scenarioId: sc.id })}
                              className={`flex h-full w-full flex-col gap-1 rounded-xl border border-border bg-card p-3 text-left hover:border-accent-blue hover:bg-accent-blue-soft/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue disabled:pointer-events-none disabled:opacity-60 ${LIFT_CLASS}`}
                            >
                              <span className="flex items-start justify-between gap-2">
                                <span className="min-w-0 break-keep text-sm font-semibold text-foreground">
                                  {language === 'ko' ? sc.titleKo : sc.titleEn}
                                </span>
                                {isStarting ? (
                                  <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
                                ) : (
                                  <Badge variant="secondary" className="shrink-0">{t(...label)}</Badge>
                                )}
                              </span>
                              <span className="break-keep text-xs text-muted-foreground">
                                {language === 'ko' ? sc.descriptionKo : sc.descriptionEn}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
            </>
          )}

          <section aria-labelledby="tutor-history">
            <h2 id="tutor-history" className="mb-2 text-sm font-semibold text-foreground">
              {t('Your sessions', '내 세션')}
            </h2>
            {sessions.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
                {t('No sessions yet. Start one above!', '아직 세션이 없어요. 위에서 시작해 보세요!')}
              </p>
            ) : (
              <ul className="space-y-2">
                {sessions.map((s) => (
                  <li key={s.id} className="flex items-stretch gap-1 rounded-xl border border-border bg-card">
                    <Link
                      to={sessionLink(s)}
                      className="min-w-0 flex-1 rounded-l-xl p-3 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue"
                    >
                      <span className="block truncate text-sm font-medium text-foreground">{sessionTitle(s, language)}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                        <span>{formatDate(s.startedAt)}</span>
                        <Badge variant={s.status === 'active' ? 'default' : 'outline'}>{t(...STATUS_LABEL[s.status])}</Badge>
                        <span>{t(`${s.messageCount} messages`, `메시지 ${s.messageCount}개`)}</span>
                      </span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => setToDelete(s)}
                      aria-label={t(`Delete session: ${sessionTitle(s, language)}`, `세션 삭제: ${sessionTitle(s, language)}`)}
                      className="flex w-11 shrink-0 items-center justify-center rounded-r-xl text-muted-foreground hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {moreAvailable ? (
              <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => void loadMore()} disabled={loadingMore}>
                {loadingMore ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
                {t('Load more', '더 보기')}
              </Button>
            ) : null}
          </section>
        </>
      )}

      <PrivacyNoticeDialog
        open={noticeFor !== null}
        onAccept={() => {
          acknowledgeNotice(userId);
          if (noticeFor) void start(noticeFor);
        }}
        onCancel={() => setNoticeFor(null)}
      />

      <AlertDialog open={toDelete !== null} onOpenChange={(open) => { if (!open) setToDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('Delete this session?', '이 세션을 삭제할까요?')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t(
                'The conversation is deleted for good. Words you learned are kept.',
                '대화가 완전히 삭제돼요. 배운 단어는 그대로 남아요.',
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('Cancel', '취소')}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void confirmDelete()}>{t('Delete', '삭제')}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

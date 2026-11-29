import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router';
import { motion } from 'motion/react';
import { ArrowLeft, Video, Send, Loader2, Sparkles } from 'lucide-react';
import { Message } from '../types';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { getFriendsList, type FriendRow } from '@/api/friendsApi';
import { createChat, getChatsForUser, getMessages, sendMessage } from '@/api/chatApi';
import { createCallInvite } from '@/api/callInviteApi';
import { translateText } from '@/api/translateApi';
import { UserAvatar } from './UserAvatar';
import { ConversationPrompts } from './ConversationPrompts';
import { Skeleton } from './ui/skeleton';
import { ErrorBanner } from './ui/error-banner';
import { friendlyLoadError } from '@/lib/loadError';

type ChatPartner = {
  id: string;
  name: string;
  avatar: string;
  profileImage?: string | null;
  nativeLanguage?: string | null;
};

export function Chat() {
  const { partnerId } = useParams();
  const navigate = useNavigate();
  const { t, language } = useLanguage();
  const { userId } = useAuth();
  const [messages, setMessages] = useState<Message[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [partner, setPartner] = useState<ChatPartner | null>(null);
  const [loadingPartner, setLoadingPartner] = useState(true);
  const [startingCall, setStartingCall] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(true);
  // Friendly text when the partner / message load failed, plus a counter the Retry buttons bump to re-run the load.
  const [partnerError, setPartnerError] = useState<string | null>(null);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [sendingMessage, setSendingMessage] = useState(false);
  const [chatId, setChatId] = useState<number | null>(null);
  const [promptsOpen, setPromptsOpen] = useState(false);
  const [translations, setTranslations] = useState<Record<string, string>>({});
  // Latest `t` for the load effects below, so switching language doesn't refetch the chat.
  const tRef = useRef(t);
  tRef.current = t;
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const directCallId = useMemo(() => {
    const me = Number(userId || 0);
    const them = Number(partnerId || 0);
    if (!me || !them) return null;
    const low = Math.min(me, them);
    const high = Math.max(me, them);
    return `direct-${low}-${high}`;
  }, [partnerId, userId]);

  const goBack = () => {
    navigate(-1);
  };

  const markChatSeen = useCallback((targetChatId: number, seenAt: Date) => {
    if (!userId) return;
    try {
      const key = `chatSeenAt:${userId}`;
      const raw = window.localStorage.getItem(key);
      const parsed = raw ? (JSON.parse(raw) as Record<string, string>) : {};
      parsed[String(targetChatId)] = seenAt.toISOString();
      window.localStorage.setItem(key, JSON.stringify(parsed));
    } catch {
      // Ignore localStorage failures.
    }
  }, [userId]);

  useEffect(() => {
    let cancelled = false;

    async function loadPartner() {
      if (!partnerId) {
        setPartner(null);
        setLoadingPartner(false);
        return;
      }
      setLoadingPartner(true);
      setPartnerError(null);

      if (!userId) {
        if (!cancelled) {
          setPartner(null);
          setLoadingPartner(false);
        }
        return;
      }

      try {
        const friends = await getFriendsList(userId);
        if (cancelled) return;
        const row = friends.find((f) => String(f.id) === String(partnerId));
        if (!row) {
          setPartner(null);
          setLoadingPartner(false);
          return;
        }
        setPartner(friendRowToPartner(row));
      } catch (e) {
        if (!cancelled) {
          setPartner(null);
          setPartnerError(friendlyLoadError(e, tRef.current, tRef.current("We couldn't load this chat.", '채팅을 불러오지 못했어요.')));
        }
      } finally {
        if (!cancelled) setLoadingPartner(false);
      }
    }

    void loadPartner();
    return () => {
      cancelled = true;
    };
  }, [partnerId, userId, reloadKey]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    let cancelled = false;

    async function loadConversation() {
      if (!userId || !partnerId) {
        if (!cancelled) {
          setChatId(null);
          setMessages([]);
          setLoadingMessages(false);
        }
        return;
      }

      setLoadingMessages(true);
      setMessagesError(null);
      try {
        const chats = await getChatsForUser(userId);
        let existingChat = chats.find((c) => {
          const sender = String(c.senderId);
          const receiver = String(c.receiverId);
          return (
            (sender === String(userId) && receiver === String(partnerId)) ||
            (sender === String(partnerId) && receiver === String(userId))
          );
        });

        if (!existingChat) {
          const created = await createChat(userId, String(partnerId));
          if (created) existingChat = created;
        }

        if (!existingChat) {
          if (!cancelled) {
            setChatId(null);
            setMessages([]);
            setLoadingMessages(false);
          }
          return;
        }

        const activeChatId = Number(existingChat.id);
        const rows = await getMessages(activeChatId);
        if (cancelled) return;

        setChatId(activeChatId);
        const mappedRows = rows
          .map((row) => ({
            id: String(row.id),
            senderId: String(row.senderId),
            text: String(row.text ?? ''),
            timestamp: row.createdAt ? new Date(row.createdAt) : new Date(),
          }))
          .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
        setMessages(mappedRows);
        markChatSeen(activeChatId, mappedRows[mappedRows.length - 1]?.timestamp ?? new Date());
      } catch (e) {
        if (!cancelled) {
          setChatId(null);
          setMessages([]);
          setMessagesError(friendlyLoadError(e, tRef.current, tRef.current("We couldn't load your messages.", '메시지를 불러오지 못했어요.')));
        }
      } finally {
        if (!cancelled) setLoadingMessages(false);
      }
    }

    void loadConversation();
    return () => {
      cancelled = true;
    };
  }, [userId, partnerId, markChatSeen, reloadKey]);

  useEffect(() => {
    if (!chatId) return;

    let cancelled = false;
    const intervalId = window.setInterval(async () => {
      try {
        const rows = await getMessages(chatId);
        if (cancelled) return;

        const mapped = rows
          .map((row) => ({
            id: String(row.id),
            senderId: String(row.senderId),
            text: String(row.text ?? ''),
            timestamp: row.createdAt ? new Date(row.createdAt) : new Date(),
          }))
          .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());

        setMessages((prev) => {
          const tempMessages = prev.filter((msg) => msg.id.startsWith('temp-'));
          return [...mapped, ...tempMessages];
        });
        markChatSeen(chatId, mapped[mapped.length - 1]?.timestamp ?? new Date());
      } catch {
        // Silent retry on next polling tick.
      }
    }, 3000);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [chatId, markChatSeen]);

  useEffect(() => {
    let cancelled = false;
    const targetLang = language === 'ko' ? 'Korean' : 'English';
    // Hangul block — if any character is Korean, treat the whole message as Korean.
    const hasHangul = (s: string) => /[\u1100-\u11FF\u3130-\u318F\uAC00-\uD7AF]/.test(s);
    const todo = messages.filter((m) => {
      const cacheKey = `${m.id}:${language}`;
      if (!m.text?.trim() || translations[cacheKey] || m.id.startsWith('temp-')) return false;
      const messageIsKorean = hasHangul(m.text);
      const targetIsKorean = language === 'ko';
      // Already in the right language — no translate call needed.
      if (messageIsKorean === targetIsKorean) return false;
      return true;
    });
    if (todo.length === 0) return;
    void (async () => {
      const results = await Promise.all(
        todo.map(async (m) => {
          const translated = await translateText(m.text, 'auto', targetLang);
          return { key: `${m.id}:${language}`, value: translated || m.text };
        })
      );
      if (cancelled) return;
      setTranslations((prev) => {
        const next = { ...prev };
        for (const { key, value } of results) next[key] = value;
        return next;
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [messages, language, translations]);

  const sendText = async (raw: string, opts: { fromInput?: boolean } = {}) => {
    const text = raw.trim();
    if (!text || !userId || !chatId || sendingMessage) return;

    const optimisticMessage: Message = {
      id: `temp-${Date.now()}`,
      senderId: String(userId),
      text,
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, optimisticMessage]);
    if (opts.fromInput) setNewMessage('');
    setPromptsOpen(false);
    setSendingMessage(true);

    try {
      const saved = await sendMessage(chatId, userId, text);
      if (!saved) return;

      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === optimisticMessage.id
            ? {
                id: String(saved.id),
                senderId: String(saved.senderId),
                text: String(saved.text ?? text),
                timestamp: saved.createdAt ? new Date(saved.createdAt) : optimisticMessage.timestamp,
              }
            : msg
        )
      );
      markChatSeen(chatId, saved.createdAt ? new Date(saved.createdAt) : new Date());
    } catch {
      setMessages((prev) => prev.filter((msg) => msg.id !== optimisticMessage.id));
      if (opts.fromInput) setNewMessage(text);
    } finally {
      setSendingMessage(false);
    }
  };

  const handleSend = () => sendText(newMessage, { fromInput: true });

  const handleInsertPrompt = (text: string) => {
    setNewMessage(text);
    setPromptsOpen(false);
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  const isEmptyConversation = !loadingMessages && messages.length === 0 && Boolean(chatId);

  if (loadingPartner) {
    return (
      <div
        className="size-full flex flex-col bg-card"
        role="status"
        aria-busy="true"
        aria-label={t('Loading chat…', '채팅 불러오는 중…')}
      >
        <div className="border-b border-border px-4 py-3 flex items-center gap-3">
          <Skeleton className="size-6" />
          <Skeleton className="size-10 rounded-full" />
          <Skeleton className="h-4 w-32" />
        </div>
        <div className="flex-1 p-4 space-y-4">
          <Skeleton className="h-10 w-2/3 rounded-2xl" />
          <Skeleton className="h-10 w-1/2 rounded-2xl ml-auto" />
          <Skeleton className="h-10 w-3/5 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (partnerError) {
    return (
      <div className="size-full flex items-center justify-center p-6">
        <div className="w-full max-w-md">
          <ErrorBanner message={partnerError} onRetry={() => setReloadKey((k) => k + 1)} />
          <button type="button" onClick={goBack} className="text-accent-blue hover:underline text-sm">
            {t('Go back', '뒤로 가기')}
          </button>
        </div>
      </div>
    );
  }

  if (!partner) {
    return (
      <div className="size-full flex items-center justify-center">
        <div className="text-center">
          <p className="text-muted-foreground">{t('Partner not found', '파트너를 찾을 수 없습니다')}</p>
          <button type="button" onClick={goBack} className="text-accent-blue hover:underline mt-2 inline-block">
            {t('Go back', '뒤로 가기')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="size-full flex flex-col bg-card">
      <div className="border-b border-border px-4 py-3 flex items-center gap-3 bg-card">
        <button type="button" onClick={goBack} className="text-muted-foreground hover:text-foreground">
          <ArrowLeft className="w-6 h-6" />
        </button>
        <UserAvatar
          seed={partner.id}
          name={partner.name}
          profileImage={partner.profileImage}
          nativeLanguage={partner.nativeLanguage}
          size="md"
        />
        <div className="flex-1 min-w-0">
          <h3 className="font-semibold text-foreground truncate">{partner.name}</h3>
        </div>
        <button
          type="button"
          onClick={async () => {
            if (!directCallId || !userId || !partnerId) {
              navigate('/schedule');
              return;
            }
            // Ring the partner. The call opens even if the invite fails; the id lets the call page
            // cancel the ring if the caller leaves before the partner accepts.
            setStartingCall(true);
            const invite = await createCallInvite(userId, String(partnerId), directCallId);
            navigate(`/call/${directCallId}`, { state: { inviteId: invite?.id ?? null } });
          }}
          disabled={startingCall}
          className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-accent-blue text-accent-blue-foreground hover:bg-accent-blue/90 disabled:opacity-60"
          aria-label={t('Start video call', '영상 통화 시작')}
          title={t('Start video call', '영상 통화 시작')}
        >
          {startingCall ? <Loader2 className="w-4 h-4 animate-spin" /> : <Video className="w-4 h-4" />}
        </button>
      </div>

      {isEmptyConversation ? (
        <ConversationPrompts
          variant="empty-state"
          open
          onClose={() => {}}
          onSend={(text) => void sendText(text)}
          onInsert={handleInsertPrompt}
          partnerName={partner.name}
        />
      ) : (
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {loadingMessages ? (
            <div className="space-y-4" role="status" aria-busy="true" aria-label={t('Loading messages…', '메시지 불러오는 중…')}>
              <Skeleton className="h-10 w-2/3 rounded-2xl" />
              <Skeleton className="h-10 w-1/2 rounded-2xl ml-auto" />
              <Skeleton className="h-10 w-3/5 rounded-2xl" />
            </div>
          ) : null}
          {messagesError ? (
            <ErrorBanner message={messagesError} onRetry={() => setReloadKey((k) => k + 1)} />
          ) : null}
          {messages.map((message, index) => {
            const isOwn = message.senderId === (userId || 'user-1');
            const translatedText = translations[`${message.id}:${language}`];
            const displayText = translatedText || message.text;

            return (
              <motion.div
                key={message.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.05 }}
                className={`flex flex-col ${isOwn ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[78%] rounded-2xl px-4 py-3 ${
                    isOwn
                      ? 'bg-accent-blue text-accent-blue-foreground rounded-br-md'
                      : 'bg-muted text-foreground rounded-bl-md'
                  }`}
                >
                  <p className="text-sm leading-relaxed break-words">{displayText}</p>
                </div>
                <p className={`text-[11px] mt-1 px-1 ${isOwn ? 'text-muted-foreground' : 'text-muted-foreground'}`}>
                  {message.timestamp.toLocaleTimeString([], {
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                </p>
              </motion.div>
            );
          })}
          <div ref={messagesEndRef} />
        </div>
      )}

      {!isEmptyConversation && (
        <ConversationPrompts
          variant="panel"
          open={promptsOpen}
          onClose={() => setPromptsOpen(false)}
          onSend={(text) => void sendText(text)}
          onInsert={handleInsertPrompt}
          partnerName={partner.name}
        />
      )}

      <div className="border-t border-border p-4 bg-card">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPromptsOpen((open) => !open)}
            aria-label={
              promptsOpen
                ? t('Hide conversation prompts', '대화 프롬프트 숨기기')
                : t('Show conversation prompts', '대화 프롬프트 보기')
            }
            aria-pressed={promptsOpen}
            title={t('Conversation prompts', '대화 프롬프트')}
            className={`shrink-0 w-10 h-10 rounded-full flex items-center justify-center transition-colors ${
              promptsOpen
                ? 'bg-accent-purple-soft text-accent-purple'
                : 'bg-muted text-muted-foreground hover:bg-muted-foreground/20 hover:text-foreground'
            }`}
          >
            <Sparkles className="w-[18px] h-[18px]" />
          </button>
          <div className="relative flex-1">
            <input
              ref={inputRef}
              type="text"
              value={newMessage}
              onChange={(e) => setNewMessage(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void handleSend()}
              placeholder={t('Type a message...', '메시지를 입력하세요...')}
              className="w-full pl-4 pr-14 py-3.5 rounded-full border border-border focus:outline-none focus:ring-2 focus:ring-accent-blue focus:border-transparent text-sm"
              disabled={loadingMessages || sendingMessage || !chatId}
            />
            <button
              type="button"
              onClick={() => void handleSend()}
              disabled={!newMessage.trim() || loadingMessages || sendingMessage || !chatId}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-accent-blue text-accent-blue-foreground flex items-center justify-center hover:bg-accent-blue/90 disabled:bg-muted-foreground/50 disabled:cursor-not-allowed transition-colors"
              aria-label={t('Send', '보내기')}
            >
              <Send className="w-[18px] h-[18px]" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function friendRowToPartner(row: FriendRow): ChatPartner {
  const fullName = `${row.firstName || ''} ${row.lastName || ''}`.trim() || 'Partner';
  return {
    id: String(row.id),
    name: fullName,
    avatar: '👤',
    profileImage: row.profileImage ?? null,
    nativeLanguage: row.nativeLanguage ?? null,
  };
}

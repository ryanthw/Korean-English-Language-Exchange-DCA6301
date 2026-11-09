// TEMPORARY (task 037 plan D4): a dev-only page to try the voice controls before D6KELE-15's chat
// page exists. It mimics D6KELE-15's slot contract (composer leadingControls, bubble actions,
// onReply) with a fake tutor that answers after 1 s. Registered only in dev builds
// (routes.tsx) and deleted in part 2, when the controls move into the real slots.
// Its own chrome is English-only on purpose (developer tool); the voice controls use t().
import { useState } from 'react';
import { useLanguage } from '../../../context/LanguageContext';
import { Button } from '../../ui/button';
import { MicButton } from './MicButton';
import { ReplayButton } from './ReplayButton';
import { SpeakerToggle } from './SpeakerToggle';
import { useTutorVoice, type VoiceSendPayload } from './useTutorVoice';

interface FakeMessage {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  inputMode?: 'text' | 'voice';
  /** Stands in for the learner bubble's correction note, which must never be spoken. */
  correction?: string;
}

const OPENING: Record<string, string> = {
  Korean: '안녕하세요! 오늘은 카페에서 주문하는 연습을 해 볼게요. 무엇을 마시고 싶어요?',
  English: "Hi! Today let's practice ordering at a café. What would you like to drink?",
};

const fakeReply = (targetLanguage: string, said: string) =>
  targetLanguage === 'Korean'
    ? `좋아요! "${said}"라고 하셨네요. 따뜻한 걸로 드릴까요, 아니면 차가운 걸로 드릴까요? 사이즈도 말해 주세요.`
    : `Great! You said "${said}". Would you like it hot or iced? And what size would you like?`;

export function VoiceSandbox() {
  const { language, setLanguage } = useLanguage();
  const [targetLanguage, setTargetLanguage] = useState('Korean');
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [failSaves, setFailSaves] = useState(false);
  const [replyPending, setReplyPending] = useState(false);
  const [text, setText] = useState('');
  const [sent, setSent] = useState<VoiceSendPayload[]>([]);
  const [messages, setMessages] = useState<FakeMessage[]>([{ id: 1, role: 'assistant', content: OPENING.Korean }]);
  const sessionId = `sandbox-${targetLanguage}`;

  const voice = useTutorVoice({
    sessionId,
    targetLanguage,
    voiceEnabled,
    replyPending,
    onSend: (payload) => send(payload.content, payload),
    saveVoiceEnabled: async (enabled) => {
      await new Promise((r) => setTimeout(r, 300));
      if (failSaves) throw new Error('fake save failure');
      setVoiceEnabled(enabled);
    },
  });

  async function send(content: string, payload?: VoiceSendPayload) {
    if (payload) setSent((list) => [payload, ...list].slice(0, 5));
    const userMessage: FakeMessage = {
      id: Date.now(),
      role: 'user',
      content,
      inputMode: payload ? 'voice' : 'text',
      correction: 'Correction (fake): this note must never be read aloud.',
    };
    setMessages((list) => [...list, userMessage]);
    setReplyPending(true);
    await new Promise((r) => setTimeout(r, 1000));
    const reply: FakeMessage = { id: Date.now() + 1, role: 'assistant', content: fakeReply(targetLanguage, content) };
    setMessages((list) => [...list, reply]);
    setReplyPending(false);
    voice.onReply(reply); // D6KELE-15's onReply(message)
  }

  const switchTarget = (next: string) => {
    setTargetLanguage(next);
    setMessages([{ id: Date.now(), role: 'assistant', content: OPENING[next] }]);
  };

  const resetFlags = () => {
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith('langmatch.tutor.'))
        .forEach((k) => localStorage.removeItem(k));
    } catch {
      // storage blocked
    }
    setVoiceEnabled(false);
  };

  return (
    <div className="mx-auto flex h-full w-full max-w-2xl flex-col gap-3 p-4">
      <header className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-lg font-semibold">Voice sandbox (dev only)</h1>
        <select className="rounded-md border bg-background px-2 py-1 text-sm" value={targetLanguage} onChange={(e) => switchTarget(e.target.value)} aria-label="Target language">
          <option>Korean</option>
          <option>English</option>
        </select>
        <Button size="sm" variant="outline" onClick={() => setLanguage(language === 'en' ? 'ko' : 'en')}>
          UI: {language.toUpperCase()}
        </Button>
        <SpeakerToggle voice={voice} />
      </header>

      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <span>phase: <b>{voice.phase}</b></span>
        <span>voiceEnabled (saved): <b>{String(voiceEnabled)}</b></span>
        <label className="flex items-center gap-1">
          <input type="checkbox" checked={failSaves} onChange={(e) => setFailSaves(e.target.checked)} /> fail saves
        </label>
        <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={resetFlags}>
          reset notice + auto-on
        </Button>
      </div>

      <ol className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto rounded-lg border p-3">
        {messages.map((m) => (
          <li key={m.id} className={m.role === 'user' ? 'self-end max-w-[85%]' : 'self-start max-w-[85%]'}>
            <div className={m.role === 'user' ? 'rounded-2xl bg-primary px-3 py-2 text-primary-foreground break-keep' : 'rounded-2xl bg-muted px-3 py-2 break-keep'}>
              {m.content}
              {m.inputMode === 'voice' && <span className="ml-1 text-xs opacity-70">🎤</span>}
            </div>
            {m.correction && <p className="mt-1 text-xs text-muted-foreground">{m.correction}</p>}
            {m.role === 'assistant' && (
              <div className="mt-0.5">
                <ReplayButton voice={voice} message={m} />
              </div>
            )}
          </li>
        ))}
        {replyPending && <li className="self-start text-sm text-muted-foreground">tutor is typing…</li>}
      </ol>

      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim() || replyPending) return;
          void send(text.trim());
          setText('');
        }}
      >
        <MicButton voice={voice} />
        <input
          className="min-w-0 flex-1 rounded-md border bg-background px-3 py-2 text-sm"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Type a message"
          maxLength={1000}
        />
        <Button type="submit" disabled={replyPending || !text.trim()}>
          Send
        </Button>
      </form>

      <details className="text-xs text-muted-foreground">
        <summary>Last voice payloads sent (what onSend received)</summary>
        <pre className="whitespace-pre-wrap">{JSON.stringify(sent, null, 2)}</pre>
      </details>
    </div>
  );
}

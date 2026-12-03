import { memo, useCallback, useRef, useState } from 'react';
import { MessageCircleQuestion, RefreshCw, X } from 'lucide-react';
import { CONVERSATION_PROMPT_CATEGORIES, type ConversationPrompt } from '../../constants/conversationPrompts';
import { useLanguage } from '../../context/LanguageContext';
import { advanceStarter, promptsFor, starterText } from '../../lib/conversationStarters';
import { FadeIn } from '../motion/FadeIn';
import { Button } from '../ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { ToggleGroup, ToggleGroupItem } from '../ui/toggle-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';
import { useNativeLanguage } from './useNativeLanguage';

// Video call conversation starter (task 069, D6KELE-108). Self-contained: it takes no props and keeps
// all of its state here, so opening it or pressing "Another one" never re-renders AgoraCall (whose
// remote video re-attaches on every render). Nothing is sent anywhere: the starter is only shown on
// this user's screen, in their native language, and they say it out loud.

const ALL = 'all';

export const ConversationStarterButton = memo(function ConversationStarterButton() {
  const { t } = useLanguage();
  const nativeLanguage = useNativeLanguage();

  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<string>(ALL);
  const [current, setCurrent] = useState<ConversationPrompt | null>(null);
  /** Bumped on every pick, so the text fades in again even if a pool of one repeats. */
  const [pickCount, setPickCount] = useState(0);
  /** Starters shown during this call. A pool starts over only once all of it has been shown. */
  const seenRef = useRef<Set<string>>(new Set());
  const currentRef = useRef<ConversationPrompt | null>(null);

  const pick = useCallback((categoryId: string) => {
    const pool = promptsFor(categoryId);
    if (pool.length === 0) return;
    const next = advanceStarter(pool, seenRef.current, currentRef.current?.id);
    currentRef.current = next;
    setCurrent(next);
    setPickCount((n) => n + 1);
  }, []);

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (next && !currentRef.current) pick(category);
  };

  const onCategoryChange = (value: string) => {
    // Single-select: clicking the active chip again sends '' (keep the current topic).
    if (!value || value === category) return;
    setCategory(value);
    pick(value);
  };

  const label = t('Conversation starter', '대화 주제');

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={label}
              className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium text-foreground hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted"
            >
              <MessageCircleQuestion className="h-4 w-4" aria-hidden />
            </button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>

      <PopoverContent
        side="bottom"
        collisionPadding={16}
        aria-label={label}
        className="w-[min(20rem,calc(100vw-2rem))] space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-foreground">{label}</h3>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="-mr-2 h-8 w-8"
            aria-label={t('Close', '닫기')}
            onClick={() => setOpen(false)}
          >
            <X className="h-4 w-4" aria-hidden />
          </Button>
        </div>

        <div aria-live="polite" aria-atomic="true" className="min-h-[4.5rem] rounded-lg bg-muted/50 p-3">
          {current ? (
            <FadeIn key={pickCount}>
              <p className="flex items-start gap-2 text-base text-foreground">
                <span aria-hidden className="shrink-0">
                  {current.emoji}
                </span>
                <span lang={nativeLanguage === 'Korean' ? 'ko' : 'en'} className="min-w-0 break-keep break-words">
                  {starterText(current, nativeLanguage)}
                </span>
              </p>
            </FadeIn>
          ) : null}
        </div>

        <Button type="button" variant="outline" size="sm" className="w-full" onClick={() => pick(category)}>
          <RefreshCw className="h-4 w-4" aria-hidden />
          {t('Another one', '다른 주제')}
        </Button>

        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          value={category}
          onValueChange={onCategoryChange}
          aria-label={t('Topic', '주제')}
          className="w-full flex-wrap gap-1.5"
        >
          <ToggleGroupItem value={ALL} className="flex-none rounded-full px-3 data-[variant=outline]:border-l first:rounded-full last:rounded-full">
            {t('All', '전체')}
          </ToggleGroupItem>
          {CONVERSATION_PROMPT_CATEGORIES.map((c) => (
            <ToggleGroupItem
              key={c.id}
              value={c.id}
              className="flex-none rounded-full px-3 data-[variant=outline]:border-l first:rounded-full last:rounded-full"
            >
              <span aria-hidden>{c.emoji}</span>
              {t(c.labelEn, c.labelKo)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </PopoverContent>
    </Popover>
  );
});

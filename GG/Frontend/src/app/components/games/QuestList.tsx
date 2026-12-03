import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, Loader2, Play, Target } from 'lucide-react';
import { getUserQuests, type UserQuest } from '@/api/questsApi';
import { useLanguage } from '../../context/LanguageContext';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Progress } from '../ui/progress';
import {
  completedLabel,
  gameTypeLabel,
  questPercent,
  resetLabel,
  soloGameForQuest,
  sortQuests,
  type SoloGameKind,
} from './questDisplay';

type QuestListProps = {
  userId: string;
  /** From `?quest=<id>` (the dashboard's quest card): highlighted and scrolled into view. */
  highlightQuestId: number | null;
  onPlay: (game: SoloGameKind) => void;
  onBack: () => void;
};

/** The user's individual quests (task 076, D6KELE-80; plan D1, D9). */
export function QuestList({ userId, highlightQuestId, onPlay, onBack }: QuestListProps) {
  const { t } = useLanguage();
  const [quests, setQuests] = useState<UserQuest[] | null>(null);
  const [failed, setFailed] = useState(false);
  const highlightRef = useRef<HTMLLIElement | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    setQuests(null);
    const rows = await getUserQuests(userId);
    if (rows === null) setFailed(true);
    else setQuests(sortQuests(rows));
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (quests && highlightRef.current) highlightRef.current.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [quests]);

  return (
    <div className="size-full overflow-y-auto bg-background p-4 text-foreground sm:p-6">
      <div className="mx-auto w-full max-w-md">
        <button
          type="button"
          onClick={onBack}
          className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          {t('Back to games', '게임으로 돌아가기')}
        </button>

        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10">
            <Target className="h-5 w-5 text-primary" />
          </div>
          <div className="min-w-0">
            <h2 className="text-2xl font-bold">{t('Quests', '퀘스트')}</h2>
            <p className="text-sm text-muted-foreground">
              {t('Finish games to complete quests and earn bonus XP.', '게임을 끝내고 퀘스트를 완료해 보너스 XP를 받으세요.')}
            </p>
          </div>
        </div>

        {failed ? (
          <div className="rounded-xl border border-border bg-card p-4 text-sm">
            <p>{t('Could not load your quests.', '퀘스트를 불러오지 못했습니다.')}</p>
            <Button size="sm" variant="outline" className="mt-3" onClick={() => void load()}>
              {t('Try again', '다시 시도')}
            </Button>
          </div>
        ) : quests === null ? (
          <div className="flex justify-center py-10" role="status" aria-label={t('Loading quests', '퀘스트 불러오는 중')}>
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
          </div>
        ) : quests.length === 0 ? (
          <p className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
            {t('No quests right now. Check back later.', '지금은 퀘스트가 없어요. 나중에 다시 확인해 주세요.')}
          </p>
        ) : (
          <ul className="space-y-3">
            {quests.map((quest) => {
              const highlighted = quest.id === highlightQuestId;
              const percent = questPercent(quest.userProgress, quest.goal);
              return (
                <li
                  key={quest.id}
                  ref={highlighted ? highlightRef : undefined}
                  className={`rounded-xl border bg-card p-4 ${highlighted ? 'border-primary ring-2 ring-primary/30' : 'border-border'} ${quest.completed ? 'opacity-80' : ''}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="break-words font-semibold">{quest.title}</h3>
                      {quest.description ? (
                        <p className="mt-0.5 break-words text-sm text-muted-foreground">{quest.description}</p>
                      ) : null}
                    </div>
                    <span className="shrink-0 text-sm font-semibold text-primary">+{quest.xpReward} XP</span>
                  </div>

                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Badge variant="secondary">{gameTypeLabel(quest.gameType, t)}</Badge>
                    <Badge variant="outline">{resetLabel(quest.resetType, t)}</Badge>
                  </div>

                  {quest.completed ? (
                    <p className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-primary">
                      <CheckCircle2 className="h-4 w-4" />
                      {completedLabel(quest.resetType, t)}
                    </p>
                  ) : (
                    <div className="mt-3 flex items-center gap-3">
                      <div className="min-w-0 flex-1">
                        <Progress
                          value={percent}
                          aria-label={t(
                            `${quest.title}: ${quest.userProgress} of ${quest.goal} done`,
                            `${quest.title}: ${quest.goal}개 중 ${quest.userProgress}개 완료`
                          )}
                        />
                        <p className="mt-1 text-xs text-muted-foreground">
                          {t(`${quest.userProgress} of ${quest.goal} done`, `${quest.goal}개 중 ${quest.userProgress}개 완료`)}
                        </p>
                      </div>
                      <Button size="sm" onClick={() => onPlay(soloGameForQuest(quest.gameType))}>
                        <Play className="h-4 w-4" />
                        {t('Play', '플레이')}
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

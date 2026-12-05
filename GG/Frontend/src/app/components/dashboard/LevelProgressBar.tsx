import { useLanguage } from '../../context/LanguageContext';
import { AnimatedProgress } from '../motion/AnimatedProgress';
import { formatNumber, levelProgressPercent } from './learningStats';

interface LevelProgressBarProps {
  level: number;
  xpIntoLevel: number;
  xpPerLevel: number;
}

export function LevelProgressBar({ level, xpIntoLevel, xpPerLevel }: LevelProgressBarProps) {
  const { t, language } = useLanguage();
  const percent = levelProgressPercent(xpIntoLevel, xpPerLevel);
  const xpText = `${formatNumber(xpIntoLevel, language)} / ${formatNumber(xpPerLevel, language)} XP`;

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-foreground">
        {t('Level', '레벨')} {level}
        <span className="text-muted-foreground"> · {xpText}</span>
      </p>
      <AnimatedProgress tone="green" value={percent} aria-label={t('Level progress', '레벨 진행도')} />
    </div>
  );
}

import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ArrowRight, UserRound } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { UserAvatar } from '../UserAvatar';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Skeleton } from '../ui/skeleton';
import { FadeIn } from '../motion/FadeIn';
import { PRESS_CLASS } from '../motion/motionPresets';
import { CardIconBadge } from './CardIconBadge';
import { DashboardEmptyState } from './DashboardEmptyState';
import { useEmptyStateCopy } from './emptyStates';
import { greetingParts, languageLabel, proficiencyLabel } from './profileSummary';
import type { ProfileSummary } from './types';

interface ProfileSummaryCardProps {
  data?: ProfileSummary;
  loading?: boolean;
}

export function ProfileSummaryCard({ data, loading }: ProfileSummaryCardProps) {
  const { t, language } = useLanguage();
  const { userId } = useAuth();
  const emptyCopy = useEmptyStateCopy();

  let body: ReactNode;
  if (loading) {
    body = (
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <Skeleton className="h-14 w-14 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-5 w-48" />
          </div>
        </div>
        <Skeleton className="h-8 w-28" />
      </div>
    );
  } else if (!data || !data.profileComplete) {
    body = <DashboardEmptyState icon={UserRound} {...emptyCopy.profile} />;
  } else {
    const hello = greetingParts(data.firstName, t);
    const greetingText = `${hello.before}${hello.name}${hello.after}`;
    const native = languageLabel(data.nativeLanguage, t);
    const target = languageLabel(data.targetLanguage, t);
    const proficiency = proficiencyLabel(data.proficiency, t);
    // Read instead of the arrow: "English, learning Korean" / "영어, 한국어 학습 중".
    const learning = <span className="sr-only">{t('learning', '학습 중')}</span>;
    body = (
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          {/* Same seed as View Profile, so the generated face matches (task 008 plan, D1). */}
          <UserAvatar
            seed={userId ?? data.firstName}
            name={data.firstName}
            profileImage={data.photo}
            nativeLanguage={data.nativeLanguage}
            size="lg"
            className="shrink-0"
          />
          <div className="min-w-0 flex-1 space-y-1">
            {/* Flex items read as separate blocks, so assistive tech gets the whole greeting
                from the sr-only copy and the truncating layout is hidden from it. */}
            <p className="text-base font-semibold text-foreground" title={greetingText}>
              <span className="sr-only">{greetingText}</span>
              <span className="flex min-w-0" aria-hidden>
                <span className="shrink-0 whitespace-pre">{hello.before}</span>
                <span className="truncate">{hello.name}</span>
                <span className="shrink-0 whitespace-pre">{hello.after}</span>
              </span>
            </p>
            {target ? (
              <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted-foreground">
                {native ? (
                  <>
                    <span>{native}</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                  </>
                ) : null}
                {language === 'ko' ? null : learning}
                <span className="font-medium text-foreground">{target}</span>
                {language === 'ko' ? learning : null}
                {proficiency ? <Badge variant="secondary">{proficiency}</Badge> : null}
              </p>
            ) : null}
          </div>
        </div>
        <Button asChild variant="outline" size="sm" className={PRESS_CLASS}>
          <Link to="/edit-profile">{t('Edit Profile', '프로필 편집')}</Link>
        </Button>
      </div>
    );
  }

  return (
    <Card className="gap-4">
      <CardHeader className="pt-5">
        <div className="flex min-w-0 items-center gap-2">
          <CardIconBadge icon={UserRound} tone="blue" />
          <CardTitle className="font-semibold">{t('My profile', '내 프로필')}</CardTitle>
        </div>
      </CardHeader>
      <CardContent className="pb-5">{loading ? body : <FadeIn>{body}</FadeIn>}</CardContent>
    </Card>
  );
}

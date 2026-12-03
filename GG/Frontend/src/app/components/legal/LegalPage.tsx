import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useLanguage } from '../../context/LanguageContext';

// Shared contact line for the Terms and Privacy pages (task 074, D4).
export const LEGAL_CONTACT_EMAIL = 'langmatch.dca6301@gmail.com';
// Update this whenever the text of either page changes.
export const LEGAL_LAST_UPDATED = '2026-11-29';

export type LegalSection = { heading: string; body: ReactNode };

type LegalPageProps = {
  title: string;
  intro: string;
  sections: LegalSection[];
  /** The other legal page, linked at the bottom. */
  related: { to: string; label: string };
};

/** Public, signed-out-friendly layout for the Terms of Service and Privacy Policy pages. */
export function LegalPage({ title, intro, sections, related }: LegalPageProps) {
  const { t } = useLanguage();
  return (
    <div className="size-full overflow-y-auto bg-background p-4 text-foreground sm:p-6">
      <article className="mx-auto w-full max-w-2xl rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-8">
        <h1 className="text-2xl font-bold">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {t('Last updated', '최종 수정일')}: {LEGAL_LAST_UPDATED}
        </p>
        <p className="mt-4 text-sm leading-relaxed">{intro}</p>

        {sections.map((section) => (
          <section key={section.heading} className="mt-6">
            <h2 className="text-base font-semibold">{section.heading}</h2>
            <div className="mt-2 space-y-2 text-sm leading-relaxed [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5">
              {section.body}
            </div>
          </section>
        ))}

        <section className="mt-6">
          <h2 className="text-base font-semibold">{t('Contact', '문의')}</h2>
          <p className="mt-2 text-sm leading-relaxed">
            {t('Questions? Email the LangMatch team at', '궁금한 점은 LangMatch 팀에 이메일로 문의하세요:')}{' '}
            <a href={`mailto:${LEGAL_CONTACT_EMAIL}`} className="break-all text-primary hover:underline">
              {LEGAL_CONTACT_EMAIL}
            </a>
          </p>
        </section>

        <nav className="mt-8 flex flex-wrap gap-x-4 gap-y-2 border-t border-border pt-4 text-sm">
          <Link to={related.to} className="text-primary hover:underline">
            {related.label}
          </Link>
          <Link to="/register" className="text-primary hover:underline">
            {t('Sign up', '회원가입')}
          </Link>
          <Link to="/login" className="text-primary hover:underline">
            {t('Log in', '로그인')}
          </Link>
        </nav>
      </article>
    </div>
  );
}

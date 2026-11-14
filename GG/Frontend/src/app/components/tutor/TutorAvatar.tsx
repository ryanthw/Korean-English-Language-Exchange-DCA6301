// Decorative tutor avatar (research/tutor-scenarios.md avatar brief): a non-human speech-bubble
// mascot with two dot eyes, a small smile and a Hangul-ㄴ-like cheek stroke. Idle state only; the
// listening/speaking states belong to D6KELE-31. The visible persona name carries the meaning.
export function TutorAvatar({ size = 40, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="presentation"
      aria-hidden="true"
      focusable="false"
      className={`shrink-0 ${className}`}
    >
      <path
        d="M32 6C17.6 6 8 15.4 8 27c0 6.3 2.9 11.8 7.6 15.6L12 56l12.4-6.2c2.4.7 5 1 7.6 1 14.4 0 24-9.4 24-21S46.4 6 32 6z"
        className="fill-primary"
      />
      <circle cx="24" cy="26" r="3.2" className="fill-primary-foreground" />
      <circle cx="40" cy="26" r="3.2" className="fill-primary-foreground" />
      <path d="M25 35c2 3 4.3 4.4 7 4.4s5-1.400 7-4.400" fill="none" strokeWidth="2.6" strokeLinecap="round" className="stroke-primary-foreground" />
      <path d="M47 31v6h-4" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="stroke-primary-foreground" opacity="0.8" />
    </svg>
  );
}

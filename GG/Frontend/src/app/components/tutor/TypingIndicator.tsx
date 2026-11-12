import { useLanguage } from '../../context/LanguageContext';
import { TUTOR_PERSONA } from './persona';
import { TutorAvatar } from './TutorAvatar';

// "The tutor is typing" while a reply is pending. role="status" so screen readers hear it once.
export function TypingIndicator() {
  const { t } = useLanguage();
  const name = t(...TUTOR_PERSONA.name);
  return (
    <div className="flex items-end gap-2" role="status" aria-live="polite">
      <TutorAvatar size={28} />
      <div className="rounded-2xl rounded-bl-md bg-neutral-100 px-4 py-3">
        <span className="sr-only">{t(`${name} is typing…`, `${name}가 입력 중이에요…`)}</span>
        <span aria-hidden="true" className="flex gap-1">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className="h-2 w-2 rounded-full bg-neutral-400 animate-bounce motion-reduce:animate-none"
              style={{ animationDelay: `${i * 150}ms` }}
            />
          ))}
        </span>
      </div>
    </div>
  );
}

// Accent tones for the dashboard (task 051). One place that names the token classes, so a widget
// says `tone="green"` and never builds a class name. The classes are literal strings because
// Tailwind only generates classes it can see whole. Families and their meanings:
// docs/design/ui-spec.md → "Color tokens".

export type Tone = 'blue' | 'green' | 'orange' | 'purple' | 'gold';

interface ToneClasses {
  /** Tinted background (tiles, icon chips, progress tracks). */
  soft: string;
  /** Strong color for icons, text and solid fills. */
  text: string;
  /** Solid fill (progress bar, dots). */
  solid: string;
}

export const TONE: Record<Tone, ToneClasses> = {
  blue: { soft: 'bg-accent-blue-soft', text: 'text-accent-blue', solid: 'bg-accent-blue' },
  green: { soft: 'bg-accent-green-soft', text: 'text-accent-green', solid: 'bg-accent-green' },
  orange: { soft: 'bg-accent-orange-soft', text: 'text-accent-orange', solid: 'bg-accent-orange' },
  purple: { soft: 'bg-accent-purple-soft', text: 'text-accent-purple', solid: 'bg-accent-purple' },
  gold: { soft: 'bg-accent-gold-soft', text: 'text-accent-gold', solid: 'bg-accent-gold' },
};

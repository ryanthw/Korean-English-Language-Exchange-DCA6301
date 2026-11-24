import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import { DURATION_BASE, EASE_OUT } from './motionPresets';
import { useMotionSafe } from './useMotionSafe';

/**
 * Fades its children in on mount (task 052): a widget's loaded body replacing its skeleton.
 * Opacity only, so nothing shifts the layout. Instant with reduced motion.
 */
export function FadeIn({ children, className }: { children: ReactNode; className?: string }) {
  const { reduced, transition } = useMotionSafe();
  return (
    <motion.div
      className={className}
      initial={reduced ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={transition({ duration: DURATION_BASE, ease: EASE_OUT })}
    >
      {children}
    </motion.div>
  );
}

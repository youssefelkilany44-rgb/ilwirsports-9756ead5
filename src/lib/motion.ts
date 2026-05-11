/**
 * ILWIR shared motion presets.
 * Every animated component should import variants/transitions from here so
 * timings, easings and feel stay perfectly consistent across the app.
 */
import type { Transition, Variants } from "framer-motion";

export const ease = {
  spring: [0.22, 1, 0.36, 1] as const,
  outQuart: [0.25, 1, 0.5, 1] as const,
  emphasized: [0.2, 0.8, 0.2, 1] as const,
};

export const dur = {
  fast: 0.14,
  base: 0.22,
  slow: 0.42,
  cinematic: 0.7,
};

export const transitions = {
  base: { duration: dur.base, ease: ease.spring } satisfies Transition,
  fast: { duration: dur.fast, ease: ease.outQuart } satisfies Transition,
  slow: { duration: dur.slow, ease: ease.outQuart } satisfies Transition,
  spring: { type: "spring", stiffness: 380, damping: 28, mass: 0.7 } satisfies Transition,
  springSoft: { type: "spring", stiffness: 220, damping: 26, mass: 0.9 } satisfies Transition,
};

export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: transitions.base },
  exit: { opacity: 0, y: -4, transition: transitions.fast },
};

export const pop: Variants = {
  hidden: { opacity: 0, scale: 0.96 },
  show: { opacity: 1, scale: 1, transition: transitions.spring },
};

export const cardEnter: Variants = {
  hidden: { opacity: 0, y: 14, scale: 0.98 },
  show: { opacity: 1, y: 0, scale: 1, transition: transitions.springSoft },
};

export const stagger = (delay = 0.04, initial = 0.04): Variants => ({
  hidden: {},
  show: {
    transition: { staggerChildren: delay, delayChildren: initial },
  },
});

export const cinematic: Variants = {
  hidden: { opacity: 0, y: 24, scale: 0.97 },
  show: { opacity: 1, y: 0, scale: 1, transition: { duration: dur.cinematic, ease: ease.spring } },
};

/** Standard tap interaction for any pressable surface. */
export const tap = { scale: 0.97 } as const;
export const tapStrong = { scale: 0.94 } as const;

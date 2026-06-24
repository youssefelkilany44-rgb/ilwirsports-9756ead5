/**
 * Centralised motion tokens for <GlobalProofTiles />.
 * Tweak here to retune the cascade without touching the component.
 */
import type { Transition } from "framer-motion";

export type ProofMotionMode = "subtle" | "premium";

export interface ProofMotionTokens {
  stagger: number;
  delayChildren: number;
  itemDuration: number;
  itemEasing: Transition["ease"];
  spring: { stiffness: number; damping: number; mass: number };
  iconDelay: number;
  dotDuration: number;
  shimmer: boolean;
  shimmerDuration: number;
}

export const PROOF_MOTION_TOKENS: Record<ProofMotionMode, ProofMotionTokens> = {
  subtle: {
    stagger: 0.06,
    delayChildren: 0.04,
    itemDuration: 0.32,
    itemEasing: [0.25, 1, 0.5, 1],
    spring: { stiffness: 240, damping: 26, mass: 0.8 },
    iconDelay: 0.1,
    dotDuration: 0.4,
    shimmer: false,
    shimmerDuration: 0,
  },
  premium: {
    stagger: 0.12,
    delayChildren: 0.08,
    itemDuration: 0.5,
    itemEasing: [0.22, 1, 0.36, 1],
    spring: { stiffness: 320, damping: 22, mass: 0.9 },
    iconDelay: 0.18,
    dotDuration: 0.7,
    shimmer: true,
    shimmerDuration: 1.1,
  },
};

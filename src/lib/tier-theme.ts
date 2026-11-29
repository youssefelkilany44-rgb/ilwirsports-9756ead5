/**
 * TIER_THEME — "Forged Ascension" visual identity for membership tiers.
 *
 * SINGLE SOURCE OF TRUTH. Every surface that paints tier color (avatars,
 * rings, names, pricing cards, player card, success scenes, chat bubbles,
 * leaderboards, etc.) MUST import from this file. No local color copies.
 *
 * Visuals only — tier RANK/LOGIC/PERKS live in `membership-perks.ts` and
 * are not affected by this file.
 *
 * Palette intent:
 *   - Free  → matte graphite (no glow, no animation)
 *   - Plus  → emerald (ILWIR brand green)
 *   - Pro   → cool platinum silver (LOW chroma ~230°, no magenta, no cyan)
 *   - Elite → royal gold + 👑
 *
 * Hue rule: no color uses hue 280°–340° (magenta/pink) anywhere.
 */

import type { MembershipTier } from "./membership-perks";

export type TierSheen = "none" | "sweep" | "spin" | "aurora";

export interface TierTheme {
  label: string;
  /** Ring/border gradient (CSS background value). */
  ringGradient: string;
  /** Solid accent (hex) used as text/icon color and as a fallback. */
  accentSolid: string;
  /** Soft glow/shadow color used for halos and bevels. */
  glow: string;
  /** Foil text fill gradient (CSS background) for Night mode. */
  textGradient: string;
  /** High-contrast foil text fill gradient for Day/Light mode (>=4.5:1 on white). */
  textGradientLight: string;
  /** Sheen animation register. CSS transform/opacity only; reduced-motion-safe. */
  sheen: TierSheen;
  /** Render the 👑 crown marker. */
  crown: boolean;
}

export const TIER_THEME: Record<MembershipTier, TierTheme> = {
  free: {
    label: "Free",
    ringGradient: "linear-gradient(135deg, #6B6F71 0%, #44484A 100%)",
    accentSolid: "#B9BEBE",
    glow: "oklch(0.50 0.006 200 / 0)",
    textGradient: "",
    textGradientLight: "",
    sheen: "none",
    crown: false,
  },
  plus: {
    label: "ILWIR+",
    ringGradient: "linear-gradient(135deg, #34E0A0 0%, #138A5D 100%)",
    accentSolid: "#34E0A0",
    glow: "oklch(0.72 0.16 156 / 0.5)",
    textGradient: "linear-gradient(90deg, #6AF0B8, #34E0A0, #138A5D, #34E0A0, #6AF0B8)",
    textGradientLight: "linear-gradient(90deg, #065F46, #047857, #0F766E, #047857, #065F46)",
    sheen: "sweep",
    crown: false,
  },
  pro: {
    label: "Pro",
    /** Neon Performance: EXACTLY 3 hues — neon-gold → neon-sky-blue → neon-green (closing repeat for seamless conic). */
    ringGradient: "conic-gradient(from 0deg, #FFD23F, #2A45F0, #2BE88B, #FFD23F)",
    accentSolid: "#5FE9C8",
    glow: "oklch(0.82 0.18 170 / 0.6)",
    textGradient: "linear-gradient(90deg, #FFD23F, #2A45F0, #2BE88B)",
    textGradientLight: "linear-gradient(90deg, #92400E, #1D4ED8, #047857)",
    sheen: "aurora",
    crown: false,
  },
  elite: {
    label: "Elite",
    ringGradient: "conic-gradient(from 0deg, #FFE9A8, #EFB23E, #C8841F, #FFE9A8)",
    accentSolid: "#FFD96B",
    glow: "oklch(0.90 0.16 84 / 0.85)",
    textGradient: "linear-gradient(90deg, #FFE9A8, #EFB23E, #FFE9A8)",
    textGradientLight: "linear-gradient(90deg, #78350F, #B45309, #92400E)",
    sheen: "spin",
    crown: true,
  },
};

/** Soft inner radial tint used by card surfaces (matches accent, low alpha). */
export const TIER_INNER_TINT: Record<MembershipTier, string> = {
  free: "",
  plus: "radial-gradient(120% 80% at 50% 0%, oklch(0.78 0.15 158 / 0.18), transparent 60%)",
  pro: "radial-gradient(120% 80% at 50% 0%, oklch(0.70 0.14 260 / 0.22), transparent 60%)",
  elite: "radial-gradient(120% 80% at 50% 0%, oklch(0.92 0.16 84 / 0.22), transparent 60%)",
};

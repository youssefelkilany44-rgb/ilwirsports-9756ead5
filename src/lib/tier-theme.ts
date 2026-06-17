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

export type TierSheen = "none" | "sweep" | "spin";

export interface TierTheme {
  label: string;
  /** Ring/border gradient (CSS background value). */
  ringGradient: string;
  /** Solid accent (hex) used as text/icon color and as a fallback. */
  accentSolid: string;
  /** Soft glow/shadow color used for halos and bevels. */
  glow: string;
  /** Foil text fill gradient (CSS background). */
  textGradient: string;
  /** Sheen animation register. CSS transform/opacity only; reduced-motion-safe. */
  sheen: TierSheen;
  /** Render the 👑 crown marker. */
  crown: boolean;
}

export const TIER_THEME: Record<MembershipTier, TierTheme> = {
  free: {
    label: "Free",
    ringGradient:
      "linear-gradient(135deg, oklch(0.50 0.006 200) 0%, oklch(0.38 0.006 200) 100%)",
    accentSolid: "#B9BEBE",
    glow: "oklch(0.50 0.006 200 / 0)",
    textGradient: "",
    sheen: "none",
    crown: false,
  },
  plus: {
    label: "ILWIR+",
    ringGradient:
      "linear-gradient(135deg, oklch(0.80 0.15 158) 0%, oklch(0.58 0.14 160) 100%)",
    accentSolid: "#34E0A0",
    glow: "oklch(0.72 0.16 156 / 0.5)",
    textGradient:
      "linear-gradient(90deg, oklch(0.88 0.14 158), oklch(0.66 0.15 160), oklch(0.88 0.14 158))",
    sheen: "sweep",
    crown: false,
  },
  pro: {
    label: "Pro",
    ringGradient:
      "linear-gradient(135deg, oklch(0.94 0.012 230) 0%, oklch(0.72 0.012 230) 55%, oklch(0.55 0.01 230) 100%)",
    accentSolid: "#DCE3EA",
    glow: "oklch(0.85 0.01 230 / 0.4)",
    textGradient:
      "linear-gradient(90deg, oklch(0.96 0.012 230), oklch(0.78 0.012 230), oklch(0.96 0.012 230))",
    sheen: "sweep",
    crown: false,
  },
  elite: {
    label: "Elite",
    ringGradient:
      "conic-gradient(from 0deg, oklch(0.95 0.13 90), oklch(0.82 0.15 84), oklch(0.64 0.13 70), oklch(0.95 0.13 90))",
    accentSolid: "#FFD96B",
    glow: "oklch(0.90 0.16 84 / 0.85)",
    textGradient:
      "linear-gradient(90deg, oklch(0.96 0.12 90), oklch(0.82 0.15 84), oklch(0.96 0.12 90))",
    sheen: "spin",
    crown: true,
  },
};

/** Soft inner radial tint used by card surfaces (matches accent, low alpha). */
export const TIER_INNER_TINT: Record<MembershipTier, string> = {
  free: "",
  plus:
    "radial-gradient(120% 80% at 50% 0%, oklch(0.78 0.15 158 / 0.18), transparent 60%)",
  pro:
    "radial-gradient(120% 80% at 50% 0%, oklch(0.90 0.012 230 / 0.18), transparent 60%)",
  elite:
    "radial-gradient(120% 80% at 50% 0%, oklch(0.92 0.16 84 / 0.22), transparent 60%)",
};

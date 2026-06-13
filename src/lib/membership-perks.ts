/**
 * Membership perks — forward-compatible tier hook.
 *
 * Memberships ship in Stage 5. Today every signed-in user is "free", but
 * surfaces (EliteIdentityCard, IdentityStatsStrip, PlayerQuickSheet, the
 * shareable card) already read this tier so the moment the membership table
 * lands the gold-foil / holographic / animated-elite styling lights up with
 * NO additional UI work.
 *
 * Do NOT add billing or unlock logic here — that lives with Stage 5 payments.
 * This file is a pure read-only helper for presentation.
 */

export type MembershipTier = "free" | "plus" | "pro" | "elite";

export const TIER_ORDER: readonly MembershipTier[] = ["free", "plus", "pro", "elite"] as const;

export const TIER_LABEL: Record<MembershipTier, string> = {
  free: "Free",
  plus: "ILWIR+",
  pro: "Pro",
  elite: "Elite",
};

/**
 * Returns the membership tier for the given user. Today this is always "free".
 * Stage 5 will swap the body to read from `memberships` without changing the
 * signature.
 */
export function getMembershipTier(_userId?: string | null): MembershipTier {
  return "free";
}

/** Visual hint helpers for tier-differentiated styling. */
export const TIER_VISUALS: Record<MembershipTier, {
  /** Outer frame gradient (1.5px border simulation). */
  frame: string;
  /** Inner overlay tint for cards. */
  innerTint: string;
  /** Whether to show the one-shot foil sheen on mount. */
  showFoil: boolean;
  /** Whether to render the animated Elite ring (reduced-motion gated by caller). */
  eliteRing: boolean;
  /** Short label, e.g. "ILWIR+". */
  label: string;
}> = {
  free: {
    frame:
      "linear-gradient(135deg, oklch(0.78 0.12 82 / 0.85) 0%, oklch(0.55 0.08 82 / 0.55) 22%, oklch(0.18 0 0) 50%, oklch(0.42 0.12 160 / 0.55) 82%, oklch(0.78 0.17 156 / 0.75) 100%)",
    innerTint: "",
    showFoil: true,
    eliteRing: false,
    label: "Free",
  },
  plus: {
    frame:
      "linear-gradient(135deg, oklch(0.88 0.16 84) 0%, oklch(0.72 0.14 82) 35%, oklch(0.45 0.10 82) 65%, oklch(0.88 0.16 84) 100%)",
    innerTint:
      "radial-gradient(120% 80% at 50% 0%, oklch(0.88 0.16 84 / 0.18), transparent 60%)",
    showFoil: true,
    eliteRing: false,
    label: "ILWIR+",
  },
  pro: {
    frame:
      "conic-gradient(from 200deg, oklch(0.86 0.10 200) 0%, oklch(0.78 0.17 156) 25%, oklch(0.88 0.16 84) 50%, oklch(0.82 0.14 320) 75%, oklch(0.86 0.10 200) 100%)",
    innerTint:
      "radial-gradient(120% 80% at 0% 0%, oklch(0.82 0.14 320 / 0.18), transparent 55%), radial-gradient(120% 80% at 100% 100%, oklch(0.86 0.10 200 / 0.18), transparent 55%)",
    showFoil: true,
    eliteRing: false,
    label: "Pro",
  },
  elite: {
    frame:
      "conic-gradient(from 140deg, oklch(0.92 0.16 84) 0%, oklch(0.78 0.17 156) 25%, oklch(0.92 0.16 84) 50%, oklch(0.62 0.18 30) 75%, oklch(0.92 0.16 84) 100%)",
    innerTint:
      "radial-gradient(120% 80% at 50% 0%, oklch(0.92 0.16 84 / 0.22), transparent 60%)",
    showFoil: true,
    eliteRing: true,
    label: "Elite",
  },
};

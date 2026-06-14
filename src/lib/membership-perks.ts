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
 * In-memory cache hydrated by `useMembership()` on auth-ready. Lets the
 * existing sync call sites (player card visuals, etc.) keep working.
 */
const TIER_CACHE = new Map<string, MembershipTier>();

export function _setCachedTier(userId: string | null | undefined, tier: MembershipTier) {
  if (!userId) return;
  TIER_CACHE.set(userId, tier);
}

/**
 * Synchronous tier lookup. Returns the cached tier (hydrated by `useMembership`)
 * or "free" as a safe fallback. Fail-OPEN — never throws.
 */
export function getMembershipTier(userId?: string | null): MembershipTier {
  if (!userId) return "free";
  return TIER_CACHE.get(userId) ?? "free";
}

// ============================================================================
// PERK MATRIX — single source of truth. Gating MUST flow through `hasPerk()`
// or `<PerkGate/>`. XP, ads, sponsors, worship are universal & equal across
// every tier and intentionally absent from this list.
// ============================================================================

export type PerkKey =
  | "host.unlimited" | "host.featured" | "host.spotlight7d" | "host.proTools"
  | "host.topOfSessions" | "host.topOfHome"
  | "history.full" | "weather.advanced" | "missions.membersOnly"
  | "streak.freezes2" | "voices.all"
  | "store.earlyAccess48h" | "store.earlyAccess72h"
  | "store.discount5" | "store.discount10" | "store.freeShipping"
  | "badge.gold" | "badge.eliteRing"
  | "ai.advancedInsights"
  | "clubs.three" | "clubs.unlimited" | "clubs.featured"
  | "fees.discount10" | "fees.discount25" | "fees.prioritySlot"
  | "support.priority" | "themes.custom"
  | "boost.24hMonthly" | "boost.7dMonthly"
  | "barakahFund" | "vip";

const RANK: Record<MembershipTier, number> = { free: 0, plus: 1, pro: 2, elite: 3 };

const PERK_MIN_TIER: Record<PerkKey, MembershipTier> = {
  "host.unlimited": "plus", "host.featured": "plus", "host.spotlight7d": "plus",
  "host.proTools": "plus", "host.topOfSessions": "pro", "host.topOfHome": "elite",
  "history.full": "plus", "weather.advanced": "plus", "missions.membersOnly": "plus",
  "streak.freezes2": "plus", "voices.all": "plus",
  "store.earlyAccess48h": "plus", "store.earlyAccess72h": "elite",
  "store.discount5": "pro", "store.discount10": "elite", "store.freeShipping": "elite",
  "badge.gold": "plus", "badge.eliteRing": "elite",
  "ai.advancedInsights": "pro",
  "clubs.three": "pro", "clubs.unlimited": "elite", "clubs.featured": "pro",
  "fees.discount10": "pro", "fees.discount25": "elite", "fees.prioritySlot": "elite",
  "support.priority": "pro", "themes.custom": "pro",
  "boost.24hMonthly": "pro", "boost.7dMonthly": "elite",
  "barakahFund": "elite", "vip": "elite",
};

/** Free-tier explicit limits; everything else is unlimited. */
export const FREE_LIMITS = { hostActiveMax: 2, historyDays: 30, clubsMax: 1 } as const;

/** Pure check — no I/O. Use everywhere for gating. */
export function hasPerk(tier: MembershipTier, perk: PerkKey): boolean {
  return RANK[tier] >= RANK[PERK_MIN_TIER[perk]];
}

/** Lowest tier that unlocks a perk (for upgrade CTAs). */
export function requiredTierFor(perk: PerkKey): MembershipTier {
  return PERK_MIN_TIER[perk];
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

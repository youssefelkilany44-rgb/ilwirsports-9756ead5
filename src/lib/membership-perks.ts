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

import { TIER_THEME, TIER_INNER_TINT } from "./tier-theme";

export const TIER_ORDER: readonly MembershipTier[] = ["free", "plus", "pro", "elite"] as const;

export const TIER_LABEL: Record<MembershipTier, string> = {
  free: "Free",
  plus: "ILWIR+",
  pro: "Pro",
  elite: "Elite",
};

/**
 * Public MYR pricing. The membership conversion page imports this table rather
 * than maintaining a second copy, so an offer cannot drift from its entitlement
 * source of truth.
 */
export const MEMBERSHIP_PRICING: Record<MembershipTier, { monthly: number; yearly: number }> = {
  free: { monthly: 0, yearly: 0 },
  plus: { monthly: 12, yearly: 120 },
  pro: { monthly: 29, yearly: 290 },
  elite: { monthly: 59, yearly: 590 },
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
 * Synchronous tier lookup for legacy presentation callers. A cache miss is
 * unknown, not Free; callers must not turn an unresolved read into a tier
 * claim. New current-user surfaces should use `useMembership()` instead.
 */
export function getMembershipTier(userId?: string | null): MembershipTier | null {
  if (!userId) return null;
  return TIER_CACHE.get(userId) ?? null;
}

// ============================================================================
// PERK MATRIX — single source of truth. Gating MUST flow through `hasPerk()`
// or `<PerkGate/>`. XP, ads, sponsors, worship are universal & equal across
// every tier and intentionally absent from this list.
// ============================================================================

export type PerkKey =
  | "host.unlimited"
  | "host.featured"
  | "host.spotlight7d"
  | "host.proTools"
  | "host.topOfSessions"
  | "host.topOfHome"
  | "history.full"
  | "weather.advanced"
  | "missions.membersOnly"
  | "streak.freezes2"
  | "voices.all"
  | "store.earlyAccess48h"
  | "store.earlyAccess72h"
  | "store.discount5"
  | "store.discount10"
  | "store.freeShipping"
  | "badge.gold"
  | "badge.eliteRing"
  | "ai.advancedInsights"
  | "clubs.three"
  | "clubs.unlimited"
  | "clubs.featured"
  | "fees.discount10"
  | "fees.discount25"
  | "fees.prioritySlot"
  | "fees.leagueDiscount10"
  | "fees.leagueDiscount25"
  | "entry.prioritySlot"
  | "team.featuredBadge"
  | "leagues.advancedStandings"
  | "leagues.coachTools"
  | "support.priority"
  | "themes.custom"
  | "boost.24hMonthly"
  | "boost.7dMonthly"
  | "vip"
  | "fixtures.balanced"
  | "fixtures.ai_balance"
  | "fixtures.elite_team_names"
  | "arena.proMode"
  | "calls.aiConfirm"
  | "broadcast.instantCity";

const RANK: Record<MembershipTier, number> = { free: 0, plus: 1, pro: 2, elite: 3 };

const PERK_MIN_TIER: Record<PerkKey, MembershipTier> = {
  "host.unlimited": "plus",
  "host.featured": "plus",
  "host.spotlight7d": "plus",
  "host.proTools": "plus",
  "host.topOfSessions": "pro",
  "host.topOfHome": "elite",
  "history.full": "plus",
  "weather.advanced": "plus",
  "missions.membersOnly": "plus",
  "streak.freezes2": "plus",
  "voices.all": "plus",
  "store.earlyAccess48h": "plus",
  "store.earlyAccess72h": "elite",
  "store.discount5": "pro",
  "store.discount10": "elite",
  "store.freeShipping": "elite",
  "badge.gold": "plus",
  "badge.eliteRing": "elite",
  "ai.advancedInsights": "pro",
  "clubs.three": "pro",
  "clubs.unlimited": "elite",
  "clubs.featured": "pro",
  "fees.discount10": "pro",
  "fees.discount25": "elite",
  "fees.prioritySlot": "elite",
  "fees.leagueDiscount10": "pro",
  "fees.leagueDiscount25": "elite",
  "entry.prioritySlot": "elite",
  "team.featuredBadge": "elite",
  "leagues.advancedStandings": "pro",
  "leagues.coachTools": "pro",
  "support.priority": "pro",
  "themes.custom": "pro",
  "boost.24hMonthly": "pro",
  "boost.7dMonthly": "elite",
  vip: "elite",
  "fixtures.balanced": "plus",
  "fixtures.ai_balance": "pro",
  "fixtures.elite_team_names": "elite",
  "arena.proMode": "pro",
  "calls.aiConfirm": "pro",
  // Publishing a session instantly broadcasts it to verified players in the
  // host's city & sport (ILWIR+ superpower). Built end-to-end via
  // broadcastNewSession in create-session — NOT in UNBUILT_PERKS.
  "broadcast.instantCity": "plus",
};

/** Free-tier explicit limits; everything else is unlimited. */
export const FREE_LIMITS = { hostActiveMax: 2, historyDays: 30, clubsMax: 1 } as const;

/** Pure check — no I/O. Use everywhere for gating. */
export function hasPerk(tier: MembershipTier, perk: PerkKey): boolean {
  return RANK[tier] >= RANK[PERK_MIN_TIER[perk]];
}

/**
 * Perks that are ADVERTISED but not yet BUILT end-to-end. Marketing surfaces
 * must label these as "Coming soon" so free/paying users are not misled into
 * upgrading for a feature that has no real entry point yet.
 *
 * Keep this list in sync with the audit — remove a key here the moment the
 * feature ships with a real server-side hasPerk gate at its true entry point.
 */
export const UNBUILT_PERKS: ReadonlySet<PerkKey> = new Set<PerkKey>([
  // Coach dashboards — no data pipeline or UI surface yet.
  "leagues.coachTools",
  // Host discovery ranking — no ranking implementation on Discover/Home/Sessions.
  "host.featured",
  "host.spotlight7d",
  "host.proTools",
  "host.topOfSessions",
  "host.topOfHome",
  // Communities featured ranking — no ordering signal in Discover clubs.
  "clubs.featured",
  // NOTE: boost.24hMonthly (Pro) and boost.7dMonthly (Elite) are now BUILT —
  // grant_monthly_membership_boosts() + its monthly pg_cron (migration
  // 20260823140100, applied to prod) grant a source='membership' xp_boost that
  // the existing xp_events_apply_boost trigger auto-applies. Removed from this
  // list so the "Coming soon" badge disappears, backed by live code.
  // No missions system, coach-voice picker, custom theming, priority support
  // routing, or concierge/VIP surface.
  //
  // `barakahFund` was REMOVED from PerkKey entirely on 2026-09-06 rather than
  // left here. Listing a charitable pledge as "Coming soon" is still making the
  // pledge, and the app had no mechanism to honour, track or report on it.
  // Elite keeps the benefits the store can actually deliver today, each with a
  // real gate: store.earlyAccess72h, store.discount10, store.freeShipping and
  // boost.7dMonthly.
  "missions.membersOnly",
  "voices.all",
  "themes.custom",
  "support.priority",
  "vip",
]);

export function isPerkUnbuilt(perk: PerkKey): boolean {
  return UNBUILT_PERKS.has(perk);
}

/** Lowest tier that unlocks a perk (for upgrade CTAs). */
export function requiredTierFor(perk: PerkKey): MembershipTier {
  return PERK_MIN_TIER[perk];
}

/**
 * TIER_VISUALS — thin compatibility layer over TIER_THEME (single source of truth).
 * Do NOT define colors here. All values come from `./tier-theme`.
 */

export const TIER_VISUALS: Record<
  MembershipTier,
  {
    frame: string;
    innerTint: string;
    showFoil: boolean;
    eliteRing: boolean;
    label: string;
  }
> = {
  free: {
    frame: TIER_THEME.free.ringGradient,
    innerTint: TIER_INNER_TINT.free,
    showFoil: false,
    eliteRing: false,
    label: TIER_THEME.free.label,
  },
  plus: {
    frame: TIER_THEME.plus.ringGradient,
    innerTint: TIER_INNER_TINT.plus,
    showFoil: true,
    eliteRing: false,
    label: TIER_THEME.plus.label,
  },
  pro: {
    frame: TIER_THEME.pro.ringGradient,
    innerTint: TIER_INNER_TINT.pro,
    showFoil: true,
    eliteRing: false,
    label: TIER_THEME.pro.label,
  },
  elite: {
    frame: TIER_THEME.elite.ringGradient,
    innerTint: TIER_INNER_TINT.elite,
    showFoil: true,
    eliteRing: true,
    label: TIER_THEME.elite.label,
  },
};

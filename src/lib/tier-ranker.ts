// Tier-Ranker Cluster — pure priority-boost helper (specs/tier-ranker).
//
// One source of truth for the five "get seen more" perks (host.featured,
// host.spotlight7d, host.topOfSessions, host.topOfHome, clubs.featured). Pure and
// side-effect-free: it computes a bounded boost, gated by the owner's membership
// perk via `hasPerk`, so callers can inject it into an existing ORDER BY without
// trusting a raw tier string. Free/lapsed owners get 0 → ordering is unchanged
// when nobody is boosted (safe rollout). NOT yet wired into any query.
import { hasPerk, type MembershipTier, type PerkKey } from "@/lib/membership-perks";

/**
 * Bounded boost magnitudes, elite > pro > plus. Small integers so a boosted item
 * leads an unboosted one without swamping the genuine tie-break signal
 * (start_at / member_count / recency). Free = 0 (fail-closed).
 */
const TIER_BOOST: Record<MembershipTier, number> = { free: 0, plus: 1, pro: 2, elite: 3 };

/** host.spotlight7d is time-boxed so a paid host cannot dominate indefinitely. */
export const SPOTLIGHT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export interface BoostInput {
  perk: PerkKey;
  ownerTier: MembershipTier;
  /** Required for host.spotlight7d — the item's publish time. */
  publishedAt?: string | number | Date | null;
  /** Injectable clock (defaults to Date.now()) for deterministic tests. */
  now?: number;
}

/**
 * Pure tier-priority boost for a discovery/list item, gated by the owner's perk.
 * Returns 0 when the owner lacks the perk (fail-closed, FR1/FR2). For
 * host.spotlight7d the boost only applies within 7 days of publish (FR3).
 */
export function tierPriorityBoost(input: BoostInput): number {
  const { perk, ownerTier, publishedAt, now = Date.now() } = input;
  if (!hasPerk(ownerTier, perk)) return 0;
  if (perk === "host.spotlight7d") {
    if (publishedAt == null) return 0;
    const t = new Date(publishedAt).getTime();
    if (!Number.isFinite(t)) return 0;
    const age = now - t;
    if (age < 0 || age > SPOTLIGHT_WINDOW_MS) return 0;
  }
  return TIER_BOOST[ownerTier];
}

/**
 * Stable-order items by [boost desc, tieBreak]. `cap` bounds how many boosted
 * items may LEAD the list — beyond the cap, overflow boosted items merge back
 * into pure tie-break order with the unboosted rest, so paid owners cannot
 * monopolize a rail (FR3 fairness). `tieBreak` is the caller's existing
 * comparator (lower sorts first; negate for DESC signals like member_count).
 */
export function applyBoostedOrder<T>(
  items: readonly T[],
  boostOf: (item: T) => number,
  tieBreak: (a: T, b: T) => number,
  cap = Infinity,
): T[] {
  const withIdx = items.map((item, idx) => ({ item, idx }));
  const stableTie = (a: { item: T; idx: number }, b: { item: T; idx: number }) =>
    tieBreak(a.item, b.item) || a.idx - b.idx;

  const boosted = withIdx
    .filter((x) => boostOf(x.item) > 0)
    .sort((a, b) => boostOf(b.item) - boostOf(a.item) || stableTie(a, b));
  const rest = withIdx.filter((x) => boostOf(x.item) <= 0);

  const lead = boosted.slice(0, cap);
  const overflow = boosted.slice(cap);
  const tail = [...overflow, ...rest].sort(stableTie);

  return [...lead, ...tail].map((x) => x.item);
}

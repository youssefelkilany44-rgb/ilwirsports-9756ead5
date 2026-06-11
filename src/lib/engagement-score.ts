/**
 * Pure engagement-score helpers — kept framework-free so they can be unit tested
 * without booting Supabase / TanStack server fns.
 *
 * Rules (must stay in sync with src/lib/admin-user-engagement.functions.ts):
 *   +10 per attended session
 *    +5 per tournament team captained
 *    +3 per club joined
 *    +2 per review
 *    +1 per active day in last 7d (capped at 7)
 *   -10 per no-show
 *    -5 per late cancellation
 *  Score is then clamped to [0, 100].
 */

export type Tier = "VIP" | "Active" | "Churning" | "New" | "Dormant";

export type ScoreInputs = {
  attended?: number;
  tournamentsCaptained?: number;
  clubsJoined?: number;
  reviews?: number;
  /** ISO dates of activity in last 7d; deduped + capped at 7. */
  activeDays?: string[];
  noShows?: number;
  lateCancellations?: number;
};

export function computeRawScore(i: ScoreInputs): number {
  const days = new Set((i.activeDays ?? []).map((d) => d.slice(0, 10)));
  const dayPoints = Math.min(7, days.size);
  return (
    (i.attended ?? 0) * 10 +
    (i.tournamentsCaptained ?? 0) * 5 +
    (i.clubsJoined ?? 0) * 3 +
    (i.reviews ?? 0) * 2 +
    dayPoints +
    (i.noShows ?? 0) * -10 +
    (i.lateCancellations ?? 0) * -5
  );
}

export function clampScore(raw: number): number {
  return Math.max(0, Math.min(100, raw));
}

export function computeScore(i: ScoreInputs): number {
  return clampScore(computeRawScore(i));
}

export type TierInputs = {
  score: number;
  noShows: number;
  lateCancellations: number;
  createdAt: string | number | Date;
  lastActive: string | number | Date | null | undefined;
  now?: number;
};

export function classifyTier(t: TierInputs): Tier {
  const now = t.now ?? Date.now();
  const isNew = now - new Date(t.createdAt).getTime() < 14 * 86_400_000;
  const dormant =
    !t.lastActive || now - new Date(t.lastActive).getTime() > 30 * 86_400_000;
  if (t.score >= 80) return "VIP";
  if (dormant) return "Dormant";
  if (isNew) return "New";
  if (t.noShows + t.lateCancellations >= 2 || t.score < 20) return "Churning";
  return "Active";
}

export function countTiers<T extends { tier: Tier }>(users: T[]): Record<Tier, number> {
  const tiers: Record<Tier, number> = {
    VIP: 0,
    Active: 0,
    Churning: 0,
    New: 0,
    Dormant: 0,
  };
  for (const u of users) tiers[u.tier]++;
  return tiers;
}

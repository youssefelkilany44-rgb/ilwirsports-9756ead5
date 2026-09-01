/**
 * Single source of truth for XP reason taxonomy.
 *
 * Constitution Principle II: One rule, one place.
 * Contract C1 (004-ilwir-experience-expansion).
 */

/** Reasons that are NOT engagement XP and must be excluded from every XP aggregation. */
export const NON_XP_REASONS = ["flex_honours"] as const;

export type NonXpReason = (typeof NON_XP_REASONS)[number];

/**
 * For in-memory sums or item filtering where the query has already executed.
 * Returns true if the reason represents standard engagement XP.
 */
export function isXpReason(reason: string | null | undefined): boolean {
  if (!reason) return true;
  return !(NON_XP_REASONS as readonly string[]).includes(reason);
}

/**
 * Chainable PostgREST filter. Applies non-XP exclusions to ANY xp_events query.
 * Accepts a Supabase/PostgREST query builder that implements .not().
 */
export function excludeNonXpReasons<T>(
  query: T,
): T {
  if (query && typeof (query as any).not === "function") {
    return (query as any).not("reason", "in", `(${NON_XP_REASONS.join(",")})`);
  }
  return query;
}

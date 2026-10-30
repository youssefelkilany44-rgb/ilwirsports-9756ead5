/**
 * T023 / T024 (FR-008, FR-009) — the one scope predicate every "real player"
 * metric uses.
 *
 * Two independent exclusions, in this order:
 *   1. An orphan profile row has no `auth.users` identity. It cannot sign in,
 *      cannot hold an `account_classifications` row (FK), and must never be
 *      counted as a real player, relabelled Test, or relabelled Internal.
 *   2. Unless the caller explicitly widens the scope, only `account_kind =
 *      'real'` counts. `internal`, `test` and `needs_classification` are
 *      excluded from real-player metrics by default.
 *
 * Kept pure so the rules are testable without a database, and so no surface can
 * quietly re-implement them.
 */

export type AccountKind = "real" | "internal" | "test" | "needs_classification";

export interface ScopedProfile {
  id: string;
}

/**
 * True only for a non-orphan profile explicitly classified `real`.
 * This is the predicate for surfaces that never widen their scope
 * (Live Pulse, Atlas showcase, public aggregates).
 */
export function inRealPlayerScope(
  userId: string | null | undefined,
  kindByUser: ReadonlyMap<string, string>,
  orphanIds: ReadonlySet<string>,
): boolean {
  if (!userId) return false;
  if (orphanIds.has(userId)) return false;
  return kindByUser.get(userId) === "real";
}

/**
 * The profile rows a metric may count.
 *
 * `includeInternalTest` widens the classification filter for staff diagnostics,
 * but it never re-admits an orphan: an orphan is a data-integrity condition, not
 * an account kind, so "include internal/test" is not a label that can cover it.
 */
export function selectMetricProfiles<T extends ScopedProfile>(
  rows: readonly T[],
  kindByUser: ReadonlyMap<string, string>,
  orphanIds: ReadonlySet<string>,
  includeInternalTest: boolean,
): T[] {
  return rows.filter((p) => {
    if (orphanIds.has(p.id)) return false;
    if (includeInternalTest) return true;
    return kindByUser.get(p.id) === "real";
  });
}

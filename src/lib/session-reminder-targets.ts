/**
 * Reminder targeting for the session cron (022 T296 = 007 T039).
 *
 * The T-24h RSVP ask only reaches players already holding a seat, so a
 * waitlisted player promoted after that window never answered it. The T-60
 * window targets confirmed-but-not-reconfirmed players, so it skips them too —
 * their first contact would be the T-45 "last call".
 *
 * `promoted_at` (migration 20261028130000) marks that cohort. This module owns
 * the rule so it is unit-testable without rendering the cron route.
 */

export type PromotedCandidate = {
  userId: string;
  rsvpStatus: string | null | undefined;
  promotedAt: string | null | undefined;
};

/**
 * Promoted players still on the default RSVP answer.
 *
 * A player who already answered "in" or "late" belongs to the ordinary
 * confirmed-reconfirm bucket and must not be asked twice. A player who answered
 * "out" released the seat again and is no longer a recipient.
 */
export function promotedPendingIds(rows: readonly PromotedCandidate[]): string[] {
  const ids: string[] = [];
  for (const row of rows) {
    if (!row.promotedAt) continue;
    if ((row.rsvpStatus ?? "pending") !== "pending") continue;
    ids.push(row.userId);
  }
  return ids;
}

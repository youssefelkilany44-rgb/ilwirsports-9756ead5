/**
 * C4 / C3-E-g — each player's problems in one season, built from rows the database already holds.
 *
 * The inputs are real rows: a failed payment on a player's own season entry, and a flex match the
 * player is in that is disputed. Nothing is inferred or counted as zero by default. Failed joins and
 * conduct-gate refusals are not written to any table this view reads, so they are reported as
 * not recorded, never as "none".
 */

export type PlayerIssueKind = "payment_failed" | "dispute";

export type PaymentFailureRow = {
  userId: string;
  orderId: string;
  provider: string;
  amountCents: number;
  currency: string;
  failedAt: string | null;
};

export type DisputeRow = {
  userId: string;
  matchId: string;
  scheduledAt: string | null;
};

export type PlayerIssue = {
  userId: string;
  kind: PlayerIssueKind;
  reference: string;
  at: string | null;
  amountCents?: number;
  currency?: string;
  provider?: string;
};

/** Categories that the app does not persist today, so the view must say so instead of showing zero. */
export const NOT_RECORDED_CATEGORIES = ["failed_joins", "conduct_refusals"] as const;

export function buildPlayerIssues(
  payments: readonly PaymentFailureRow[],
  disputes: readonly DisputeRow[],
): { issues: PlayerIssue[]; notRecorded: readonly string[] } {
  const issues: PlayerIssue[] = [
    ...payments.map((row) => ({
      userId: row.userId,
      kind: "payment_failed" as const,
      reference: row.orderId,
      at: row.failedAt,
      amountCents: row.amountCents,
      currency: row.currency,
      provider: row.provider,
    })),
    ...disputes.map((row) => ({
      userId: row.userId,
      kind: "dispute" as const,
      reference: row.matchId,
      at: row.scheduledAt,
    })),
  ];
  // Stable order: by player, then newest first, so one player's problems read together.
  issues.sort((a, b) => a.userId.localeCompare(b.userId) || (b.at ?? "").localeCompare(a.at ?? ""));
  return { issues, notRecorded: NOT_RECORDED_CATEGORIES };
}

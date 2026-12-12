/** Host payments are not the roster. Receipts remain as audit history after
 * a player leaves, but must never populate an active payment decision queue.
 */
export const ACTIVE_PARTICIPANT_STATES = ["joined", "attended"] as const;

export function isActivePaymentParticipant(row: {
  participant_status?: string | null;
  moderation_status?: string | null;
}): boolean {
  return (row.participant_status === "joined" || row.participant_status === "attended") &&
    row.moderation_status !== "removed" && row.moderation_status !== "blocked";
}

export function partitionSessionPaymentRows<T extends {
  user_id?: string | null;
  participant_status?: string | null;
  moderation_status?: string | null;
}>(payments: readonly T[]): { active: T[]; history: T[] } {
  const active: T[] = [];
  const history: T[] = [];
  for (const payment of payments) {
    (isActivePaymentParticipant(payment) ? active : history).push(payment);
  }
  return { active, history };
}

export function playersWithoutPayment<
  T extends { user_id: string },
  P extends { user_id?: string | null },
>(
  joined: readonly T[],
  payments: readonly P[],
  hostId: string | null,
): T[] {
  const paidUsers = new Set(payments.map((p) => p.user_id).filter(Boolean));
  return joined.filter((p) => p.user_id !== hostId && !paidUsers.has(p.user_id));
}

export type JoinedPaymentPlayer = {
  user_id: string;
  profiles: { display_name?: string | null; username?: string | null } | null;
  /** PATCH-22: pay-as-you-play snapshot, when the player bought a package. */
  halves_selected?: number | null;
  amount_cents_snapshot?: number | null;
  halves_count?: number | null;
};

/**
 * listJoinedParticipants returns user_id at runtime, but its generic
 * sortByProfileCompleteness type drops this field. Validate the response
 * boundary rather than trusting a cast in the host's financial console.
 */
export function normalizeJoinedPaymentPlayers(rows: readonly unknown[]): JoinedPaymentPlayer[] {
  const players: JoinedPaymentPlayer[] = [];
  for (const value of rows) {
    if (!value || typeof value !== "object") continue;
    const row = value as Record<string, unknown>;
    if (typeof row.user_id !== "string" || !row.user_id) continue;
    const profile = row.profiles && typeof row.profiles === "object"
      ? row.profiles as Record<string, unknown>
      : null;
    players.push({
      user_id: row.user_id,
      profiles: profile ? {
        display_name: typeof profile.display_name === "string" ? profile.display_name : null,
        username: typeof profile.username === "string" ? profile.username : null,
      } : null,
      halves_selected: typeof row.halves_selected === "number" ? row.halves_selected : null,
      amount_cents_snapshot:
        typeof row.amount_cents_snapshot === "number" ? row.amount_cents_snapshot : null,
      halves_count: typeof row.halves_count === "number" ? row.halves_count : null,
    });
  }
  return players;
}

/**
 * PATCH-22: the one label rule for a pay-as-you-play package.
 * `RM` is deliberate - it is what the player was shown when they chose, and what
 * the host roster already renders, so the console and the roster read the same.
 */
export function packageLabel(halves: number, halvesCount: number, cents: number): string {
  const tag = halves >= halvesCount ? "FULL" : `${halves}H`;
  return `${tag} · RM ${(cents / 100).toFixed(2)}`;
}

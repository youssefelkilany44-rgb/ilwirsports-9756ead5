/**
 * Spec 007 FR-010 / contract C1 — the host is not a roster participant.
 *
 * The host is shown once, in the host slot. If the host also holds a
 * participant row (they joined their own session, or `include_host` was on at
 * creation), that row must not be counted a second time as a player.
 *
 * Pure and dependency-free so the rule can be proven without rendering the
 * host route. `getHostOpsDashboard` in `host-ops.functions.ts` is the only
 * caller; it feeds the roster the host page renders.
 */
export type RosterParticipant = {
  user_id?: string | null;
  status?: string | null;
};

export type SplitRoster<T> = {
  /** The host's participant row, when one exists. Never more than one row. */
  host: T | null;
  /** Everyone who is not the host, in the order they arrived. */
  players: T[];
};

/**
 * Split a participant list into the host row and the player roster.
 *
 * - A host with no participant row yields `host: null`.
 * - A host with one row yields that row as `host`.
 * - A host with duplicate rows (a defect that has been seen in the wild)
 *   still yields exactly one `host` and zero rows in `players`.
 * - A null/empty `hostId` cannot be matched, so every row stays a player.
 */
export function splitHostFromRoster<T extends RosterParticipant>(
  participants: readonly T[] | null | undefined,
  hostId: string | null | undefined,
): SplitRoster<T> {
  const rows = participants ?? [];
  if (!hostId) return { host: null, players: [...rows] };

  let host: T | null = null;
  const players: T[] = [];
  for (const row of rows) {
    if (row?.user_id === hostId) {
      if (!host) host = row;
      continue;
    }
    players.push(row);
  }
  return { host, players };
}

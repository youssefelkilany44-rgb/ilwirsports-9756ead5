/**
 * Spec 024 US4 (T031, T032; FR-014, FR-015, FR-038, SC-002): season leaders and the MVP board.
 *
 * Pure: no I/O. The caller loads the rows; this module decides what counts.
 *
 * Counting rules (shared by every board):
 * - An event counts only when its sheet is confirmed and its fixture was played. A NULL sheet is
 *   a pre-sheet legacy row; the standings gate (20261003108500) counts it as confirmed, so the
 *   leaders do the same and the two never disagree about a result.
 * - A void fixture counts for nobody.
 * - The goals board counts `goal` only. Own goals are not credited to a scorer.
 *
 * Ranking is competition ranking: equal counts share a rank and the next rank skips
 * (3, 2, 2, 1 -> 1, 2, 2, 4). The top five board keeps every player whose rank is 5 or better,
 * so a tie on the fifth rank is shown in full rather than cut arbitrarily.
 */

export const LEADER_BOARDS = ["goal", "assist", "yellow", "red"] as const;
export type LeaderKind = (typeof LEADER_BOARDS)[number];

export const LEADER_TOP_N = 5;

export interface LeaderEvent {
  kind: string;
  user_id: string;
  display_name: string | null;
  fixture_id: string;
  sheet_status: string | null;
  fixture_status: string | null;
}

export interface LeaderRow {
  user_id: string;
  name: string | null;
  count: number;
  rank: number;
}

/** True when the event may feed a board: confirmed sheet (or legacy NULL) on a played fixture. */
export function isCountedEvent(event: LeaderEvent): boolean {
  const sheet = event.sheet_status ?? "confirmed";
  return sheet === "confirmed" && event.fixture_status === "played";
}

/** Every player on one board, highest count first, with competition ranks. */
export function rankBoard(events: readonly LeaderEvent[], kind: LeaderKind): LeaderRow[] {
  const totals = new Map<string, { name: string | null; count: number }>();
  for (const event of events) {
    if (event.kind !== kind || !isCountedEvent(event)) continue;
    const current = totals.get(event.user_id);
    if (current) {
      current.count += 1;
      if (!current.name && event.display_name) current.name = event.display_name;
    } else {
      totals.set(event.user_id, { name: event.display_name ?? null, count: 1 });
    }
  }

  const sorted = [...totals.entries()]
    .map(([user_id, v]) => ({ user_id, name: v.name, count: v.count }))
    .sort(
      (a, b) =>
        b.count - a.count ||
        (a.name ?? "").localeCompare(b.name ?? "") ||
        a.user_id.localeCompare(b.user_id),
    );

  let rank = 0;
  let previousCount: number | null = null;
  return sorted.map((row, index) => {
    if (row.count !== previousCount) {
      rank = index + 1;
      previousCount = row.count;
    }
    return { ...row, rank };
  });
}

/** The top five board: every player whose rank is at most five (ties on the fifth rank included). */
export function takeTopFive(rows: readonly LeaderRow[]): LeaderRow[] {
  return rows.filter((row) => row.rank <= LEADER_TOP_N);
}

export function topFive(events: readonly LeaderEvent[], kind: LeaderKind): LeaderRow[] {
  return takeTopFive(rankBoard(events, kind));
}

// ---------------------------------------------------------------------------
// Season MVP board (T032, FR-038). Read-only: it counts decided per-match results, never votes.
// ---------------------------------------------------------------------------

export interface MvpVote {
  candidate_user_id: string;
  created_at: string;
}

/**
 * The decided player of the match from its votes. Most votes wins. An equal count goes to the
 * candidate whose first vote came earliest, the same rule as tournament_mvp_resolve, so the two
 * competitions never disagree on how a match is decided. No votes means no winner.
 */
export function decideMatchMvp(votes: readonly MvpVote[]): { winner_user_id: string | null } {
  if (votes.length === 0) return { winner_user_id: null };

  const tally = new Map<string, { count: number; firstAt: number }>();
  for (const v of votes) {
    const at = Date.parse(v.created_at);
    const stamp = Number.isNaN(at) ? Number.MAX_SAFE_INTEGER : at;
    const current = tally.get(v.candidate_user_id);
    if (current) {
      current.count += 1;
      current.firstAt = Math.min(current.firstAt, stamp);
    } else {
      tally.set(v.candidate_user_id, { count: 1, firstAt: stamp });
    }
  }

  let winner: string | null = null;
  let best: { count: number; firstAt: number } | null = null;
  for (const [candidate, t] of tally) {
    if (
      best === null ||
      t.count > best.count ||
      (t.count === best.count && t.firstAt < best.firstAt)
    ) {
      winner = candidate;
      best = t;
    }
  }
  return { winner_user_id: winner };
}

/** One decided per-match MVP result, as the season board reads it. */
export interface MatchMvpResult {
  fixture_id: string;
  sheet_status: string | null;
  fixture_status: string | null;
  winner_user_id: string | null;
  winner_name: string | null;
}

/**
 * Season board: how many decided matches each player won. One award per fixture, however many
 * rows name it. Undecided matches, pending or disputed sheets and void fixtures count for nobody.
 * Returns every ranked player; the caller applies takeTopFive for the top five.
 */
export function mvpAwardsBoard(results: readonly MatchMvpResult[]): LeaderRow[] {
  const seen = new Set<string>();
  const wins = new Map<string, { name: string | null; count: number }>();
  for (const r of results) {
    if (!r.winner_user_id) continue;
    if (seen.has(r.fixture_id)) continue;
    const sheet = r.sheet_status ?? "confirmed";
    if (sheet !== "confirmed" || r.fixture_status !== "played") continue;
    seen.add(r.fixture_id);

    const current = wins.get(r.winner_user_id);
    if (current) {
      current.count += 1;
      if (!current.name && r.winner_name) current.name = r.winner_name;
    } else {
      wins.set(r.winner_user_id, { name: r.winner_name ?? null, count: 1 });
    }
  }

  const sorted = [...wins.entries()]
    .map(([user_id, v]) => ({ user_id, name: v.name, count: v.count }))
    .sort(
      (a, b) =>
        b.count - a.count ||
        (a.name ?? "").localeCompare(b.name ?? "") ||
        a.user_id.localeCompare(b.user_id),
    );

  let rank = 0;
  let previousCount: number | null = null;
  return sorted.map((row, index) => {
    if (row.count !== previousCount) {
      rank = index + 1;
      previousCount = row.count;
    }
    return { ...row, rank };
  });
}

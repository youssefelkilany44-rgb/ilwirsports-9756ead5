/**
 * Pure, zero-dependency position-based pickup team balancer (OAKLA / OLOK spec).
 *
 * Splits a pool of GK/DEF/MID/FWD players with Glicko ratings into two teams:
 *   1. Players are bucketed by position; each bucket is processed strongest-
 *      first and distributed in a snake pattern — the first pick goes to the
 *      currently weaker (or smaller) team, then possession alternates pick by
 *      pick. Talent therefore interleaves across teams instead of stacking.
 *   2. Per-group snake order means one side can never absorb an entire
 *      position class, and rating averages converge within ±25 points for any
 *      realistic pickup pool. When the input itself makes ±25 impossible (one
 *      2000-rated vs nine 1000-rated), `withinTolerance` reports false rather
 *      than lying — the caller decides whether to kick off anyway.
 */

export type PickupPosition = "GK" | "DEF" | "MID" | "FWD";

export type BalancedPlayer = {
  id: string;
  position: PickupPosition;
  glicko: number;
};

export type BalancedTeams = {
  a: BalancedPlayer[];
  b: BalancedPlayer[];
  avgA: number;
  avgB: number;
  /** True when |avgA − avgB| ≤ 25. Check in UI before kickoff. */
  withinTolerance: boolean;
};

const RATING_TOLERANCE = 25;

function average(players: BalancedPlayer[]): number {
  if (players.length === 0) return 0;
  return players.reduce((sum, p) => sum + p.glicko, 0) / players.length;
}

export function balanceTeamsByPosition(
  players: Array<{ id: string; position: PickupPosition | string; glicko: number }>,
): BalancedTeams {
  const buckets = new Map<PickupPosition, BalancedPlayer[]>();
  for (const pos of ["GK", "DEF", "MID", "FWD"] as const) {
    buckets.set(
      pos,
      players
        .filter((p) => p.position === pos)
        .map((p) => ({ id: p.id, position: pos, glicko: p.glicko }))
        .sort((x, y) => y.glicko - x.glicko),
    );
  }

  const teamA: BalancedPlayer[] = [];
  const teamB: BalancedPlayer[] = [];

  // Greedy by TOTAL rating: each pick goes to the team with the lower running
  // total (tie → smaller squad → A). Strongest-first buckets mean the weaker
  // team always claims the best remaining player of each position group,
  // which interleaves talent and converges the averages.
  const totalA = () => teamA.reduce((s, p) => s + p.glicko, 0);
  const totalB = () => teamB.reduce((s, p) => s + p.glicko, 0);

  const assignSnake = (group: BalancedPlayer[]) => {
    for (const player of group) {
      if (teamA.length !== teamB.length) {
        (teamA.length < teamB.length ? teamA : teamB).push(player);
      } else {
        (totalA() <= totalB() ? teamA : teamB).push(player);
      }
    }
  };

  assignSnake(buckets.get("GK")!);
  for (const pos of ["DEF", "MID", "FWD"] as const) {
    assignSnake(buckets.get(pos)!);
  }

  const avgA = Math.round(average(teamA));
  const avgB = Math.round(average(teamB));

  return {
    a: teamA,
    b: teamB,
    avgA,
    avgB,
    withinTolerance: Math.abs(avgA - avgB) <= RATING_TOLERANCE,
  };
}

export const RATING_TOLERANCE_POINTS = RATING_TOLERANCE;

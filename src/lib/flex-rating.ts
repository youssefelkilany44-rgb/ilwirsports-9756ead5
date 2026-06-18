/**
 * Glicko-1 reference implementation (pure TS).
 * Used ONLY for client-side preview math
 * ("if you win this you'd go to ~1620").
 *
 * The DB function `public.flex_glicko_update()` remains the source of truth
 * for persisted ratings — never write computed values from this module to
 * the database.
 *
 * Reference: Mark E. Glickman (1995), "The Glicko system".
 *   http://www.glicko.net/glicko/glicko.pdf
 */

const Q = Math.log(10) / 400; // ≈ 0.0057565
const PI_SQ = Math.PI * Math.PI;

export type RatingState = { rating: number; rd: number };
export type Outcome = "win" | "loss" | "draw";

function g(rd: number): number {
  return 1 / Math.sqrt(1 + (3 * Q * Q * rd * rd) / PI_SQ);
}

function expectedScore(rating: number, oppRating: number, oppRd: number): number {
  return 1 / (1 + Math.pow(10, (-g(oppRd) * (rating - oppRating)) / 400));
}

function outcomeScore(o: Outcome): number {
  return o === "win" ? 1 : o === "draw" ? 0.5 : 0;
}

/**
 * Run a single rating period containing one or more matches for a given
 * player against (rating, rd, outcome) opponents.
 */
export function updateRating(
  player: RatingState,
  matches: Array<{ opponent: RatingState; outcome: Outcome }>,
): RatingState {
  if (matches.length === 0) {
    // No games: RD grows toward the prior (capped at 350). Simplified.
    return { rating: player.rating, rd: Math.min(350, player.rd) };
  }
  let dInvSum = 0;
  let perfSum = 0;
  for (const m of matches) {
    const e = expectedScore(player.rating, m.opponent.rating, m.opponent.rd);
    const gOpp = g(m.opponent.rd);
    dInvSum += gOpp * gOpp * e * (1 - e);
    perfSum += gOpp * (outcomeScore(m.outcome) - e);
  }
  const dSquared = 1 / (Q * Q * dInvSum);
  const denom = 1 / (player.rd * player.rd) + 1 / dSquared;
  const newRating = player.rating + (Q / denom) * perfSum;
  const newRd = Math.max(30, Math.sqrt(1 / denom));
  return { rating: round2(newRating), rd: round2(newRd) };
}

/**
 * Convenience: update BOTH players for a single head-to-head match.
 * Returns updated ratings for player a and b given the winner side.
 */
export function updateHeadToHead(
  a: RatingState,
  b: RatingState,
  winnerSide: "a" | "b",
): { a: RatingState; b: RatingState } {
  const aOut: Outcome = winnerSide === "a" ? "win" : "loss";
  const bOut: Outcome = winnerSide === "b" ? "win" : "loss";
  return {
    a: updateRating(a, [{ opponent: b, outcome: aOut }]),
    b: updateRating(b, [{ opponent: a, outcome: bOut }]),
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Single source of truth for Flex League Honours scoring calculation.
 *
 * Contract C2 (004-ilwir-experience-expansion).
 * Rules:
 * - Match Win: 5 honours + 1 per game won
 * - Super Tie-Break Loss (stb_loss): 3 honours + 1 per game won
 * - Normal Loss: 0 honours + 1 per game won
 * - Never applies a tier term/multiplier.
 * - Corrections create reversal rows, never updates/deletions.
 */

export type HonoursReason =
  | "flex_match_win"
  | "flex_match_stb_loss"
  | "flex_game_bonus"
  | "correction_reversal";

export interface HonoursDelta {
  delta: number;
  reason: HonoursReason;
}

export function honoursForResult(input: {
  outcome: "win" | "stb_loss" | "loss";
  gamesWon: number;
}): HonoursDelta[] {
  const deltas: HonoursDelta[] = [];
  const gamesWon = Math.max(0, input.gamesWon || 0);

  if (input.outcome === "win") {
    deltas.push({ delta: 5, reason: "flex_match_win" });
  } else if (input.outcome === "stb_loss") {
    deltas.push({ delta: 3, reason: "flex_match_stb_loss" });
  }

  if (gamesWon > 0) {
    deltas.push({ delta: gamesWon, reason: "flex_game_bonus" });
  }

  return deltas;
}

export function totalHonoursDelta(deltas: HonoursDelta[]): number {
  return deltas.reduce((acc, d) => acc + d.delta, 0);
}

/**
 * Squad composition for match-day pickup sessions (football / futsal).
 *
 * Answers the one question a pickup game always gets wrong: "who has actually
 * signed up, and is this going to be a real match?" A pool of ten forwards and
 * no keeper is the classic failure, so the verdict names that case explicitly
 * rather than printing a generic "unbalanced".
 *
 * Pure and side-effect free. This is the DISPLAY side — the two-team split lives
 * in `position-balance.ts`, which consumes the same position keys.
 */

import type { PickupPosition } from "@/lib/position-balance";

export type SquadCounts = Record<PickupPosition, number>;

export type SquadVerdict =
  | "empty"
  | "no_keeper"
  | "thin" // too few players to judge
  | "stacked" // one outfield line dominates
  | "balanced";

export type SquadSummary = {
  counts: SquadCounts;
  total: number;
  verdict: SquadVerdict;
  /** The over-represented line, when the verdict is "stacked". */
  stackedLine: PickupPosition | null;
  /** Short human verdict, e.g. "Balanced" or "Needs a keeper". */
  label: string;
};

export const POSITIONS: readonly PickupPosition[] = ["GK", "DEF", "MID", "FWD"] as const;

/** Sports where picking a position is meaningful. */
export function sportUsesPositions(sport: string | null | undefined): boolean {
  const s = (sport ?? "").trim().toLowerCase();
  return s === "football" || s === "futsal" || s === "soccer";
}

/** A single outfield line holding more than this share of outfielders is "stacked". */
const STACK_SHARE = 0.5;
/** Below this many players the shape is not yet meaningful. */
const MIN_MEANINGFUL = 4;

export function summariseSquad(positions: Array<PickupPosition | string | null>): SquadSummary {
  const counts: SquadCounts = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
  for (const p of positions) {
    if (p && (POSITIONS as readonly string[]).includes(p)) counts[p as PickupPosition] += 1;
  }
  const total = counts.GK + counts.DEF + counts.MID + counts.FWD;

  if (total === 0) {
    return { counts, total, verdict: "empty", stackedLine: null, label: "Be the first to pick" };
  }
  if (total < MIN_MEANINGFUL) {
    return { counts, total, verdict: "thin", stackedLine: null, label: "Filling up" };
  }
  if (counts.GK === 0) {
    return { counts, total, verdict: "no_keeper", stackedLine: null, label: "Needs a keeper" };
  }

  const outfield = counts.DEF + counts.MID + counts.FWD;
  let stackedLine: PickupPosition | null = null;
  for (const line of ["DEF", "MID", "FWD"] as const) {
    if (outfield > 0 && counts[line] / outfield > STACK_SHARE) stackedLine = line;
  }
  if (stackedLine) {
    return {
      counts,
      total,
      verdict: "stacked",
      stackedLine,
      label: `Heavy on ${stackedLine}`,
    };
  }
  return { counts, total, verdict: "balanced", stackedLine: null, label: "Balanced" };
}

/** "2 GK · 4 DEF · 6 MID · 4 FWD" — lines with nobody in them are omitted. */
export function formatSquadCounts(counts: SquadCounts): string {
  return POSITIONS.filter((p) => counts[p] > 0)
    .map((p) => `${counts[p]} ${p}`)
    .join(" · ");
}

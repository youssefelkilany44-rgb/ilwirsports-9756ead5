/**
 * The season's playoff size: how many top finishers qualify for the season-end playoff.
 *
 * One source of truth, the season's `qualifier_rules` row (`top_n`, default 8, range 2..64).
 * The team close (runLeagueSeasonClose), the flex close (closeFlexSeason), the auto-close
 * scheduler, the staff MCP tools and the organizer console all read this module, so the
 * number a staff member previews is the number that seeds the bracket. Nothing in the app
 * hard-codes a playoff size.
 */

import { z } from "zod";

export const PLAYOFF_TOP_N_DEFAULT = 8;
export const PLAYOFF_TOP_N_MIN = 2;
export const PLAYOFF_TOP_N_MAX = 64;

/** The one input contract for a playoff-size change, shared by the console and the staff tool. */
export const SetSeasonPlayoffSizeInput = z.object({
  seasonId: z.string().uuid(),
  topN: z.number().int().min(PLAYOFF_TOP_N_MIN).max(PLAYOFF_TOP_N_MAX),
  reason: z.string().trim().min(8).max(500),
});
export type SetSeasonPlayoffSizeInput = z.infer<typeof SetSeasonPlayoffSizeInput>;

/** Clamp a stored or supplied size into the engine's range. Missing or non-numeric means the default. */
export function clampPlayoffTopN(value: unknown): number {
  if (value === null || value === undefined || value === "") return PLAYOFF_TOP_N_DEFAULT;
  const n = Number(value);
  if (!Number.isFinite(n)) return PLAYOFF_TOP_N_DEFAULT;
  return Math.min(PLAYOFF_TOP_N_MAX, Math.max(PLAYOFF_TOP_N_MIN, Math.trunc(n)));
}

/**
 * Read the season's playoff size with the caller's client.
 *
 * A read error throws. Seeding the wrong number of teams is worse than refusing the close, so
 * an engine never falls back to the default on a failed read. A missing row is not an error:
 * it means the documented default (top 8).
 */
export async function readSeasonPlayoffTopN(supabase: any, seasonId: string): Promise<number> {
  const { data, error } = await supabase
    .from("qualifier_rules")
    .select("top_n")
    .eq("season_id", seasonId)
    .maybeSingle();
  if (error) throw new Error("Could not read the season's playoff size. Try the close again.");
  return clampPlayoffTopN((data as { top_n?: unknown } | null)?.top_n);
}

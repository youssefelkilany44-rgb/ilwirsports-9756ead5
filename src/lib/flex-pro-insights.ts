/**
 * Pure telemetry derivation for the flex-league Pro insights card.
 *
 * Kept side-effect-free (no supabase, no React) so the honest-data guarantees
 * are unit-testable without mocking the database:
 *  - rating / RD default to the Glicko seed (1500 / 350) when a player row is
 *    missing, never a fabricated number;
 *  - a player with no standings row reads as a genuine zero state (played 0);
 *  - division rank counts only peers strictly ahead on Honours, excluding the
 *    viewer, so ties don't inflate the rank.
 */

export type ProTelemetry = {
  played: number;
  won: number;
  lost: number;
  honours: number;
  rating: number;
  rd: number;
  rank: number | null;
  fieldSize: number;
};

export type ProStandingRow = {
  division_id?: string | null;
  played?: number | null;
  won?: number | null;
  lost?: number | null;
  league_points?: number | null;
};

export type ProPlayerRow = {
  rating?: number | null;
  rating_deviation?: number | null;
  division_id?: string | null;
};

export function deriveProTelemetry(args: {
  uid: string;
  divisionId: string | null;
  mine: ProStandingRow | null;
  player: ProPlayerRow | null;
  field: Array<{ user_id: string; league_points?: number | null }>;
}): ProTelemetry {
  const rating = Math.round(args.player?.rating ?? 1500);
  const rd = Math.round(args.player?.rating_deviation ?? 350);
  if (!args.mine) {
    return { played: 0, won: 0, lost: 0, honours: 0, rating, rd, rank: null, fieldSize: 0 };
  }
  const div = args.mine.division_id ?? args.player?.division_id ?? args.divisionId ?? null;
  const minePts = args.mine.league_points ?? 0;
  let rank: number | null = null;
  let fieldSize = 0;
  if (div) {
    fieldSize = args.field.length;
    const ahead = args.field.filter(
      (r) => (r.league_points ?? 0) > minePts && r.user_id !== args.uid,
    ).length;
    rank = fieldSize > 0 ? ahead + 1 : null;
  }
  return {
    played: args.mine.played ?? 0,
    won: args.mine.won ?? 0,
    lost: args.mine.lost ?? 0,
    honours: minePts,
    rating,
    rd,
    rank,
    fieldSize,
  };
}

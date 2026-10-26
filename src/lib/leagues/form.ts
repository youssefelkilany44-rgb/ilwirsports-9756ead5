/**
 * Last-five form chips for one team (spec 024 FR-004, SC-002).
 *
 * Pure: no I/O. Only confirmed results count (see `isConfirmedResult`); a
 * pending score is never turned into a W, D or L.
 */
import { isConfirmedResult, type MatchweekFixture } from "@/lib/leagues/matchweek-status";

export type FormResult = "W" | "D" | "L";

export interface FormFixture extends MatchweekFixture {
  home_team_id: string | null;
  away_team_id: string | null;
}

/**
 * Up to five W/D/L results for `teamId`, oldest first so the newest sits last.
 * Ordering is by round, then by scheduled time.
 */
export function lastFiveForm(fixtures: readonly FormFixture[], teamId: string): FormResult[] {
  const mine = fixtures
    .filter((f) => isConfirmedResult(f) && (f.home_team_id === teamId || f.away_team_id === teamId))
    .sort((a, b) => {
      if (a.round !== b.round) return a.round - b.round;
      return (a.scheduled_at ?? "").localeCompare(b.scheduled_at ?? "");
    });

  const results: FormResult[] = mine.map((f) => {
    const isHome = f.home_team_id === teamId;
    const scored = isHome ? (f.home_score as number) : (f.away_score as number);
    const conceded = isHome ? (f.away_score as number) : (f.home_score as number);
    if (scored > conceded) return "W";
    if (scored < conceded) return "L";
    return "D";
  });

  return results.slice(-5);
}

/**
 * Matchweek status line for a league season (spec 024 FR-002, FR-003, SC-002).
 *
 * Pure: no I/O. A fixture counts as a result only when the captains have
 * confirmed the sheet (`sheet_status === 'confirmed'`) and both scores exist.
 * A pending score is never read, so it can never reach the output string.
 */

export interface MatchweekFixture {
  round: number;
  /** league_fixture_status: scheduled | played | postponed | void. */
  status: string;
  /** league_sheet_status: draft | pending_confirm | confirmed | disputed. */
  sheet_status?: string | null;
  home_score: number | null;
  away_score: number | null;
  scheduled_at: string | null;
}

/** A confirmed result: played, confirmed by both captains, both scores present. */
export function isConfirmedResult(f: MatchweekFixture): boolean {
  return (
    f.status === "played" &&
    f.sheet_status === "confirmed" &&
    f.home_score != null &&
    f.away_score != null
  );
}

const MYT_DATE = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  timeZone: "Asia/Kuala_Lumpur",
});

/** `DD MMM` in Malaysia time, e.g. "05 Nov". */
function mytDayMonth(iso: string): string {
  return MYT_DATE.format(new Date(iso));
}

/**
 * Returns `Matchweek N complete · next matches DD MMM`, or `Matchweek N complete`
 * when no later date is known, or null before matchweek 1 completes.
 *
 * N is the highest round in the unbroken run of completed rounds from the first
 * round. A round is complete when every non-void fixture in it is a confirmed
 * result. The next matches are the first incomplete round after N; the date is
 * the earliest of its fixtures scheduled at or after `now`.
 */
export function matchweekStatus(fixtures: readonly MatchweekFixture[], now: Date): string | null {
  const counted = fixtures.filter((f) => f.status !== "void");
  if (counted.length === 0) return null;

  const rounds = [...new Set(counted.map((f) => f.round))].sort((a, b) => a - b);
  const byRound = (r: number) => counted.filter((f) => f.round === r);
  const isComplete = (r: number) => byRound(r).every(isConfirmedResult);

  let completed: number | null = null;
  let nextRound: number | null = null;
  for (const r of rounds) {
    if (isComplete(r)) {
      completed = r;
    } else {
      nextRound = r;
      break;
    }
  }
  if (completed === null) return null;

  const base = `Matchweek ${completed} complete`;
  if (nextRound === null) return base;

  const upcoming = byRound(nextRound)
    .filter((f) => f.status === "scheduled" && f.scheduled_at)
    .map((f) => new Date(f.scheduled_at as string))
    .filter((d) => d.getTime() >= now.getTime())
    .sort((a, b) => a.getTime() - b.getTime());
  if (upcoming.length === 0) return base;

  return `${base} · next matches ${mytDayMonth(upcoming[0].toISOString())}`;
}

/** Public alias: `DD MMM` in Malaysia time, for other league surfaces. */
export const formatMytDayMonth = mytDayMonth;

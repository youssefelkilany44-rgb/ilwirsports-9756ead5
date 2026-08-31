/**
 * Score-sheet maths, kept out of the components so it can be tested.
 *
 * The scoreline is NOT derived from these events. `league_standings` comes
 * from `league_fixtures.home_score/away_score` via recompute_league_standings,
 * and a mis-attributed goal must never be able to move a table. Events are
 * attribution — and when the two disagree, `scoreSheetMismatch` says so out
 * loud rather than quietly picking one.
 */

export const MATCH_EVENT_KINDS = [
  "goal",
  "own_goal",
  "assist",
  "yellow",
  "red",
  "substitution",
] as const;
export type MatchEventKind = (typeof MATCH_EVENT_KINDS)[number];

export type MatchEvent = {
  id?: string;
  team_id: string;
  user_id: string;
  kind: MatchEventKind;
  minute?: number | null;
  /** Free text the scorer added — a substitution's "player going off", etc. */
  note?: string | null;
};

export const MATCH_EVENT_LABEL: Record<MatchEventKind, string> = {
  goal: "Goal",
  own_goal: "Own goal",
  assist: "Assist",
  yellow: "Yellow card",
  red: "Red card",
  substitution: "Substitution",
};

/**
 * Goals credited to each side.
 *
 * An own goal counts for the OTHER team — that is what an own goal is, and
 * getting it backwards is the classic way a score sheet stops matching the
 * scoreboard.
 */
export function goalsByTeam(
  events: readonly MatchEvent[],
  homeTeamId: string,
  awayTeamId: string,
): { home: number; away: number } {
  let home = 0;
  let away = 0;
  for (const e of events) {
    if (e.kind === "goal") {
      if (e.team_id === homeTeamId) home += 1;
      else if (e.team_id === awayTeamId) away += 1;
    } else if (e.kind === "own_goal") {
      if (e.team_id === homeTeamId) away += 1;
      else if (e.team_id === awayTeamId) home += 1;
    }
  }
  return { home, away };
}

/**
 * Null when the sheet agrees with the scoreline (or there is no scoreline
 * yet). Otherwise the sentence to show the organizer.
 */
export function scoreSheetMismatch(args: {
  events: readonly MatchEvent[];
  homeTeamId: string;
  awayTeamId: string;
  homeScore: number | null | undefined;
  awayScore: number | null | undefined;
}): string | null {
  if (args.homeScore == null || args.awayScore == null) return null;
  const goals = goalsByTeam(args.events, args.homeTeamId, args.awayTeamId);
  if (goals.home === args.homeScore && goals.away === args.awayScore) return null;
  return `Score sheet says ${goals.home}-${goals.away}, the result says ${args.homeScore}-${args.awayScore}.`;
}

export type PlayerLine = {
  userId: string;
  teamId: string;
  goals: number;
  ownGoals: number;
  assists: number;
  yellows: number;
  reds: number;
};

/** One line per player who did anything, ordered goals → assists → cards. */
export function playerLines(events: readonly MatchEvent[]): PlayerLine[] {
  const byPlayer = new Map<string, PlayerLine>();
  for (const e of events) {
    const key = `${e.team_id}:${e.user_id}`;
    const line =
      byPlayer.get(key) ??
      {
        userId: e.user_id,
        teamId: e.team_id,
        goals: 0,
        ownGoals: 0,
        assists: 0,
        yellows: 0,
        reds: 0,
      };
    if (e.kind === "goal") line.goals += 1;
    else if (e.kind === "own_goal") line.ownGoals += 1;
    else if (e.kind === "assist") line.assists += 1;
    else if (e.kind === "yellow") line.yellows += 1;
    else if (e.kind === "red") line.reds += 1;
    byPlayer.set(key, line);
  }
  return [...byPlayer.values()].sort(
    (a, b) =>
      b.goals - a.goals ||
      b.assists - a.assists ||
      b.reds - a.reds ||
      b.yellows - a.yellows ||
      a.userId.localeCompare(b.userId),
  );
}

/** "2 goals · 1 assist · yellow" — the line under a player's name. */
export function playerLineLabel(line: PlayerLine): string {
  const parts: string[] = [];
  if (line.goals) parts.push(`${line.goals} goal${line.goals === 1 ? "" : "s"}`);
  if (line.ownGoals) parts.push(`${line.ownGoals} own goal${line.ownGoals === 1 ? "" : "s"}`);
  if (line.assists) parts.push(`${line.assists} assist${line.assists === 1 ? "" : "s"}`);
  if (line.yellows) parts.push(line.yellows === 1 ? "yellow" : `${line.yellows} yellows`);
  if (line.reds) parts.push(line.reds === 1 ? "red" : `${line.reds} reds`);
  return parts.join(" · ");
}

/**
 * Two yellows in one match is a red in every code that uses cards. The
 * organizer gets told; nothing is auto-issued, because a referee's sheet is
 * the record and this screen is not the referee.
 */
export function disciplineWarnings(lines: readonly PlayerLine[]): PlayerLine[] {
  return lines.filter((l) => l.yellows >= 2 && l.reds === 0);
}

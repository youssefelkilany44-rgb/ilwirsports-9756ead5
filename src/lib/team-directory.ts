/**
 * The team directory rules — pure, no I/O.
 *
 * `league_teams` is per-season by construction (`season_id` is NOT NULL), so a
 * "team" here is one team in one season. Nothing in this module may invent a
 * crest, a venue or a manager: the table has no such columns, and the product
 * rule is that a field the database cannot prove is a field the UI must not show.
 */

export type DirectoryTeam = {
  id: string;
  name: string;
  seasonId: string;
  seasonName: string | null;
  leagueName: string | null;
  sport: string | null;
  clubId: string | null;
  clubName: string | null;
  /** The club's region — `clubs` has no `location` column, so this is the only place a team can be placed. */
  region: string | null;
  captainName: string | null;
  status: string;
};

export type TeamQuery = { q?: string; sport?: string; region?: string };

export type RosterPlayer = {
  userId: string;
  displayName: string | null;
  shirtNumber: number | null;
};

export type RosterView =
  | { mode: "list"; players: RosterPlayer[] }
  | { mode: "summary"; count: number; leaders: RosterPlayer[] };

/** How many names a non-member may see. */
export const VISITOR_LEADER_LIMIT = 3;

const norm = (v: string | null | undefined) => (v ?? "").trim().toLowerCase();

function haystack(team: DirectoryTeam): string {
  return [team.name, team.clubName, team.captainName, team.leagueName, team.seasonName]
    .filter((v): v is string => !!v)
    .join(" ")
    .toLowerCase();
}

/** True when the team satisfies both the text query and the sport filter. */
export function teamMatches(team: DirectoryTeam, query: TeamQuery = {}): boolean {
  const text = norm(query.q);
  if (text && !haystack(team).includes(text)) return false;
  const sport = norm(query.sport);
  if (sport && norm(team.sport) !== sport) return false;
  const region = norm(query.region);
  if (region && norm(team.region) !== region) return false;
  return true;
}

export function filterTeams(teams: DirectoryTeam[], query: TeamQuery = {}): DirectoryTeam[] {
  return teams.filter((team) => teamMatches(team, query));
}

/** The sports that actually have teams, so the filter never offers a dead option. */
export function sportsPresent(teams: DirectoryTeam[]): string[] {
  return distinct(teams.map((t) => t.sport));
}

/** The regions that actually have teams, for the same reason. */
export function regionsPresent(teams: DirectoryTeam[]): string[] {
  return distinct(teams.map((t) => t.region));
}

function distinct(values: (string | null)[]): string[] {
  const seen = new Set<string>();
  for (const value of values) {
    const v = norm(value);
    if (v) seen.add(v);
  }
  return [...seen].sort();
}

/**
 * Spec 022 T212 — a squad member sees the roster; anyone else sees how many
 * players there are and who leads them. The captain is named first, then the
 * roster in its own order, capped so a visitor never reconstructs the list.
 */
export function rosterVisibility(args: {
  isMember: boolean;
  captainUserId: string;
  roster: RosterPlayer[];
}): RosterView {
  const { isMember, captainUserId, roster } = args;
  if (isMember) return { mode: "list", players: roster };

  const captain = roster.find((p) => p.userId === captainUserId);
  const rest = roster.filter((p) => p.userId !== captainUserId);
  const leaders = (captain ? [captain, ...rest] : rest).slice(0, VISITOR_LEADER_LIMIT);
  return { mode: "summary", count: roster.length, leaders };
}

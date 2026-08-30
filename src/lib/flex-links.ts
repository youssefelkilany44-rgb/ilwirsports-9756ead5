/**
 * Deep-link targets for the Flex ladder.
 *
 * Every flex notification used to point at `/leagues/season/<seasonId>` or
 * `/leagues/season/<seasonId>/match/<matchId>`. Neither path has ever existed
 * in the route tree — the real surfaces are `/leagues/$leagueId` and
 * `/flexmatch/$leagueId/$matchId`. `notifications.tsx` navigates straight to
 * the stored `url`, so every tap on a flex notification (proposed, accepted,
 * declined, both-verified, your-turn-to-scan, score reported, result
 * confirmed, dispute resolved) landed on not-found. The whole flex loop runs
 * on those notifications.
 *
 * A season does not identify a route: the match page is keyed by league. When
 * the league cannot be resolved we send the player to the leagues list rather
 * than to a path we know is dead — a wrong-but-real page beats a 404.
 */

/** Where the leagues list lives. Used as the fallback for an unresolved league. */
export const FLEX_LINK_FALLBACK = "/leagues";

/** The match card a player must open to accept, scan, report or confirm. */
export function flexMatchPath(leagueId: string | null | undefined, matchId: string): string {
  if (!leagueId || !matchId) return FLEX_LINK_FALLBACK;
  return `/flexmatch/${leagueId}/${matchId}`;
}

/** The league page — standings, ladder, activity. */
export function flexLeaguePath(leagueId: string | null | undefined): string {
  if (!leagueId) return FLEX_LINK_FALLBACK;
  return `/leagues/${leagueId}`;
}

/** The organizer console. `tab` is validated by the route to a known tab. */
export function flexLeagueConsolePath(
  leagueId: string | null | undefined,
  tab?: "registrations" | "fixtures" | "disputes",
): string {
  if (!leagueId) return FLEX_LINK_FALLBACK;
  const base = `/leagues/${leagueId}/console`;
  return tab ? `${base}?tab=${tab}` : base;
}

/**
 * The tournament a closed season produces — "Finals" for a flex ladder,
 * "Playoffs" for a team league. Both close paths seed qualifiers into a real
 * tournament row and must link players to it by id.
 */
export function seasonFinalsPath(tournamentId: string | null | undefined): string {
  if (!tournamentId) return FLEX_LINK_FALLBACK;
  return `/tournaments/${tournamentId}`;
}

/**
 * One vocabulary for "what kind of competition is this".
 *
 * `leagues.format` is the discriminator between the two products that share the
 * `leagues` table: `"team"` is a fixed-roster season with generated fixtures,
 * `"flex_singles"` / `"flex_doubles"` are the individual/pairs ladder. Nothing
 * else in the schema distinguishes them — a Flex ladder and a Team season are
 * the same row shape, so every surface has to read `format` to know what it is
 * looking at.
 *
 * Two problems this module exists to fix:
 *
 *  1. The club page rendered `{l.format ?? "league"}` directly, so a member
 *     browsing their own club read "flex_singles · active". Raw database enum
 *     values reached the screen in the one place a non-admin meets a league.
 *  2. The admin table had its own inline label map and the tournament pages had
 *     the same `single_elim ? "Single Elimination" : "Round Robin"` ternary
 *     written out twice. Three copies of one vocabulary, free to drift apart.
 *
 * Unknown and null values resolve to a neutral, honest label rather than
 * leaking the raw string or throwing — a league written by a future migration
 * with a format this build has never heard of still renders as "League".
 */

export const LEAGUE_FORMATS = ["team", "flex_singles", "flex_doubles"] as const;
export type LeagueFormat = (typeof LEAGUE_FORMATS)[number];

export const TOURNAMENT_FORMATS = ["single_elim", "round_robin"] as const;
export type TournamentFormat = (typeof TOURNAMENT_FORMATS)[number];

/**
 * The two competition products that live in the `leagues` table.
 * `flex`  — play on your own schedule, Glicko-rated ladder, racket sports.
 * `team`  — fixed rosters, one shared fixture calendar.
 */
export type CompetitionTier = "flex" | "team";

export function isLeagueFormat(value: unknown): value is LeagueFormat {
  return typeof value === "string" && (LEAGUE_FORMATS as readonly string[]).includes(value);
}

/**
 * Which product a league row belongs to.
 *
 * Anything that is not an explicitly recognised flex format is treated as a
 * team season, because `"team"` is the schema default and an unrecognised
 * value is far more likely to be a new team variant than a new flex one.
 */
export function leagueTier(format: string | null | undefined): CompetitionTier {
  return format === "flex_singles" || format === "flex_doubles" ? "flex" : "team";
}

/**
 * Label for a TIER value itself.
 *
 * Separate from `leagueTierLabel` because that one takes a raw `format` and
 * funnels every unrecognised value to "team" -- passing it the string "flex"
 * would return "Team League", which is the kind of quiet wrong answer a filter
 * control renders straight onto the screen.
 */
export function tierLabel(tier: CompetitionTier): string {
  return tier === "flex" ? "Flex League" : "Team League";
}

/** Member-facing tier name. Use where the distinction matters more than the detail. */
export function leagueTierLabel(format: string | null | undefined): string {
  return tierLabel(leagueTier(format));
}

/**
 * Full member-facing label. Says both the product and the variant, because on
 * a club page a member needs to know that "Flex Doubles" is a ladder they enter
 * as a pair, not a season they field a team for.
 */
export function leagueFormatLabel(format: string | null | undefined): string {
  switch (format) {
    case "flex_singles":
      return "Flex Singles";
    case "flex_doubles":
      return "Flex Doubles";
    case "team":
      return "Team League";
    default:
      return "League";
  }
}

/**
 * Compact label for dense admin tables, where a "Format" column header already
 * supplies the context that the full label repeats.
 */
export function leagueFormatShort(format: string | null | undefined): string {
  switch (format) {
    case "flex_singles":
      return "Singles";
    case "flex_doubles":
      return "Doubles";
    case "team":
      return "Team";
    default:
      return "League";
  }
}

/** One sentence explaining what the member is committing to. */
export function leagueTierBlurb(format: string | null | undefined): string {
  return leagueTier(format) === "flex"
    ? "Play on your own schedule. Challenge opponents, submit the score, climb the ladder."
    : "A season with a fixed roster and a shared fixture list. Your team plays the calendar.";
}

export function tournamentFormatLabel(format: string | null | undefined): string {
  switch (format) {
    case "single_elim":
      return "Single Elimination";
    case "round_robin":
      return "Round Robin";
    default:
      return "Tournament";
  }
}

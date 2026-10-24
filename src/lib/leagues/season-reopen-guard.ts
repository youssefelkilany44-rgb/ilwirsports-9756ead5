/**
 * C3-E Task 2 — may this completed season be reopened?
 *
 * Mirrors the rule enforced under the row lock by manage_league_lifecycle (season.reopen):
 * a reason of at least 8 characters, a completed season, and a league that is neither archived
 * nor draft, with nothing hidden. The database stays the authority. This pure check exists so a
 * preview can say why before a confirm token is issued, instead of issuing a token for an action
 * the database will refuse.
 */

export const REOPEN_REASON_MIN_LENGTH = 8;

export type SeasonReopenFacts = {
  seasonStatus: string;
  seasonHidden: boolean;
  leagueStatus: string;
  leagueHidden: boolean;
  reason: string | null | undefined;
};

export type SeasonReopenDecision =
  | { allowed: true }
  | { allowed: false; reason: string };

export function seasonReopenDecision(facts: SeasonReopenFacts): SeasonReopenDecision {
  if ((facts.reason ?? "").trim().length < REOPEN_REASON_MIN_LENGTH) {
    return { allowed: false, reason: "Reopening a season needs a reason of at least 8 characters." };
  }
  if (facts.seasonStatus !== "completed") {
    return { allowed: false, reason: "Only a completed season can be reopened." };
  }
  if (facts.leagueStatus === "archived" || facts.leagueStatus === "draft") {
    return {
      allowed: false,
      reason: "This season's league is archived or still in draft, so the season cannot be reopened.",
    };
  }
  if (facts.leagueHidden || facts.seasonHidden) {
    return { allowed: false, reason: "This league or season is hidden. Show it before reopening the season." };
  }
  return { allowed: true };
}

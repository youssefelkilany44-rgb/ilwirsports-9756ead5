/**
 * 026 N1 / T011 — who may create a tournament for a club.
 *
 * Mirrors the league rule in `src/lib/leagues/club-league-create.ts`, and reads
 * the same switch (`clubs_may_create_leagues`), because the owner's decision was
 * one decision: while it is OFF, a club admin gets neither "Launch a league" nor
 * "Run a tournament". ILWIR staff keep both — they run the review queue.
 *
 * Pure on purpose. The server function passes `isStaff` and `flagOn`; this
 * module decides nothing about how they are read.
 */

export const CLUB_TOURNAMENT_REFUSED_MESSAGE =
  "Tournaments for a club are created by ILWIR. Your club can still enter a league.";

export type ClubTournamentDecision =
  | { allowed: true; via: "staff" | "club" }
  | { allowed: false; reason: "clubs_may_not_create" };

export function decideClubTournamentCreate(input: {
  isStaff: boolean;
  flagOn: boolean;
}): ClubTournamentDecision {
  if (input.isStaff) return { allowed: true, via: "staff" };
  if (input.flagOn) return { allowed: true, via: "club" };
  return { allowed: false, reason: "clubs_may_not_create" };
}

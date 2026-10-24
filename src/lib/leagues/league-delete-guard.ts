/**
 * C3-E slice 2 (2026-10-25) — may this league be deleted?
 *
 * The owner's rule is exact: "Delete is allowed only if nothing was paid and nothing was
 * played — otherwise refuse with the reason shown and offer Archive instead."
 *
 * So the decision is made from four counts and nothing else. It is a pure function on purpose:
 * deletion is the one irreversible action in the league lifecycle, and the rule that permits it
 * must be readable, testable and impossible to soften by accident in a query.
 *
 * Deliberately NOT here: the delete itself. This slice ships the rule and the reason text only.
 * A destructive control is not wired until the reader that supplies these counts has been
 * reviewed against the live schema, because a guard fed the wrong table would happily approve
 * the deletion of a league that has been played.
 */

export type LeagueDeleteFacts = {
  /** Seasons that exist on this league, in any status. */
  seasonCount: number;
  /** Entries that have been paid for (any successful or pending charge). */
  paidEntryCount: number;
  /** Team-league fixtures that have been played or have a result recorded. */
  playedFixtureCount: number;
  /** Flex matches that have been confirmed, reported or attended. */
  playedFlexMatchCount: number;
};

export type LeagueDeleteDecision =
  | { deletable: true }
  | { deletable: false; reason: string; suggestArchive: true };

function plural(n: number, singular: string, pluralForm = `${singular}s`): string {
  return `${n} ${n === 1 ? singular : pluralForm}`;
}

/**
 * Deletable only when nothing was paid and nothing was played.
 *
 * A season that exists but was never played and never paid for does not block deletion: it is
 * configuration, and the league it belongs to is being removed. What blocks deletion is money
 * or matches, because both are things other people are relying on.
 */
export function leagueDeleteDecision(facts: LeagueDeleteFacts): LeagueDeleteDecision {
  const blockers: string[] = [];

  if (facts.paidEntryCount > 0) {
    blockers.push(`${plural(facts.paidEntryCount, "paid entry", "paid entries")}`);
  }
  if (facts.playedFixtureCount > 0) {
    blockers.push(`${plural(facts.playedFixtureCount, "played fixture")}`);
  }
  if (facts.playedFlexMatchCount > 0) {
    blockers.push(`${plural(facts.playedFlexMatchCount, "played flex match", "played flex matches")}`);
  }

  if (blockers.length === 0) return { deletable: true };

  return {
    deletable: false,
    // The reason names what blocks it, so the operator is not left guessing.
    reason: `This league cannot be deleted because it has ${blockers.join(" and ")}. Archive it instead — archiving keeps the history and takes it off the listings.`,
    suggestArchive: true,
  };
}

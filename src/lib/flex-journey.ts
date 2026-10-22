/**
 * Flex sport vocabulary — what is left of `flex-journey.ts`.
 *
 * This file used to hold a participant-journey stage machine: 25 `FlexStage`
 * values, 39 `FlexEvent` values, a transition table, and a
 * `FLEX_DOMINANT_ACTION` label per stage. It was deleted in spec 022 lane LG
 * T038, on the spec's own instruction ("Remove dead and duplicate systems
 * found in this spec: `flex-journey.ts` unused stages"), for three reasons:
 *
 *  1. NOTHING IMPORTED IT. No route, component or server function consumed
 *     the machine. The only importer was a test written for it.
 *
 *  2. IT DUPLICATED STATE THE DATABASE OWNS. The authoritative lifecycle is
 *     `flex_matches.status` (proposed → accepted → attended → reported →
 *     confirmed | disputed), `flex_match_results.status` (pending_confirm →
 *     confirmed | disputed) and the two scan columns. A client model that
 *     mirrors them is a second source of truth by construction.
 *
 *  3. IT HAD DRIFTED IN FOUR PLACES, all of them built or verified after the
 *     model was written and none of them reachable from it:
 *       - the QR ceremony — "no scan, no score" is a hard server gate, and
 *         the model went `match_played` straight to `played_unreported`;
 *       - the walkover — `reportFlexWalkover` is a one-sided claim with a
 *         48 h dispute window, and the model's `opponent_no_show` landed
 *         before any report existed;
 *       - the auto-confirm — `autoConfirmStaleFlexResults` settles a stale
 *         result as `auto_confirmed`, and the model had no such event;
 *       - the reschedule cap — `rescheduleFlexMatch` allows two, and the
 *         model's `rescheduling` state carried no counter.
 *
 * What survives is the part that has a live consumer:
 * `src/routes/admin.competitions.new.tsx` imports `FLEX_SPORTS` to offer an
 * organizer the racket sports when drawing a new competition.
 *
 * `src/test/022-lg-flex-journey-deleted.test.ts` pins the deletion — it fails
 * if the machine, or an import of it, comes back.
 */

/** Racket sports the Flex product supports (schema-open: extras allowed). */
export const FLEX_SPORTS = ["padel", "pickleball", "tennis", "badminton"] as const;
export type FlexSport = (typeof FLEX_SPORTS)[number];

export function isFlexSport(value: unknown): boolean {
  return (
    typeof value === "string" && (FLEX_SPORTS as readonly string[]).includes(value.toLowerCase())
  );
}

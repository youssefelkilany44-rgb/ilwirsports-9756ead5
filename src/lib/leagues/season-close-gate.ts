import { z } from "zod";
import type { SeasonCloseReadiness } from "@/lib/season-close-readiness.functions";

/** A staff override must say why, in at least this many characters once trimmed. */
export const SEASON_CLOSE_OVERRIDE_MIN_REASON = 8;

/** Team-league close writes remain paused until the database-owned atomic close is available. */
export const LEAGUE_SEASON_CLOSE_DISABLED_MESSAGE =
  "Team-league season close is temporarily paused while database locking and playoff seeding are repaired. No new changes were made. Contact ILWIR staff for an update.";

/** Wire shape for `override` on both close server functions. */
export const seasonCloseOverrideSchema = z.object({
  reason: z.string().trim().min(SEASON_CLOSE_OVERRIDE_MIN_REASON).max(500),
});

export type SeasonCloseOverride = { reason: string };

export type SeasonCloseGate =
  | { ok: true; overriddenDisputes: number }
  | { ok: false; code: "SEASON_NOT_READY" | "OVERRIDE_REASON_REQUIRED"; message: string };

/**
 * The one decision both close engines make before they write anything.
 *
 * Table-changing blockers come first and are never overridable: a season with
 * unplayed matches, unsigned results, unpaid teams, no matches, or a date that has
 * not passed cannot close, whoever asks. Disputes are the only overridable blocker:
 * a staff member may close over a disputed result, with a reason, and the engine
 * audits that override before the close is written.
 *
 * Pure on purpose: no database, no clock, so the rule is testable in one place.
 */
export function evaluateSeasonCloseGate(
  readiness: SeasonCloseReadiness,
  override?: SeasonCloseOverride | null,
): SeasonCloseGate {
  const blockers: string[] = [];
  if (!readiness.hasMatches) blockers.push("the season has no matches yet");
  if (!readiness.endDatePassed) blockers.push("the end date has not passed");
  if (readiness.unplayedFixtures > 0) blockers.push(`${readiness.unplayedFixtures} unplayed fixture(s)`);
  if (readiness.flexUnplayed > 0) blockers.push(`${readiness.flexUnplayed} flex match(es) not finished`);
  if (readiness.playedWithoutConfirmedSheet > 0) {
    blockers.push(`${readiness.playedWithoutConfirmedSheet} played match(es) without both sign-offs`);
  }
  if (readiness.unpaidTeams > 0) blockers.push(`${readiness.unpaidTeams} unpaid team(s)`);
  if (blockers.length > 0) {
    return { ok: false, code: "SEASON_NOT_READY", message: `This season cannot close yet: ${blockers.join(", ")}.` };
  }

  const disputes = readiness.flexDisputed + readiness.disputedSheets.length;
  if (disputes === 0) return { ok: true, overriddenDisputes: 0 };
  if (!override) {
    return {
      ok: false,
      code: "SEASON_NOT_READY",
      message:
        `${disputes} disputed result(s) must be resolved first, or a staff member can close with a reason of at least ` +
        `${SEASON_CLOSE_OVERRIDE_MIN_REASON} characters.`,
    };
  }
  if (override.reason.trim().length < SEASON_CLOSE_OVERRIDE_MIN_REASON) {
    return {
      ok: false,
      code: "OVERRIDE_REASON_REQUIRED",
      message:
        `Give a reason of at least ${SEASON_CLOSE_OVERRIDE_MIN_REASON} characters to close over ` +
        `${disputes} disputed result(s).`,
    };
  }
  return { ok: true, overriddenDisputes: disputes };
}

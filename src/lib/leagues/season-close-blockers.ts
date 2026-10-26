/**
 * Spec 024 US6 (T042, FR-033): season close lists every blocker by name.
 * Pure mapping from the readiness read (season-close-readiness.functions) to named blockers.
 * Type-only import: this module carries no server code into the client bundle.
 */
import type { SeasonCloseReadiness } from "@/lib/season-close-readiness.functions";

export type CloseBlockerKey =
  | "no_matches"
  | "unplayed_fixtures"
  | "unplayed_flex_matches"
  | "unconfirmed_sheets"
  | "open_disputes"
  | "open_flex_disputes"
  | "unpaid_teams"
  | "not_ready_unknown";

export interface CloseBlocker {
  key: CloseBlockerKey;
  count: number;
}

export function closeBlockers(readiness: SeasonCloseReadiness): CloseBlocker[] {
  if (!readiness.hasMatches) return [{ key: "no_matches", count: 0 }];

  const found: CloseBlocker[] = [];
  const add = (key: CloseBlockerKey, count: number) => {
    if (count > 0) found.push({ key, count });
  };
  add("unplayed_fixtures", readiness.unplayedFixtures);
  add("unplayed_flex_matches", readiness.flexUnplayed);
  add("unconfirmed_sheets", readiness.playedWithoutConfirmedSheet);
  add("open_disputes", readiness.disputedSheets.length);
  add("open_flex_disputes", readiness.flexDisputed);
  add("unpaid_teams", readiness.unpaidTeams);

  if (found.length === 0 && !readiness.isReady) return [{ key: "not_ready_unknown", count: 0 }];
  return found;
}

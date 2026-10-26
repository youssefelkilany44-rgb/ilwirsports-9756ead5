/**
 * Spec 024 T042 (US6, FR-033, SC-008): season close lists every blocker by name.
 */
import { describe, expect, it } from "vitest";
import { closeBlockers } from "@/lib/leagues/season-close-blockers";
import type { SeasonCloseReadiness } from "@/lib/season-close-readiness.functions";

const CLEAN: SeasonCloseReadiness = {
  unplayedFixtures: 0,
  flexUnplayed: 0,
  flexDisputed: 0,
  disputedSheets: [],
  playedWithoutConfirmedSheet: 0,
  unpaidTeams: 0,
  endsAt: null,
  endDatePassed: false,
  hasMatches: true,
  isReady: true,
};

describe("T042 season close blockers", () => {
  it("a clean season has no blockers", () => {
    expect(closeBlockers(CLEAN)).toEqual([]);
  });

  it("names every blocker that is present", () => {
    const blocked: SeasonCloseReadiness = {
      ...CLEAN,
      isReady: false,
      unplayedFixtures: 2,
      playedWithoutConfirmedSheet: 1,
      disputedSheets: [{ fixture_id: "f1", round: 3, note: "wrong score" }],
      flexDisputed: 1,
      unpaidTeams: 4,
    };
    const names = closeBlockers(blocked).map((b) => b.key);
    expect(names).toEqual(["unplayed_fixtures", "unconfirmed_sheets", "open_disputes", "open_flex_disputes", "unpaid_teams"]);
    expect(closeBlockers(blocked).find((b) => b.key === "unplayed_fixtures")?.count).toBe(2);
    expect(closeBlockers(blocked).find((b) => b.key === "open_disputes")?.count).toBe(1);
  });

  it("an empty season is refused as having no matches", () => {
    const empty: SeasonCloseReadiness = { ...CLEAN, hasMatches: false, isReady: false };
    expect(closeBlockers(empty).map((b) => b.key)).toEqual(["no_matches"]);
  });

  it("is not ready but names no blocker: returns a fallback so the refusal is never silent", () => {
    const odd: SeasonCloseReadiness = { ...CLEAN, isReady: false };
    expect(closeBlockers(odd).map((b) => b.key)).toEqual(["not_ready_unknown"]);
  });
});

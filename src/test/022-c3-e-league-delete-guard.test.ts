/**
 * C3-E slice 2 — the league delete rule.
 *
 * Deletion is the only irreversible action in the league lifecycle, so the rule that permits it
 * is a pure function with the owner's exact condition: nothing paid AND nothing played.
 */
import { describe, expect, it } from "vitest";
import { leagueDeleteDecision } from "@/lib/leagues/league-delete-guard";

const CLEAN = { seasonCount: 0, paidEntryCount: 0, playedFixtureCount: 0, playedFlexMatchCount: 0 };

describe("league delete: what may be deleted", () => {
  it("deletes a league that was never paid for and never played", () => {
    expect(leagueDeleteDecision(CLEAN)).toEqual({ deletable: true });
  });

  it("still deletes a league whose seasons were set up but never used", () => {
    // Configuration is not a reason to keep a league forever.
    expect(leagueDeleteDecision({ ...CLEAN, seasonCount: 3 })).toEqual({ deletable: true });
  });
});

describe("league delete: what blocks it", () => {
  it("refuses when anyone has paid, and says so", () => {
    const d = leagueDeleteDecision({ ...CLEAN, paidEntryCount: 2 });
    expect(d.deletable).toBe(false);
    if (d.deletable) return;
    expect(d.reason).toMatch(/2 paid entries/);
    expect(d.suggestArchive).toBe(true);
  });

  it("refuses an unsettled checkout separately from a paid entry", () => {
    const d = leagueDeleteDecision({ ...CLEAN, pendingEntryCount: 1 });
    expect(d.deletable).toBe(false);
    if (d.deletable) return;
    expect(d.reason).toMatch(/1 pending checkout/);
    expect(d.reason).not.toMatch(/paid entry/);
    expect(d.suggestArchive).toBe(true);
  });

  it("refuses when a team fixture has been played", () => {
    const d = leagueDeleteDecision({ ...CLEAN, playedFixtureCount: 1 });
    expect(d.deletable).toBe(false);
    if (d.deletable) return;
    expect(d.reason).toMatch(/1 played fixture/);
  });

  it("refuses when a flex match has been played", () => {
    const d = leagueDeleteDecision({ ...CLEAN, playedFlexMatchCount: 4 });
    expect(d.deletable).toBe(false);
    if (d.deletable) return;
    expect(d.reason).toMatch(/4 played flex matches/);
  });

  it("names every blocker, not just the first", () => {
    const d = leagueDeleteDecision({
      ...CLEAN,
      paidEntryCount: 1,
      playedFixtureCount: 2,
      playedFlexMatchCount: 1,
    });
    expect(d.deletable).toBe(false);
    if (d.deletable) return;
    expect(d.reason).toMatch(/1 paid entry/);
    expect(d.reason).toMatch(/2 played fixtures/);
    expect(d.reason).toMatch(/1 played flex match/);
  });

  it("always offers Archive as the way out", () => {
    const d = leagueDeleteDecision({ ...CLEAN, paidEntryCount: 1 });
    expect(d.deletable).toBe(false);
    if (d.deletable) return;
    expect(d.reason).toMatch(/Archive it instead/);
    expect(d.suggestArchive).toBe(true);
  });

  it("never shows a raw code or an underscore to the operator", () => {
    const d = leagueDeleteDecision({ ...CLEAN, paidEntryCount: 1 });
    if (d.deletable) return;
    expect(d.reason).not.toMatch(/_/);
  });
});

describe("league delete: kept honour and history records", () => {
  it("refuses when club honour records exist, because deleting would detach them", () => {
    const d = leagueDeleteDecision({ ...CLEAN, seasonCount: 1, honourRecordCount: 2 });
    expect(d.deletable).toBe(false);
    if (d.deletable) return;
    expect(d.reason).toMatch(/2 club honour records/);
    expect(d.suggestArchive).toBe(true);
  });

  it("refuses when standings, acceptances or rating history exist", () => {
    const d = leagueDeleteDecision({ ...CLEAN, historyRecordCount: 1 });
    expect(d.deletable).toBe(false);
    if (d.deletable) return;
    expect(d.reason).toMatch(/1 history record/);
  });

  it("still deletes when the kept-record counts are zero", () => {
    expect(leagueDeleteDecision({ ...CLEAN, seasonCount: 2, honourRecordCount: 0, historyRecordCount: 0 })).toEqual({ deletable: true });
  });
});

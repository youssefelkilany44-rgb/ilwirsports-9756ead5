/**
 * C3-E Task 2 — the season reopen rule that a preview applies before issuing a confirm token.
 *
 * The database refuses a reopen under the same conditions (manage_league_lifecycle, season.reopen).
 * This pure rule lets a preview say why, so staff never receive a token for an action that will fail.
 */
import { describe, expect, it } from "vitest";
import { seasonReopenDecision, type SeasonReopenFacts } from "@/lib/leagues/season-reopen-guard";

const VISIBLE_COMPLETED: SeasonReopenFacts = {
  seasonStatus: "completed",
  seasonHidden: false,
  leagueStatus: "open",
  leagueHidden: false,
  reason: "Organiser asked to reopen",
};

describe("season reopen: what may be reopened", () => {
  it("allows a completed season in a visible open league with a real reason", () => {
    expect(seasonReopenDecision(VISIBLE_COMPLETED)).toEqual({ allowed: true });
  });

  it("allows a season whose league is active", () => {
    expect(seasonReopenDecision({ ...VISIBLE_COMPLETED, leagueStatus: "active" })).toEqual({ allowed: true });
  });
});

describe("season reopen: what is refused", () => {
  it("needs a reason of at least 8 characters after trimming", () => {
    for (const reason of ["", "short", "       short   ", undefined]) {
      const d = seasonReopenDecision({ ...VISIBLE_COMPLETED, reason });
      expect(d.allowed).toBe(false);
      if (!d.allowed) expect(d.reason).toMatch(/at least 8 characters/);
    }
  });

  it("reopens only a completed season", () => {
    const d = seasonReopenDecision({ ...VISIBLE_COMPLETED, seasonStatus: "open" });
    expect(d.allowed).toBe(false);
    if (!d.allowed) expect(d.reason).toMatch(/Only a completed season/);
  });

  it.each(["archived", "draft"])("refuses when the parent league is %s", (leagueStatus) => {
    const d = seasonReopenDecision({ ...VISIBLE_COMPLETED, leagueStatus });
    expect(d.allowed).toBe(false);
    if (!d.allowed) expect(d.reason).toMatch(/archived or still in draft/);
  });

  it("refuses when the parent league is hidden", () => {
    const d = seasonReopenDecision({ ...VISIBLE_COMPLETED, leagueHidden: true });
    expect(d.allowed).toBe(false);
    if (!d.allowed) expect(d.reason).toMatch(/hidden/);
  });

  it("refuses when the season itself is hidden", () => {
    const d = seasonReopenDecision({ ...VISIBLE_COMPLETED, seasonHidden: true });
    expect(d.allowed).toBe(false);
    if (!d.allowed) expect(d.reason).toMatch(/hidden/);
  });

  it("names the reason problem first, so the operator fixes it before anything else", () => {
    const d = seasonReopenDecision({ ...VISIBLE_COMPLETED, reason: "no", seasonStatus: "open" });
    if (d.allowed) throw new Error("expected a refusal");
    expect(d.reason).toMatch(/at least 8 characters/);
  });
});

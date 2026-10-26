/**
 * Spec 024 T028 (FR-023): a void fixture counts for neither team and is labelled "Void" on the
 * match detail. This changes the label only; the standings maths is covered by league-standings-once.
 */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MatchDetail, type MatchDetailFixture } from "@/components/leagues/MatchDetail";

const HOME = { id: "t-home", name: "Lions" };
const AWAY = { id: "t-away", name: "Tigers" };

const base: MatchDetailFixture = {
  round: 4,
  home: HOME,
  away: AWAY,
  status: "void",
  sheet_status: "confirmed",
  home_score: 2,
  away_score: 1,
  scheduled_at: "2026-11-02T12:00:00Z",
};

function detail(fixture: MatchDetailFixture): string {
  return renderToStaticMarkup(
    createElement(MatchDetail, {
      fixture,
      state: "ready",
      events: [],
      squads: [],
      mvp: null,
      onRetry: () => undefined,
    }),
  );
}

describe("void match label (T028)", () => {
  it("labels a void fixture 'Void' in the detail header", () => {
    const header = detail(base).match(/<header[\s\S]*?<\/header>/)?.[0] ?? "";
    expect(header).toContain(">Void<");
  });

  it("does not show a final score or FT for a void fixture, even when its sheet is confirmed", () => {
    const html = detail(base);
    expect(html).not.toContain("FT");
    expect(html).not.toContain("2 — 1");
  });

  it("shows Void, not 'Result under dispute', when a void fixture still has an open dispute", () => {
    const html = detail({ ...base, sheet_status: "disputed" });
    expect(html).toContain("Void");
    expect(html).not.toContain("Result under dispute");
  });

  it("keeps the FT label and score for a played, confirmed match (regression guard)", () => {
    const html = detail({ ...base, status: "played" });
    expect(html).toContain("FT");
    expect(html).toContain("2 — 1");
    expect(html).not.toContain(">Void<");
  });
});

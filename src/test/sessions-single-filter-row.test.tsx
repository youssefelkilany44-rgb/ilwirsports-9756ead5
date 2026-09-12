import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

describe("S-U05: sessions page two-row filter horizon & 375px mobile fit", () => {
  const sessionsRoutePath = path.resolve(__dirname, "../routes/_tabs.sessions.tsx");
  const sessionsContent = fs.readFileSync(sessionsRoutePath, "utf-8");

  it("eliminates NEARBY_SUBS and duplicate 'Nearby' tabs", () => {
    // Assert NEARBY_SUBS constant is completely removed
    expect(sessionsContent).not.toContain("const NEARBY_SUBS");

    // Check that we don't have separate PRIMARY_TABS and NEARBY_SUBS rendering stacked rows
    expect(sessionsContent).not.toContain("PRIMARY_TABS.map");
    expect(sessionsContent).not.toContain("NEARBY_SUBS.map");
  });

  it("keeps the three primary modes in a full-width segmented row", () => {
    expect(sessionsContent).toContain("sessions-unified-filters");
    const modeStart = sessionsContent.indexOf('data-testid="sessions-mode-tabs"');
    const sportStart = sessionsContent.indexOf('data-testid="sessions-sport-rail"');
    expect(modeStart).toBeGreaterThan(0);
    expect(sportStart).toBeGreaterThan(modeStart);

    const modeRow = sessionsContent.slice(modeStart, sportStart);
    expect(modeRow).toContain("role=\"tablist\"");
    expect(modeRow).toContain("flex w-full items-center gap-1.5");
    expect(modeRow).toContain("rounded-2xl border border-border/40 bg-card/60 p-1");
    expect(modeRow).toContain("flex-1");
    expect(modeRow).not.toContain("overflow-x-auto");
    expect(modeRow).toContain('t("sessions.tab.nearby")');
    expect(modeRow).toContain('t("sessions.sub.trending")');
    expect(modeRow).toContain('t("sessions.tab.mine")');
  });

  it("keeps the sport rail separate, starts with All, and exposes a scroll affordance", () => {
    const sportStart = sessionsContent.indexOf('data-testid="sessions-sport-rail"');
    const subTabStart = sessionsContent.indexOf('id="sessions-sub"');
    expect(sportStart).toBeGreaterThan(0);
    expect(subTabStart).toBeGreaterThan(sportStart);

    const sportRail = sessionsContent.slice(sportStart, subTabStart);
    expect(sportRail).toContain(
      "mt-2.5 flex items-center gap-1.5 overflow-x-auto px-1 pb-1",
    );
    expect(sportRail).toContain("scroll-px-2");
    expect(sportRail).toContain('label={t("sessions.sportAll")}');
    expect(sportRail).toContain("sports?.map");
    expect(sportRail).toContain("pointer-events-none absolute inset-y-0 right-0");
  });

  it("NEGATIVE CONTROL: does not auto-scroll the rail away from its All starting position", () => {
    const sportStart = sessionsContent.indexOf('data-testid="sessions-sport-rail"');
    const firstChip = sessionsContent.indexOf("<SportChip", sportStart);
    const sportMap = sessionsContent.indexOf("sports?.map", sportStart);

    expect(firstChip).toBeGreaterThan(sportStart);
    expect(firstChip).toBeLessThan(sportMap);
    expect(sessionsContent).not.toContain("scrollLeft");
    expect(sessionsContent).not.toContain("scrollTo(");
  });

  it("provides an accessible FilterSheet trigger button with badge", () => {
    // Filter trigger button exists and calls setFilterSheetOpen(true)
    expect(sessionsContent).toContain("setFilterSheetOpen(true)");
    expect(sessionsContent).toContain("activeAdvanced > 0");
  });

  it("avoids channel thrashing by using listIdsRef instead of [list.length]", () => {
    // Assert listIdsRef is used and dependency array uses qc rather than list.length
    expect(sessionsContent).toContain("listIdsRef.current");
    expect(sessionsContent).not.toContain("}, [list.length]);");
  });

  it("moves MembershipInlineBanner and SessionBadgeLegend below the feed", () => {
    const listIndex = sessionsContent.indexOf("<SessionsList");
    const bannerIndex = sessionsContent.lastIndexOf("<MembershipInlineBanner");
    const legendIndex = sessionsContent.lastIndexOf("<SessionBadgeLegend");

    expect(listIndex).toBeGreaterThan(0);
    expect(bannerIndex).toBeGreaterThan(listIndex);
    expect(legendIndex).toBeGreaterThan(listIndex);
  });
});

import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

describe("S-U05: sessions page single filter row & 375px mobile fit", () => {
  const sessionsRoutePath = path.resolve(__dirname, "../routes/_tabs.sessions.tsx");
  const sessionsContent = fs.readFileSync(sessionsRoutePath, "utf-8");

  it("eliminates NEARBY_SUBS and duplicate 'Nearby' tabs", () => {
    // Assert NEARBY_SUBS constant is completely removed
    expect(sessionsContent).not.toContain("const NEARBY_SUBS");

    // Check that we don't have separate PRIMARY_TABS and NEARBY_SUBS rendering stacked rows
    expect(sessionsContent).not.toContain("PRIMARY_TABS.map");
    expect(sessionsContent).not.toContain("NEARBY_SUBS.map");
  });

  it("unifies modes into a single row with sports snap-strip", () => {
    // Look for unified layout group or single filter container
    expect(sessionsContent).toContain("sessions-unified-filters");
    // Assert single filter container has overflow-x-auto for snap scrolling
    expect(sessionsContent).toContain("overflow-x-auto pb-1 [scrollbar-width:none]");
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

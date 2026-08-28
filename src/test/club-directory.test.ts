import { describe, expect, it } from "vitest";
import {
  CLUB_TABS,
  cityFilters,
  clubActivity,
  clubLocationLabel,
  clubTabKind,
  isClubTab,
  nextSessionLabel,
  sortForExplore,
  sportFilters,
  type ClubCardData,
} from "@/lib/club-directory";

const NOW = new Date("2026-08-28T04:00:00.000Z"); // 12:00 noon in Kuala Lumpur

function club(over: Partial<ClubCardData> = {}): ClubCardData {
  return { id: over.id ?? "c1", name: over.name ?? "Club", ...over };
}

describe("clubTabKind", () => {
  it("never lets any segment read the directory slice", () => {
    // The ~113 seed rows are landing pages for clubs nobody runs on ILWIR. They
    // are not browse results at all any more, so no segment may resolve to them
    // -- including a future one added without thinking about it.
    for (const tab of CLUB_TABS) {
      expect(clubTabKind(tab), tab).toBe("community");
    }
  });

  it("exposes exactly the segments the tab renders", () => {
    expect([...CLUB_TABS]).toEqual(["mine", "explore"]);
  });

  it("rejects anything that is not a segment", () => {
    expect(isClubTab("explore")).toBe(true);
    expect(isClubTab("hubs")).toBe(false);
    expect(isClubTab("directory")).toBe(false);
    expect(isClubTab(undefined)).toBe(false);
    expect(isClubTab(3)).toBe(false);
  });
});

describe("clubLocationLabel", () => {
  it("prefers the city a player would drive to over the state", () => {
    expect(clubLocationLabel({ city: "Subang Jaya", region: "Selangor" })).toBe("Subang Jaya");
  });

  it("falls back to the region when the club has no city", () => {
    expect(clubLocationLabel({ city: null, region: "Selangor" })).toBe("Selangor");
    expect(clubLocationLabel({ city: "   ", region: "Selangor" })).toBe("Selangor");
  });

  it("returns null rather than an empty separator when it has neither", () => {
    expect(clubLocationLabel({ city: null, region: null })).toBeNull();
    expect(clubLocationLabel({ city: "", region: "  " })).toBeNull();
  });
});

describe("nextSessionLabel", () => {
  it("buckets a session later the same KL day as today", () => {
    // 20:00 KL on 2026-08-28
    const label = nextSessionLabel("2026-08-28T12:00:00.000Z", NOW);
    expect(label).toEqual({ kind: "today", time: "20:00" });
  });

  it("calls a session after KL midnight tomorrow, not today", () => {
    // 00:30 KL on 2026-08-29 is only 12.5h away but is a different calendar day
    const label = nextSessionLabel("2026-08-28T16:30:00.000Z", NOW);
    expect(label).toEqual({ kind: "tomorrow", time: "00:30" });
  });

  it("keeps a session 23 hours out as tomorrow rather than today", () => {
    const label = nextSessionLabel("2026-08-29T03:00:00.000Z", NOW);
    expect(label?.kind).toBe("tomorrow");
  });

  it("shows a date for anything beyond tomorrow", () => {
    const label = nextSessionLabel("2026-09-03T12:00:00.000Z", NOW);
    expect(label).toEqual({ kind: "date", date: "3 Sept", time: "20:00" });
  });

  it("ignores sessions that have already started", () => {
    expect(nextSessionLabel("2026-08-28T03:59:00.000Z", NOW)).toBeNull();
  });

  it("returns null for missing or unparseable timestamps instead of throwing", () => {
    expect(nextSessionLabel(null, NOW)).toBeNull();
    expect(nextSessionLabel(undefined, NOW)).toBeNull();
    expect(nextSessionLabel("", NOW)).toBeNull();
    expect(nextSessionLabel("not-a-date", NOW)).toBeNull();
  });

  it("reads the KL calendar, not the machine's timezone", () => {
    // 17:00 UTC on the 28th is already the 29th in KL (+8).
    const label = nextSessionLabel("2026-08-28T17:00:00.000Z", NOW, "Asia/Kuala_Lumpur");
    expect(label?.kind).toBe("tomorrow");
    // The same instant is still the 28th in London.
    const uk = nextSessionLabel("2026-08-28T17:00:00.000Z", NOW, "Europe/London");
    expect(uk?.kind).toBe("today");
  });
});

describe("clubActivity", () => {
  it("treats a scheduled session as proof the club is alive", () => {
    const c = club({ next_session: { id: "s", title: "Futsal", start_at: "2026-08-28T12:00:00Z" } });
    expect(clubActivity(c, NOW)).toBe("playing");
  });

  it("ranks a real fixture above a recruiting flag", () => {
    const c = club({
      is_recruiting: true,
      next_session: { id: "s", title: "Futsal", start_at: "2026-08-28T12:00:00Z" },
    });
    expect(clubActivity(c, NOW)).toBe("playing");
  });

  it("does not count a session that has already passed as playing", () => {
    const c = club({
      is_recruiting: true,
      next_session: { id: "s", title: "Futsal", start_at: "2026-08-01T12:00:00Z" },
    });
    expect(clubActivity(c, NOW)).toBe("recruiting");
  });

  it("calls a club with no fixture and no recruiting flag quiet", () => {
    expect(clubActivity(club(), NOW)).toBe("quiet");
  });
});

describe("sortForExplore", () => {
  const playing = club({
    id: "playing",
    next_session: { id: "s", title: "Futsal", start_at: "2026-08-28T12:00:00Z" },
  });
  const recruiting = club({ id: "recruiting", is_recruiting: true });
  const quiet = club({ id: "quiet" });

  it("floats clubs that are actually playing above big dormant ones", () => {
    expect(sortForExplore([quiet, recruiting, playing], NOW).map((c) => c.id)).toEqual([
      "playing",
      "recruiting",
      "quiet",
    ]);
  });

  it("is stable inside a band, so the server's member_count order survives", () => {
    const a = club({ id: "a" });
    const b = club({ id: "b" });
    const c = club({ id: "c" });
    expect(sortForExplore([a, b, c], NOW).map((x) => x.id)).toEqual(["a", "b", "c"]);
  });

  it("does not mutate the array it was given", () => {
    const input = [quiet, playing];
    sortForExplore(input, NOW);
    expect(input.map((c) => c.id)).toEqual(["quiet", "playing"]);
  });

  it("handles an empty list", () => {
    expect(sortForExplore([], NOW)).toEqual([]);
  });
});

describe("filter rails", () => {
  it("collects distinct sports without duplicating one that appears twice", () => {
    const rows = [
      club({ id: "1", sport: { id: "s1", name: "Futsal" } }),
      club({ id: "2", sport: { id: "s1", name: "Futsal" } }),
      club({ id: "3", sport: { id: "s2", name: "Padel" } }),
      club({ id: "4", sport: { id: null, name: "Broken" } }),
      club({ id: "5" }),
    ];
    expect(sportFilters(rows)).toEqual([
      { id: "s1", name: "Futsal" },
      { id: "s2", name: "Padel" },
    ]);
  });

  it("caps the sport rail so it never overflows the pill row", () => {
    const rows = Array.from({ length: 12 }, (_, i) =>
      club({ id: String(i), sport: { id: "s" + i, name: "Sport " + i } }),
    );
    expect(sportFilters(rows)).toHaveLength(8);
    expect(sportFilters(rows, 3)).toHaveLength(3);
  });

  it("collects distinct cities and drops blanks", () => {
    const rows = [
      club({ id: "1", city: "Subang Jaya" }),
      club({ id: "2", city: "Subang Jaya" }),
      club({ id: "3", city: "  " }),
      club({ id: "4", city: null }),
      club({ id: "5", city: "Bangsar" }),
    ];
    expect(cityFilters(rows)).toEqual(["Subang Jaya", "Bangsar"]);
  });
});

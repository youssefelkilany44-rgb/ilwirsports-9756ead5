import { describe, expect, it } from "vitest";
import {
  clubPlaceLabel,
  clubSummaryParagraph,
  clubSummarySentences,
} from "@/lib/club-summary";

describe("clubPlaceLabel", () => {
  it("says city and region when they differ", () => {
    expect(clubPlaceLabel({ city: "Bangsar", region: "Kuala Lumpur" })).toBe(
      "Bangsar, Kuala Lumpur",
    );
  });

  it("does not repeat a city that is also the region", () => {
    expect(clubPlaceLabel({ city: "Kuala Lumpur", region: "kuala lumpur" })).toBe("Kuala Lumpur");
  });

  it("falls back to whichever one it has", () => {
    expect(clubPlaceLabel({ city: null, region: "Selangor" })).toBe("Selangor");
    expect(clubPlaceLabel({ city: "Ipoh", region: null })).toBe("Ipoh");
  });

  it("returns null rather than an empty fragment", () => {
    expect(clubPlaceLabel({ city: "  ", region: null })).toBeNull();
  });
});

describe("clubSummarySentences", () => {
  it("opens with what the club is and where", () => {
    const [first] = clubSummarySentences({
      name: "Bangsar Futsal",
      sport: "Futsal",
      city: "Bangsar",
      region: "Kuala Lumpur",
    });
    expect(first).toBe("Bangsar Futsal is a futsal club in Bangsar, Kuala Lumpur.");
  });

  it("still names the club when it has no location", () => {
    expect(clubSummarySentences({ name: "Titans", sport: "Padel" })[0]).toBe(
      "Titans is a padel club on ILWIR.",
    );
  });

  it("does not claim a sport it was not given", () => {
    expect(clubSummarySentences({ name: "Titans" })[0]).toBe("Titans is a sports club on ILWIR.");
  });

  it("states member count only when there is one", () => {
    const withMembers = clubSummaryParagraph({ name: "A", member_count: 24 });
    expect(withMembers).toContain("24 players have joined");
    // A brand new hub must not advertise "0 players".
    expect(clubSummaryParagraph({ name: "A", member_count: 0 })).not.toContain("0 players");
    expect(clubSummaryParagraph({ name: "A", member_count: null })).not.toContain("players");
  });

  it("uses singular English for one of anything", () => {
    const p = clubSummaryParagraph({
      name: "A",
      member_count: 1,
      sessionCount: 1,
      tournamentCount: 1,
    });
    expect(p).toContain("1 player has joined");
    expect(p).toContain("1 public session is open");
    expect(p).toContain("1 tournament");
    expect(p).not.toContain("sessions are");
  });

  it("combines sessions and tournaments into one sentence when it has both", () => {
    const s = clubSummarySentences({ name: "A", sessionCount: 3, tournamentCount: 2 });
    expect(s.some((x) => x.includes("3 public sessions are open") && x.includes("2 tournaments"))).toBe(
      true,
    );
  });

  it("says nothing about activity when there is none", () => {
    const p = clubSummaryParagraph({ name: "A", sessionCount: 0, tournamentCount: 0 });
    expect(p).not.toContain("session");
    expect(p).not.toContain("tournament");
  });

  it("only claims recruiting when the club says so", () => {
    expect(clubSummaryParagraph({ name: "A", is_recruiting: true })).toContain("recruiting");
    expect(clubSummaryParagraph({ name: "A", is_recruiting: false })).not.toContain("recruiting");
    expect(clubSummaryParagraph({ name: "A" })).not.toContain("recruiting");
  });

  it("returns nothing at all for a nameless row rather than a sentence about nobody", () => {
    expect(clubSummarySentences({})).toEqual([]);
    expect(clubSummaryParagraph({ name: "  " })).toBe("");
  });

  it("gives two different clubs two different descriptions", () => {
    // The whole point: 113 hubs previously shared one boilerplate meta.
    const a = clubSummaryParagraph({ name: "A", sport: "Futsal", city: "Ipoh", member_count: 4 });
    const b = clubSummaryParagraph({ name: "B", sport: "Padel", city: "Bangsar", member_count: 9 });
    expect(a).not.toBe(b);
  });

  it("ends every sentence with a full stop, so a joined paragraph reads correctly", () => {
    const s = clubSummarySentences({
      name: "A",
      sport: "Futsal",
      city: "Ipoh",
      member_count: 4,
      sessionCount: 2,
      is_recruiting: true,
    });
    expect(s.length).toBeGreaterThan(3);
    for (const line of s) expect(line.endsWith(".")).toBe(true);
  });
});

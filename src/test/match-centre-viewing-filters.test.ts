import { describe, expect, it } from "vitest";
import { filterMatchCentreMatches, matchTeamNameAr, type MatchCentreMatch } from "@/lib/match-centre";
import { VIEWING_COUNTRY_OPTIONS, guessViewingCountryCode, viewingCountryOptions, viewingEntriesForCountry, type MatchViewingEntry } from "@/lib/match-viewing";

const m = (o: Partial<MatchCentreMatch>): MatchCentreMatch => ({ id: "1", competitionId: "4829", round: "12", homeTeam: "Al Ahly", awayTeam: "Zamalek", homeScore: null, awayScore: null, kickoffUtc: "2026-12-28T18:00:00.000Z", kickoffDate: "2026-12-28", venue: "Cairo", status: "upcoming", ...o });
const e = (o: Partial<MatchViewingEntry>): MatchViewingEntry => ({ id: "e1", competition_id: "4829", country_code: "EG", country_name_en: "Egypt", country_name_ar: "مصر", broadcaster_name_en: "ON Sport", broadcaster_name_ar: "أون سبورت", link_kind: "channel", platform_en: "YouTube", platform_ar: "يوتيوب", url: "https://www.youtube.com/@ONSporteg", match_id: null, verified: true, active: true, last_checked_on: "2026-12-26", ...o });

describe("match viewing country selector", () => {
  it("offers Malaysia and the store destinations even with only Egypt in the directory", () => {
    const opts = viewingCountryOptions([e({})]);
    for (const code of ["EG", "MY", "SG", "BN", "TH", "ID"]) expect(opts.map((c) => c.code)).toContain(code);
    expect(opts.find((c) => c.code === "MY")?.name.ar).toBe("ماليزيا");
    expect(opts.length).toBeGreaterThanOrEqual(VIEWING_COUNTRY_OPTIONS.length);
  });
  it("returns an honest empty list for a country with no verified links", () => {
    expect(viewingEntriesForCountry([e({})], "MY")).toEqual([]);
    expect(viewingEntriesForCountry([e({})], "EG")).toHaveLength(1);
  });
  it("never guesses Egypt by default", () => { expect(guessViewingCountryCode()).not.toBe("EG"); });
});

describe("match centre filters", () => {
  const now = Date.parse("2026-12-27T12:00:00.000Z");
  const rows = [
    m({ id: "today", kickoffUtc: "2026-12-27T15:00:00.000Z", kickoffDate: "2026-12-27" }),
    m({ id: "tomorrow", competitionId: "4720", homeTeam: "MC Alger", awayTeam: "Club Africain", kickoffUtc: "2026-12-28T18:00:00.000Z", kickoffDate: "2026-12-28" }),
    m({ id: "lastweek", competitionId: "4829", homeTeam: "Pyramids FC", awayTeam: "Al Masry", status: "finished", homeScore: 2, awayScore: 1, kickoffUtc: "2026-12-20T18:00:00.000Z", kickoffDate: "2026-12-20" }),
  ];
  it("filters by competition", () => { expect(filterMatchCentreMatches(rows, { competitionId: "4720" }, now, "UTC").map((x) => x.id)).toEqual(["tomorrow"]); });
  it("searches English and Arabic names", () => {
    expect(filterMatchCentreMatches(rows, { query: "zamalek" }, now, "UTC").map((x) => x.id)).toEqual(["today"]);
    expect(filterMatchCentreMatches(rows, { query: "الاهلي" }, now, "UTC").map((x) => x.id)).toEqual(["today"]);
    expect(filterMatchCentreMatches(rows, { query: "بيراميدز" }, now, "UTC").map((x) => x.id)).toEqual(["lastweek"]);
    expect(filterMatchCentreMatches(rows, { query: "الدوري المصري" }, now, "UTC")).toHaveLength(2);
  });
  it("filters by date presets", () => {
    expect(filterMatchCentreMatches(rows, { datePreset: "today" }, now, "UTC").map((x) => x.id)).toEqual(["today"]);
    expect(filterMatchCentreMatches(rows, { datePreset: "tomorrow" }, now, "UTC").map((x) => x.id)).toEqual(["tomorrow"]);
    expect(filterMatchCentreMatches(rows, { datePreset: "next7" }, now, "UTC").map((x) => x.id)).toEqual(["today", "tomorrow"]);
    expect(filterMatchCentreMatches(rows, { datePreset: "last7" }, now, "UTC").map((x) => x.id)).toEqual(["today", "lastweek"]);
  });
  it("maps clubs to Arabic and returns null for unknown", () => {
    expect(matchTeamNameAr("Al Ahly")).toBe("الأهلي");
    expect(matchTeamNameAr("Pyramids FC")).toBe("بيراميدز");
    expect(matchTeamNameAr("Unknown Club")).toBeNull();
  });
});

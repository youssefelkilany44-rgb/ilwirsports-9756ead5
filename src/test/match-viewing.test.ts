import { describe, expect, it } from "vitest";
import {
  MATCH_VIEWING_LABELS,
  defaultViewingCountryCode,
  formatViewingCheckedDate,
  viewingCountriesFor,
  viewingDirectoryEntriesForCountry,
  viewingEntriesForCountry,
  viewingLinkLabel,
  viewingLiveWatchLinks,
  type MatchViewingEntry,
} from "@/lib/match-viewing";

function entry(overrides: Partial<MatchViewingEntry>): MatchViewingEntry {
  return {
    id: "10000000-0000-4000-8000-000000000001",
    competition_id: "4829",
    country_code: "EG",
    country_name_en: "Egypt",
    country_name_ar: "مصر",
    broadcaster_name_en: "ON Sport",
    broadcaster_name_ar: "أون سبورت",
    link_kind: "channel",
    platform_en: "YouTube",
    platform_ar: "يوتيوب",
    url: "https://www.youtube.com/@ONSporteg",
    match_id: null,
    verified: true,
    active: true,
    last_checked_on: "2026-12-26",
    ...overrides,
  };
}

const upcomingMatch = { id: "2561191", competitionId: "4829", status: "upcoming" as const };
const finishedMatch = { id: "2561189", competitionId: "4829", status: "finished" as const };

describe("match viewing directory labels", () => {
  it("labels every general channel link Visit broadcaster in both languages", () => {
    const channel = entry({});
    expect(viewingLinkLabel(channel, "en")).toBe("Visit broadcaster");
    expect(viewingLinkLabel(channel, "ar")).toBe("زيارة القناة الرسمية");
    expect(MATCH_VIEWING_LABELS.visitBroadcaster).toEqual({
      en: "Visit broadcaster",
      ar: "زيارة القناة الرسمية",
    });
  });

  it("labels a live_event link Watch match in both languages", () => {
    const live = entry({ link_kind: "live_event", match_id: "2561191" });
    expect(viewingLinkLabel(live, "en")).toBe("Watch match");
    expect(viewingLinkLabel(live, "ar")).toBe("شاهد المباراة");
    expect(MATCH_VIEWING_LABELS.watchMatch).toEqual({
      en: "Watch match",
      ar: "شاهد المباراة",
    });
  });
});

describe("match viewing directory public filtering", () => {
  it("never exposes unverified or inactive rows", () => {
    const rows = [
      entry({ id: "a", verified: true, active: true }),
      entry({ id: "b", verified: false, active: true }),
      entry({ id: "c", verified: true, active: false }),
    ];
    expect(viewingEntriesForCountry(rows, "EG").map((row) => row.id)).toEqual(["a"]);
    expect(viewingCountriesFor(rows)).toEqual([
      { code: "EG", name: { en: "Egypt", ar: "مصر" } },
    ]);
  });

  it("filters by viewing country and defaults to Egypt when present", () => {
    const rows = [
      entry({ id: "eg", country_code: "EG", country_name_en: "Egypt", country_name_ar: "مصر" }),
      entry({
        id: "my",
        country_code: "MY",
        country_name_en: "Malaysia",
        country_name_ar: "ماليزيا",
      }),
    ];
    expect(viewingCountriesFor(rows).map((c) => c.code)).toEqual(["EG", "MY"]);
    expect(viewingEntriesForCountry(rows, "my").map((row) => row.id)).toEqual(["my"]);
    expect(defaultViewingCountryCode(rows)).toBe("EG");
  });
});

describe("watch match links", () => {
  it("returns no live link for a general channel entry", () => {
    const rows = [entry({ link_kind: "channel" })];
    expect(viewingLiveWatchLinks(rows, upcomingMatch, "EG")).toEqual([]);
  });

  it("returns a verified live-event link only for its match and selected country", () => {
    const live = entry({
      id: "live",
      link_kind: "live_event",
      match_id: "2561191",
      url: "https://www.youtube.com/@ONSporteg/streams",
    });
    const rows = [
      live,
      entry({
        id: "other-country",
        link_kind: "live_event",
        match_id: "2561191",
        country_code: "MY",
      }),
    ];
    expect(viewingLiveWatchLinks(rows, upcomingMatch, "EG").map((row) => row.id)).toEqual(["live"]);
    expect(viewingLiveWatchLinks(rows, upcomingMatch, "MY").map((row) => row.id)).toEqual(["other-country"]);
    expect(viewingLiveWatchLinks(rows, { ...upcomingMatch, id: "999" }, "EG")).toEqual([]);
  });

  it("rejects unverified, inactive, wrong-competition, finished and non-https live links", () => {
    const base = {
      link_kind: "live_event" as const,
      match_id: "2561191",
    };
    const rows = [
      entry({ ...base, id: "unverified", verified: false }),
      entry({ ...base, id: "inactive", active: false }),
      entry({ ...base, id: "wrong-league", competition_id: "4720" }),
      entry({ ...base, id: "non-https", url: "http://example.com/live" }),
    ];
    expect(viewingLiveWatchLinks(rows, upcomingMatch, "EG")).toEqual([]);
    const live = entry({ ...base, id: "live" });
    expect(viewingLiveWatchLinks([live], finishedMatch, "EG")).toEqual([]);
  });

  it("hides stale live_event rows from the public directory instead of showing Watch match", () => {
    const channel = entry({ id: "channel" });
    const live = entry({ id: "live", link_kind: "live_event", match_id: "2561191" });
    const stale = entry({ id: "stale", link_kind: "live_event", match_id: "999" });
    const rows = [channel, live, stale];
    expect(
      viewingDirectoryEntriesForCountry(rows, "EG", [upcomingMatch]).map((row) => row.id),
    ).toEqual(["channel", "live"]);
    expect(
      viewingDirectoryEntriesForCountry(rows, "EG", [finishedMatch]).map((row) => row.id),
    ).toEqual(["channel"]);
  });
});

describe("checked date formatting", () => {
  it("shows the verification date in both languages", () => {
    expect(formatViewingCheckedDate("2026-12-26", "en")).toContain("2026");
    expect(formatViewingCheckedDate("2026-12-26", "ar")).toContain("٢٠٢٦");
    expect(formatViewingCheckedDate("not-a-date", "en")).toBe("not-a-date");
  });
});

import { describe, expect, it } from "vitest";
import {
  buildMatchCentreLists,
  extractMatchCentreEvents,
  normalizeTheSportsDbEvent,
} from "@/lib/match-centre";

const upcomingRaw = {
  idEvent: "2561191",
  idLeague: "4829",
  strLeague: "Egyptian Premier League",
  strHomeTeam: "ENPPI",
  strAwayTeam: "National Bank of Egypt",
  intHomeScore: null,
  intAwayScore: null,
  strTimestamp: "2026-12-27T15:00:00",
  intRound: "13",
  strVenue: "Petrosport Stadium",
  strStatus: "NS",
  strPostponed: "no",
};

const finishedRaw = {
  idEvent: "2561189",
  idLeague: "4829",
  strHomeTeam: "Ceramica Cleopatra",
  strAwayTeam: "Al Ahly",
  intHomeScore: "2",
  intAwayScore: "2",
  strTimestamp: "2026-12-24T18:00:00",
  intRound: "12",
  strVenue: "Suez Stadium",
  strStatus: "FT",
  strPostponed: "no",
};

describe("match-centre source mapping", () => {
  it("maps a scheduled fixture to upcoming with a UTC kickoff and no score", () => {
    const match = normalizeTheSportsDbEvent(upcomingRaw);
    expect(match).not.toBeNull();
    expect(match?.status).toBe("upcoming");
    expect(match?.kickoffUtc).toBe("2026-12-27T15:00:00.000Z");
    expect(match?.homeScore).toBeNull();
    expect(match?.awayScore).toBeNull();
    expect(match?.round).toBe("13");
  });

  it("maps a finished match with its score", () => {
    const match = normalizeTheSportsDbEvent(finishedRaw);
    expect(match?.status).toBe("finished");
    expect(match?.homeScore).toBe(2);
    expect(match?.awayScore).toBe(2);
  });

  it("drops in-play, postponed and malformed events so nothing reads as live", () => {
    expect(normalizeTheSportsDbEvent({ ...upcomingRaw, strStatus: "2H" })).toBeNull();
    expect(normalizeTheSportsDbEvent({ ...upcomingRaw, strStatus: "HT" })).toBeNull();
    expect(normalizeTheSportsDbEvent({ ...upcomingRaw, strPostponed: "yes" })).toBeNull();
    expect(normalizeTheSportsDbEvent({ ...finishedRaw, strStatus: "FT", intHomeScore: null })).toBeNull();
    expect(normalizeTheSportsDbEvent(null)).toBeNull();
  });

  it("treats a null events payload as empty", () => {
    expect(extractMatchCentreEvents({ events: null })).toEqual([]);
    expect(extractMatchCentreEvents(null)).toEqual([]);
  });

  it("deduplicates events and sorts fixtures ascending and results descending", () => {
    const a = normalizeTheSportsDbEvent(upcomingRaw)!;
    const b = normalizeTheSportsDbEvent({
      ...upcomingRaw,
      idEvent: "2561192",
      strTimestamp: "2026-12-26T15:00:00",
    })!;
    const r1 = normalizeTheSportsDbEvent(finishedRaw)!;
    const r2 = normalizeTheSportsDbEvent({
      ...finishedRaw,
      idEvent: "2561188",
      strTimestamp: "2026-12-20T18:00:00",
    })!;
    const lists = buildMatchCentreLists([a, b, a, r1, r2, r1]);
    expect(lists.upcoming.map((m) => m.id)).toEqual(["2561192", "2561191"]);
    expect(lists.results.map((m) => m.id)).toEqual(["2561189", "2561188"]);
  });
});

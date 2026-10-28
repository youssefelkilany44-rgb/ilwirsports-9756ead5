/**
 * Spec 022 T212/T213 — the team directory rules.
 *
 * Two rules, both pure, both previously unimplemented:
 * - The directory search and sport filter (T210).
 * - Roster visibility: a visitor sees how many players there are and who leads
 *   them; a member of that squad sees the list (T212). The read that feeds it
 *   must use `trustEmpty: false`, because `league_team_players` is RLS-gated and
 *   a filtered-empty result is not the same as an empty squad (T213).
 */
import { describe, expect, it } from "vitest";
import {
  filterTeams,
  regionsPresent,
  rosterVisibility,
  sportsPresent,
  type DirectoryTeam,
  type RosterPlayer,
} from "@/lib/team-directory";

const team = (over: Partial<DirectoryTeam>): DirectoryTeam => ({
  id: "t1",
  name: "Kuala Lumpur Falcons",
  seasonId: "s1",
  seasonName: "2026 Season 1",
  leagueName: "KL Futsal League",
  sport: "futsal",
  clubId: null,
  clubName: null,
  region: "Kuala Lumpur",
  captainName: "Aiman",
  status: "active",
  ...over,
});

const player = (n: number, name: string): RosterPlayer => ({
  userId: `u${n}`,
  displayName: name,
  shirtNumber: n,
});

describe("team directory filtering", () => {
  const teams = [
    team({ id: "a", name: "Kuala Lumpur Falcons", sport: "futsal" }),
    team({ id: "b", name: "Shah Alam Strikers", sport: "football" }),
    team({ id: "c", name: "Penang Padel Club", sport: "padel", clubName: "Penang Sports" }),
  ];

  it("returns everything when there is no query", () => {
    expect(filterTeams(teams, {}).map((t) => t.id)).toEqual(["a", "b", "c"]);
  });

  it("matches a case-insensitive substring of the name", () => {
    expect(filterTeams(teams, { q: "falcons" }).map((t) => t.id)).toEqual(["a"]);
    expect(filterTeams(teams, { q: "  STRIKERS " }).map((t) => t.id)).toEqual(["b"]);
  });

  it("matches the club name and the captain, not just the team name", () => {
    expect(filterTeams(teams, { q: "penang sports" }).map((t) => t.id)).toEqual(["c"]);
    expect(filterTeams(teams, { q: "aiman" }).map((t) => t.id)).toEqual(["a", "b", "c"]);
  });

  it("filters by sport and combines with the text query", () => {
    expect(filterTeams(teams, { sport: "futsal" }).map((t) => t.id)).toEqual(["a"]);
    expect(filterTeams(teams, { sport: "football", q: "falcons" })).toEqual([]);
  });

  it("lists the sports that actually have teams, sorted, without duplicates", () => {
    expect(sportsPresent(teams)).toEqual(["football", "futsal", "padel"]);
    expect(sportsPresent([...teams, team({ id: "d", sport: "futsal" })])).toEqual([
      "football",
      "futsal",
      "padel",
    ]);
    expect(sportsPresent([])).toEqual([]);
  });

  it("filters by the club's region and combines with the other filters", () => {
    const located = [
      team({ id: "kl", region: "Kuala Lumpur", sport: "futsal" }),
      team({ id: "sa", region: "Selangor", sport: "futsal" }),
      team({ id: "none", region: null, sport: "futsal" }),
    ];
    expect(filterTeams(located, { region: "selangor" }).map((t) => t.id)).toEqual(["sa"]);
    expect(filterTeams(located, { region: "Selangor", sport: "futsal" }).map((t) => t.id)).toEqual(["sa"]);
    expect(filterTeams(located, { region: "Selangor", sport: "football" })).toEqual([]);
    expect(filterTeams(located, {}).map((t) => t.id)).toEqual(["kl", "sa", "none"]);
  });

  it("lists the regions that actually have teams, sorted, without duplicates or blanks", () => {
    expect(
      regionsPresent([
        team({ id: "a", region: "Selangor" }),
        team({ id: "b", region: "Kuala Lumpur" }),
        team({ id: "c", region: "Selangor" }),
        team({ id: "d", region: null }),
      ]),
    ).toEqual(["kuala lumpur", "selangor"]);
    expect(regionsPresent([])).toEqual([]);
  });

  it("ignores a team with no sport when a sport filter is applied", () => {
    const mixed = [team({ id: "x", sport: null })];
    expect(filterTeams(mixed, { sport: "futsal" })).toEqual([]);
    expect(filterTeams(mixed, {})).toHaveLength(1);
  });
});

describe("roster visibility", () => {
  const roster = [player(7, "Aiman"), player(9, "Bilal"), player(11, "Chong"), player(4, "Danish")];

  it("shows a squad member the full list", () => {
    const view = rosterVisibility({ isMember: true, captainUserId: "u7", roster });
    expect(view.mode).toBe("list");
    if (view.mode === "list") expect(view.players).toHaveLength(4);
  });

  it("shows a visitor a count and at most three leaders", () => {
    const view = rosterVisibility({ isMember: false, captainUserId: "u7", roster });
    expect(view.mode).toBe("summary");
    if (view.mode === "summary") {
      expect(view.count).toBe(4);
      expect(view.leaders.length).toBeLessThanOrEqual(3);
    }
  });

  it("puts the captain first among the leaders", () => {
    const view = rosterVisibility({ isMember: false, captainUserId: "u11", roster });
    if (view.mode !== "summary") throw new Error("expected summary");
    expect(view.leaders[0].userId).toBe("u11");
    expect(new Set(view.leaders.map((p) => p.userId)).size).toBe(view.leaders.length);
  });

  it("reports zero for a visitor when the squad really is empty", () => {
    const view = rosterVisibility({ isMember: false, captainUserId: "u7", roster: [] });
    expect(view).toEqual({ mode: "summary", count: 0, leaders: [] });
  });

  it("never hides the count from a visitor, even when the captain is not on the roster", () => {
    const view = rosterVisibility({ isMember: false, captainUserId: "ghost", roster });
    if (view.mode !== "summary") throw new Error("expected summary");
    expect(view.count).toBe(4);
    expect(view.leaders.length).toBe(3);
    expect(view.leaders.map((p) => p.userId)).toEqual(["u7", "u9", "u11"]);
  });
});

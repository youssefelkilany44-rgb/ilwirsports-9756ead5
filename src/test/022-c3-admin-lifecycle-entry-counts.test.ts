import { describe, expect, it } from "vitest";
import { countCompetitionEntrantsBySeason } from "@/lib/admin-league-lifecycle.functions";

describe("admin competition entrant counts follow the league format", () => {
  const seasons = [{ id: "team-season" }, { id: "flex-season" }];
  const teamEntries = [
    { season_id: "team-season" },
    { season_id: "team-season" },
    { season_id: "unrelated-season" },
  ];
  const flexPlayers = [
    { season_id: "flex-season" },
    { season_id: "flex-season" },
    { season_id: "flex-season" },
    { season_id: "unrelated-season" },
  ];

  it("counts confirmed league_teams for team format, not Flex players", () => {
    expect([...countCompetitionEntrantsBySeason("team", seasons, teamEntries, flexPlayers)])
      .toEqual([["team-season", 2], ["flex-season", 0]]);
  });

  it("counts active flex_players for Flex format, not team rows", () => {
    expect([...countCompetitionEntrantsBySeason("flex_singles", seasons, teamEntries, flexPlayers)])
      .toEqual([["team-season", 0], ["flex-season", 3]]);
  });
});

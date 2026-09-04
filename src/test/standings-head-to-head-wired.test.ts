import { describe, it, expect } from "vitest";
import {
  compareStandings,
  buildHeadToHeadIndex,
  type StandingRow,
  type HeadToHeadIndex,
  ORDERING_VERSION,
} from "@/lib/leagues/standings-order";

describe("S-Z29: Head-to-Head tie-breaker in standings ordering", () => {
  it("verifies ORDERING_VERSION matches contract", () => {
    expect(ORDERING_VERSION).toBe("v1-pts-gd-gs-h2h");
  });

  describe("buildHeadToHeadIndex", () => {
    it("builds pairwise points from completed fixtures", () => {
      const fixtures = [
        // Match 1: Alpha (home) 1 - 2 Zulu (away) -> Zulu gets 3 pts vs Alpha
        {
          home_team_id: "t-alpha",
          away_team_id: "t-zulu",
          home_score: 1,
          away_score: 2,
          status: "completed",
        },
        // Match 2: Zulu (home) 1 - 1 Bravo (away) -> 1 pt each
        {
          home_team_id: "t-zulu",
          away_team_id: "t-bravo",
          home_score: 1,
          away_score: 1,
          status: "completed",
        },
        // Match 3: Unplayed fixture -> ignored
        {
          home_team_id: "t-alpha",
          away_team_id: "t-bravo",
          home_score: null,
          away_score: null,
          status: "scheduled",
        },
      ];

      const h2h = buildHeadToHeadIndex(fixtures, 3, 1);

      expect(h2h["t-zulu"]["t-alpha"]).toBe(3);
      expect(h2h["t-alpha"]["t-zulu"]).toBe(0);
      expect(h2h["t-zulu"]["t-bravo"]).toBe(1);
      expect(h2h["t-bravo"]["t-zulu"]).toBe(1);
      expect(h2h["t-alpha"]["t-bravo"]).toBeUndefined();
    });
  });

  describe("compareStandings with Head-to-Head index", () => {
    it("NEGATIVE CONTROL: two teams level on points, GD and GS with an away win between them — stated rule and rendered order agree", () => {
      // Both teams finished with 10 pts, 12 GF, 6 GA (GD +6)
      const zulu: StandingRow = {
        team_id: "t-zulu",
        points: 10,
        goals_for: 12,
        goals_against: 6,
        name: "Zulu FC",
      };
      const alpha: StandingRow = {
        team_id: "t-alpha",
        points: 10,
        goals_for: 12,
        goals_against: 6,
        name: "Alpha United",
      };

      // Direct meeting: Alpha (home) 0 - 1 Zulu (away). Zulu won away!
      const fixtures = [
        {
          home_team_id: "t-alpha",
          away_team_id: "t-zulu",
          home_score: 0,
          away_score: 1,
          status: "completed",
        },
      ];
      const h2h = buildHeadToHeadIndex(fixtures);

      // 1. Without h2h index (the bug): Alphabetical sort places Alpha United first
      const uncalibratedOrder = [zulu, alpha].sort((a, b) => compareStandings(a, b));
      expect(uncalibratedOrder.map((t) => t.team_id)).toEqual(["t-alpha", "t-zulu"]);

      // 2. With wired h2h index (the fix): Zulu FC ranks first because of the away win
      const calibratedOrder = [zulu, alpha].sort((a, b) => compareStandings(a, b, h2h));
      expect(calibratedOrder.map((t) => t.team_id)).toEqual(["t-zulu", "t-alpha"]);

      // Invariant: permutation stability
      const reversedInput = [alpha, zulu].sort((a, b) => compareStandings(a, b, h2h));
      expect(reversedInput.map((t) => t.team_id)).toEqual(["t-zulu", "t-alpha"]);
    });

    it("falls through to alphabetical name tie-breaker when head-to-head is level", () => {
      const zulu: StandingRow = {
        team_id: "t-zulu",
        points: 10,
        goals_for: 12,
        goals_against: 6,
        name: "Zulu FC",
      };
      const alpha: StandingRow = {
        team_id: "t-alpha",
        points: 10,
        goals_for: 12,
        goals_against: 6,
        name: "Alpha United",
      };

      // 1-1 draw between them
      const fixtures = [
        {
          home_team_id: "t-alpha",
          away_team_id: "t-zulu",
          home_score: 1,
          away_score: 1,
          status: "completed",
        },
      ];
      const h2h = buildHeadToHeadIndex(fixtures);

      // Since H2H is dead level (1 pt each), name breaks tie (Alpha United < Zulu FC)
      const sorted = [zulu, alpha].sort((a, b) => compareStandings(a, b, h2h));
      expect(sorted.map((t) => t.team_id)).toEqual(["t-alpha", "t-zulu"]);
    });

    it("points, GD, and GS always take precedence over head-to-head", () => {
      // Zulu beat Alpha in head-to-head
      const h2h: HeadToHeadIndex = {
        "t-zulu": { "t-alpha": 3 },
        "t-alpha": { "t-zulu": 0 },
      };

      // Case 1: Alpha has more points (11 vs 10) -> Alpha must rank above Zulu
      const alphaPointsMore: StandingRow = {
        team_id: "t-alpha",
        points: 11,
        goals_for: 12,
        goals_against: 6,
        name: "Alpha United",
      };
      const zuluBase: StandingRow = {
        team_id: "t-zulu",
        points: 10,
        goals_for: 12,
        goals_against: 6,
        name: "Zulu FC",
      };
      expect([zuluBase, alphaPointsMore].sort((a, b) => compareStandings(a, b, h2h)).map((t) => t.team_id)).toEqual([
        "t-alpha",
        "t-zulu",
      ]);

      // Case 2: Equal points (10), Alpha has better GD (+8 vs +6) -> Alpha ranks above Zulu
      const alphaGdBetter: StandingRow = {
        team_id: "t-alpha",
        points: 10,
        goals_for: 14,
        goals_against: 6,
        name: "Alpha United",
      };
      expect([zuluBase, alphaGdBetter].sort((a, b) => compareStandings(a, b, h2h)).map((t) => t.team_id)).toEqual([
        "t-alpha",
        "t-zulu",
      ]);

      // Case 3: Equal points (10), equal GD (+6), Alpha has more goals scored (15 vs 12) -> Alpha ranks above Zulu
      const alphaGsBetter: StandingRow = {
        team_id: "t-alpha",
        points: 10,
        goals_for: 15,
        goals_against: 9,
        name: "Alpha United",
      };
      expect([zuluBase, alphaGsBetter].sort((a, b) => compareStandings(a, b, h2h)).map((t) => t.team_id)).toEqual([
        "t-alpha",
        "t-zulu",
      ]);
    });
  });
});

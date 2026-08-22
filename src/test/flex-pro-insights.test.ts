import { describe, it, expect } from "vitest";
import { deriveProTelemetry } from "@/lib/flex-pro-insights";

const UID = "me-uuid";

describe("deriveProTelemetry — honest Pro insights data", () => {
  it("defaults to the Glicko seed and a zero state when the player has no rows", () => {
    const t = deriveProTelemetry({ uid: UID, divisionId: null, mine: null, player: null, field: [] });
    expect(t).toEqual({
      played: 0,
      won: 0,
      lost: 0,
      honours: 0,
      rating: 1500,
      rd: 350,
      rank: null,
      fieldSize: 0,
    });
  });

  it("uses the real rating/RD (rounded) even before any match is played", () => {
    const t = deriveProTelemetry({
      uid: UID,
      divisionId: "d1",
      mine: null,
      player: { rating: 1487.6, rating_deviation: 122.3, division_id: "d1" },
      field: [],
    });
    expect(t.rating).toBe(1488);
    expect(t.rd).toBe(122);
    expect(t.played).toBe(0);
    expect(t.rank).toBeNull();
  });

  it("carries the real record and Honours from the standings row", () => {
    const t = deriveProTelemetry({
      uid: UID,
      divisionId: "d1",
      mine: { division_id: "d1", played: 7, won: 5, lost: 2, league_points: 21 },
      player: { rating: 1620, rating_deviation: 80 },
      field: [{ user_id: UID, league_points: 21 }],
    });
    expect(t.played).toBe(7);
    expect(t.won).toBe(5);
    expect(t.lost).toBe(2);
    expect(t.honours).toBe(21);
  });

  it("ranks by peers strictly ahead on Honours, excluding self and counting ties as level", () => {
    const field = [
      { user_id: "a", league_points: 30 }, // ahead
      { user_id: "b", league_points: 25 }, // ahead
      { user_id: UID, league_points: 21 }, // me
      { user_id: "c", league_points: 21 }, // tie — not "ahead"
      { user_id: "d", league_points: 10 }, // behind
    ];
    const t = deriveProTelemetry({
      uid: UID,
      divisionId: "d1",
      mine: { division_id: "d1", played: 7, won: 5, lost: 2, league_points: 21 },
      player: { rating: 1620, rating_deviation: 80 },
      field,
    });
    expect(t.rank).toBe(3); // 2 strictly ahead → rank 3
    expect(t.fieldSize).toBe(5);
  });

  it("leaves rank null when the viewer is not attached to a division", () => {
    const t = deriveProTelemetry({
      uid: UID,
      divisionId: null,
      mine: { division_id: null, played: 3, won: 1, lost: 2, league_points: 4 },
      player: { rating: 1500, rating_deviation: 200 },
      field: [],
    });
    expect(t.rank).toBeNull();
    expect(t.played).toBe(3);
  });

  it("puts the sole player in the division at rank 1", () => {
    const t = deriveProTelemetry({
      uid: UID,
      divisionId: "d1",
      mine: { division_id: "d1", played: 1, won: 1, lost: 0, league_points: 3 },
      player: { rating: 1512, rating_deviation: 300 },
      field: [{ user_id: UID, league_points: 3 }],
    });
    expect(t.rank).toBe(1);
    expect(t.fieldSize).toBe(1);
  });
});

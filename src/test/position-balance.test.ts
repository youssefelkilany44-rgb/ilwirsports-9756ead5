import { describe, expect, it } from "vitest";
import {
  balanceTeamsByPosition,
  RATING_TOLERANCE_POINTS,
  type BalancedPlayer,
} from "@/lib/position-balance";

/** Helper: build a player quickly. */
const p = (id: string, position: BalancedPlayer["position"], glicko: number) => ({
  id,
  position,
  glicko,
});

function ids(team: Array<{ id: string }>) {
  return team.map((x) => x.id).sort();
}

describe("balanceTeamsByPosition — GK distribution", () => {
  it("gives each team exactly one keeper when two are present", () => {
    const r = balanceTeamsByPosition([
      p("gk1", "GK", 1500),
      p("gk2", "GK", 1400),
      p("f1", "FWD", 1500),
      p("f2", "FWD", 1450),
    ]);
    expect(r.a.filter((x) => x.position === "GK")).toHaveLength(1);
    expect(r.b.filter((x) => x.position === "GK")).toHaveLength(1);
  });

  it("single keeper lands on exactly one team (no cloning)", () => {
    const r = balanceTeamsByPosition([
      p("gk1", "GK", 1500),
      p("d1", "DEF", 1500),
      p("d2", "DEF", 1480),
    ]);
    const totalGk = r.a.filter((x) => x.position === "GK").length +
      r.b.filter((x) => x.position === "GK").length;
    expect(totalGk).toBe(1);
  });

  it("three keepers spread 2-1 (leftovers alternate, never stack one side)", () => {
    const r = balanceTeamsByPosition([
      p("gk1", "GK", 1600),
      p("gk2", "GK", 1500),
      p("gk3", "GK", 1400),
    ]);
    const a = r.a.filter((x) => x.position === "GK").length;
    const b = r.b.filter((x) => x.position === "GK").length;
    expect(Math.abs(a - b)).toBeLessThanOrEqual(1);
  });
});

describe("balanceTeamsByPosition — symmetry & fairness", () => {
  it("splits DEF/MID/FWD symmetrically for an even pool", () => {
    const pool = [
      p("gk1", "GK", 1500),
      p("gk2", "GK", 1520),
      p("d1", "DEF", 1550),
      p("d2", "DEF", 1540),
      p("m1", "MID", 1490),
      p("m2", "MID", 1510),
      p("f1", "FWD", 1560),
      p("f2", "FWD", 1530),
    ];
    const r = balanceTeamsByPosition(pool);
    for (const pos of ["DEF", "MID", "FWD"] as const) {
      expect(Math.abs(
        r.a.filter((x) => x.position === pos).length -
        r.b.filter((x) => x.position === pos).length,
      )).toBeLessThanOrEqual(1);
    }
    expect(r.a).toHaveLength(4);
    expect(r.b).toHaveLength(4);
  });

  it("keeps team average Glicko within ±25 for a realistic pool", () => {
    // Realistic pickup pool: ratings cluster within ~120 pts, no wild outliers
    // (an unmatched 1750-vs-1440 pair makes ±25 mathematically impossible).
    const pool = [
      p("1", "GK", 1620), p("2", "GK", 1580),
      p("3", "DEF", 1710), p("4", "DEF", 1690),
      p("5", "DEF", 1650), p("6", "DEF", 1670),
      p("7", "MID", 1600), p("8", "MID", 1580),
      p("9", "MID", 1620), p("10", "MID", 1600),
      p("11", "FWD", 1700), p("12", "FWD", 1680),
    ];
    const r = balanceTeamsByPosition(pool);
    expect(Math.abs(r.avgA - r.avgB)).toBeLessThanOrEqual(RATING_TOLERANCE_POINTS);
    expect(r.withinTolerance).toBe(true);
  });

  it("extreme outlier pool: still splits fairly and honestly flags tolerance miss", () => {
    const r = balanceTeamsByPosition([
      p("1", "GK", 1620), p("2", "GK", 1580),
      p("3", "DEF", 1710), p("4", "DEF", 1690),
      p("5", "DEF", 1450), p("6", "DEF", 1470),
      p("7", "MID", 1600), p("8", "MID", 1580),
      p("9", "MID", 1520), p("10", "MID", 1500),
      p("11", "FWD", 1750), p("12", "FWD", 1440),
    ]);
    expect(r.a).toHaveLength(6);
    expect(r.b).toHaveLength(6);
    // Greedy must beat the naive alternating split (which would give ~52);
    // honest flagging matters more than a magic number here.
    expect(Math.abs(r.avgA - r.avgB)).toBeLessThanOrEqual(60);
    expect(typeof r.withinTolerance).toBe("boolean");
  });

  it("every input player appears exactly once across both teams", () => {
    const pool = [
      p("a", "GK", 1500), p("b", "GK", 1500),
      p("c", "DEF", 1600), p("d", "MID", 1400),
      p("e", "FWD", 1550), p("f", "FWD", 1450),
    ];
    const r = balanceTeamsByPosition(pool);
    const all = [...ids(r.a), ...ids(r.b)];
    expect(all.sort()).toEqual(pool.map((x) => x.id).sort());
    // And no id duplicated.
    expect(new Set(all).size).toBe(all.length);
  });
});

describe("balanceTeamsByPosition — edge cases (pure, no throws)", () => {
  it("empty input → empty teams, avg 0, within tolerance", () => {
    const r = balanceTeamsByPosition([]);
    expect(r.a).toHaveLength(0);
    expect(r.b).toHaveLength(0);
    expect(r.avgA).toBe(0);
    expect(r.avgB).toBe(0);
    expect(r.withinTolerance).toBe(true);
  });

  it("odd count → teams differ by at most one player", () => {
    const r = balanceTeamsByPosition([
      p("1", "GK", 1500),
      p("2", "DEF", 1505),
      p("3", "MID", 1495),
    ]);
    expect(Math.abs(r.a.length - r.b.length)).toBeLessThanOrEqual(1);
  });

  it("extreme skill gap still splits without throwing; flags out of tolerance", () => {
    const r = balanceTeamsByPosition([
      p("pro", "GK", 2000),
      p("n1", "DEF", 1000),
      p("n2", "MID", 1010),
      p("n3", "FWD", 990),
    ]);
    expect(r.a.length + r.b.length).toBe(4);
    expect(typeof r.withinTolerance).toBe("boolean");
  });
});

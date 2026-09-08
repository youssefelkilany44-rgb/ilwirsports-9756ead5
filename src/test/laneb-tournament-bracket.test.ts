/**
 * LANE B — bracket determinism: seeded, same input → same output.
 */
import { describe, it, expect } from "vitest";
import {
  seededShuffle,
  hashSeed,
  generateSingleElim,
  generateRoundRobin,
  knockoutWinner,
  groupStandings,
  type SeedEntry,
} from "@/lib/tournament-bracket";

const entrants = (n: number): SeedEntry[] =>
  Array.from({ length: n }, (_, i) => ({ id: `t${i + 1}`, name: `Team ${i + 1}` }));

describe("seeded determinism", () => {
  it("same seed + same input → identical shuffle, twice", () => {
    const a = seededShuffle(entrants(8), "raya-cup-2026");
    const b = seededShuffle(entrants(8), "raya-cup-2026");
    expect(a.map((e) => e.id)).toEqual(b.map((e) => e.id));
  });
  it("different seeds diverge (negative control: the seed matters)", () => {
    const a = seededShuffle(entrants(8), "seed-a")
      .map((e) => e.id)
      .join(",");
    const b = seededShuffle(entrants(8), "seed-b")
      .map((e) => e.id)
      .join(",");
    expect(a).not.toBe(b);
  });
  it("hashSeed is stable", () => {
    expect(hashSeed("abc")).toBe(hashSeed("abc"));
  });
});

describe("single elimination", () => {
  it("8 entrants → 7 matches across 3 rounds, deterministic", () => {
    const a = generateSingleElim(entrants(8), { seed: "s1" });
    const b = generateSingleElim(entrants(8), { seed: "s1" });
    expect(a.matches).toHaveLength(7);
    expect(a.rounds).toBe(3);
    expect(a).toEqual(b);
  });
  it("6 entrants → byes for top seeds, still deterministic", () => {
    const a = generateSingleElim(entrants(6), { seed: "s2" });
    expect(a.matches.filter((m) => m.bye)).toHaveLength(2);
    const b = generateSingleElim(entrants(6), { seed: "s2" });
    expect(a).toEqual(b);
  });
  it("bye advances the present entrant without a result", () => {
    const bracket = generateSingleElim(entrants(6), { seed: "s2" });
    const bye = bracket.matches.find((m) => m.bye)!;
    expect(knockoutWinner(bye, undefined)).toBe(bye.home_id ?? bye.away_id);
  });
  it("knockout draws are impossible — null winner", () => {
    const bracket = generateSingleElim(entrants(4), { seed: "s3" });
    const m = bracket.matches[0];
    expect(knockoutWinner(m, { match_id: m.id, home_score: 2, away_score: 2 })).toBeNull();
    expect(knockoutWinner(m, { match_id: m.id, home_score: 3, away_score: 1 })).toBe(m.home_id);
  });
  it("third-place playoff is opt-in", () => {
    expect(
      generateSingleElim(entrants(4), { seed: "s", thirdPlace: true }).thirdPlace,
    ).not.toBeNull();
    expect(generateSingleElim(entrants(4), { seed: "s" }).thirdPlace).toBeNull();
  });
  it("refuses fewer than 2 entrants", () => {
    expect(() => generateSingleElim(entrants(1), { seed: "s" })).toThrow();
  });
});

describe("round robin", () => {
  it("4 entrants → 6 fixtures, every pair meets once, deterministic", () => {
    const a = generateRoundRobin(entrants(4), { seed: "rr" });
    const b = generateRoundRobin(entrants(4), { seed: "rr" });
    expect(a).toHaveLength(6);
    expect(a).toEqual(b);
    const pairs = new Set(a.map((f) => [f.home_id, f.away_id].sort().join("v")));
    expect(pairs.size).toBe(6);
  });
  it("odd counts skip byes without emitting null fixtures", () => {
    const f = generateRoundRobin(entrants(5), { seed: "rr5" });
    expect(f).toHaveLength(10);
    expect(f.every((x) => x.home_id && x.away_id)).toBe(true);
  });
  it("home-and-away doubles the legs with reversed ties", () => {
    const f = generateRoundRobin(entrants(4), { seed: "rr", homeAndAway: true });
    expect(f).toHaveLength(12);
  });
});

describe("group standings", () => {
  it("3-1-0 scoring with deterministic seed-order tiebreak", () => {
    const ids = ["t1", "t2", "t3", "t4"];
    const fixtures = generateRoundRobin(entrants(4), { seed: "g" });
    const byPair = new Map(
      fixtures.map((f) => [[f.home_id, f.away_id].sort().join("v"), f] as const),
    );
    const results = [...byPair.values()].map((f) => ({
      match_id: f.id,
      home_score: 1,
      away_score: 1,
    }));
    const table = groupStandings(ids, fixtures, results, ["t3", "t1", "t2", "t4"]);
    expect(table.every((r) => r.points === 3)).toBe(true);
    expect(table.map((r) => r.entrant_id)).toEqual(["t3", "t1", "t2", "t4"]);
  });
});

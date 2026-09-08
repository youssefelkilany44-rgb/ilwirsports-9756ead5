/**
 * WORKER B (W3) — tournament bracket runtime: deterministic preview, paid-rail
 * guard, capacity precheck.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  orderTeamsForDraw,
  previewDraw,
  previewGroupTable,
} from "@/lib/tournament-bracket-runtime";

const TEAMS = [
  { id: "t1", name: "A", seed: 1 },
  { id: "t2", name: "B", seed: 2 },
  { id: "t3", name: "C", seed: 3 },
  { id: "t4", name: "D", seed: 4 },
  { id: "t5", name: "E", seed: 5 },
];

describe("previewDraw — deterministic, no randomness", () => {
  it("same input twice → same draw", () => {
    const a = previewDraw("trn-1", "single_elim", TEAMS);
    const b = previewDraw("trn-1", "single_elim", TEAMS);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
  it("input order does not matter (normalized to seed, id)", () => {
    const shuffled = [TEAMS[4]!, TEAMS[2]!, TEAMS[0]!, TEAMS[3]!, TEAMS[1]!];
    const a = previewDraw("trn-1", "single_elim", TEAMS);
    const c = previewDraw("trn-1", "single_elim", shuffled);
    expect(JSON.stringify(a)).toBe(JSON.stringify(c));
  });
  it("5 teams → 8 slots with 3 byes, all owned by top seeds", () => {
    const p = previewDraw("trn-1", "single_elim", TEAMS);
    if (p.kind !== "single_elim") throw new Error("wrong kind");
    expect(p.bracket.rounds).toBe(3);
    expect(p.byes).toHaveLength(3);
    expect(p.drawOrder).toEqual(["t1", "t2", "t3", "t4", "t5"]);
    // Every bye pairs a present top seed against an empty slot.
    for (const id of p.byes) {
      const m = p.bracket.matches.find((x) => x.id === id)!;
      expect(m.bye).toBe(true);
      expect([m.home_id, m.away_id].filter(Boolean)).toHaveLength(1);
    }
  });
  it("round robin preview is deterministic with stable rounds", () => {
    const a = previewDraw("trn-1", "round_robin", TEAMS.slice(0, 4));
    const b = previewDraw("trn-1", "round_robin", [...TEAMS.slice(0, 4)].reverse());
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    if (a.kind !== "round_robin") throw new Error("wrong kind");
    expect(a.rounds).toBe(3);
    expect(a.fixtures).toHaveLength(6);
  });
  it("empty table starts level, ordered by seed", () => {
    const p = previewDraw("trn-1", "round_robin", TEAMS.slice(0, 4));
    if (p.kind !== "round_robin") throw new Error("wrong kind");
    const table = previewGroupTable(TEAMS.slice(0, 4), p.fixtures);
    expect(table.map((r) => r.entrant_id)).toEqual(["t1", "t2", "t3", "t4"]);
    expect(table.every((r) => r.points === 0 && r.played === 0)).toBe(true);
  });
  it("refuses fewer than 2 teams", () => {
    expect(() => previewDraw("trn-1", "single_elim", TEAMS.slice(0, 1))).toThrow(
      "at least 2",
    );
  });
  it("orderTeamsForDraw breaks seed ties by id", () => {
    const tied = [
      { id: "b", name: "B", seed: 1 },
      { id: "a", name: "A", seed: 1 },
    ];
    expect(orderTeamsForDraw(tied).map((t) => t.id)).toEqual(["a", "b"]);
  });
});

describe("paid rail + capacity (structural ratchets)", () => {
  const fns = readFileSync("src/lib/tournaments.functions.ts", "utf8");
  it("legacy free registerTeam refuses paid tournaments", () => {
    expect(fns).toMatch(/USE_PAID_TOURNAMENT_RAIL_MESSAGE/);
    expect(fns).toMatch(/fee_cents/);
  });
  const regs = readFileSync("src/lib/tournament-registrations.functions.ts", "utf8");
  it("paid registration checks capacity before creating the team", () => {
    expect(regs).toMatch(/tournament_full/);
    expect(regs.indexOf("tournament_full")).toBeLessThan(
      regs.indexOf("Create the team (captain = current user)"),
    );
  });
  const rt = readFileSync("src/lib/tournament-bracket-runtime.functions.ts", "utf8");
  it("preview performs no writes", () => {
    expect(rt).not.toMatch(/\.insert\(|\.update\(|\.delete\(|\.upsert\(/);
  });
  it("preview rejects unknown formats fail-closed", () => {
    expect(rt).toMatch(/unknown_format/);
  });
  it("no nondeterminism anywhere in the new tournament runtime", () => {
    for (const f of [
      "src/lib/tournament-bracket-runtime.ts",
      "src/lib/tournament-bracket-runtime.functions.ts",
    ]) {
      const s = readFileSync(f, "utf8");
      expect(s).not.toMatch(/Math\.random/);
      expect(s).not.toMatch(/Date\.now\(\)/);
    }
    // And the generated-bracket path stays random-free too.
    expect(fns).not.toMatch(/Math\.random/);
  });
});

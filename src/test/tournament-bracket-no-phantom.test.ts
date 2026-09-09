import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { knockoutWinner } from "@/lib/tournament-bracket";

/**
 * LANE D — generateBracket must never insert an all-null first-round row.
 *
 * With adjacent seeding, 5- and 6-team single-elim draws pad two trailing
 * nulls into one (null, null) pair. That row is unplayable and
 * uncompletable (knockoutWinner refuses empty slots, pinned below), so it
 * would sit pending forever: the pending-count gate in updateMatchScore
 * could never reach zero and the tournament could never complete or crown
 * a champion. The fix skips the phantom insert; this test pins the guard
 * and the fail-closed refusal it relies on.
 */
const fnsSrc = readFileSync("src/lib/tournaments.functions.ts", "utf8");

describe("tournament bracket — no phantom first-round rows", () => {
  it("skips all-null first-round pairings in the single_elim branch", () => {
    expect(fnsSrc).toMatch(/round === 1 && !home && !away/);
  });

  it("scopes the skip to round 1 so later skeleton rounds still insert", () => {
    const guardLine = fnsSrc
      .split("\n")
      .find((l) => l.includes("!home && !away"));
    expect(guardLine).toBeDefined();
    expect(guardLine!).toContain("round === 1");
  });

  it("keeps single-sided (bye) pairs: only the all-null pair is skipped", () => {
    // A bye is home XOR away null; the guard requires BOTH null.
    const guardLine = fnsSrc
      .split("\n")
      .find((l) => l.includes("!home && !away"));
    expect(guardLine).toBeDefined();
    expect(guardLine!).toContain("!home && !away");
    expect(guardLine!).not.toMatch(/!\s*home\s*\|\|/);
  });

  it("fail-closed advancement still refuses empty slots (phantom could never complete)", () => {
    expect(
      knockoutWinner(
        { id: "r1-m4", round: 1, position: 3, home_id: null, away_id: null, bye: false },
        { match_id: "r1-m4", home_score: 1, away_score: 0 },
      ),
    ).toBeNull();
  });

  it("bye advancement still resolves the present side (single-sided rows stay completable)", () => {
    expect(
      knockoutWinner(
        { id: "r1-m3", round: 1, position: 2, home_id: "t5", away_id: null, bye: true },
        { match_id: "r1-m3", home_score: 1, away_score: 0 },
      ),
    ).toBe("t5");
  });
});

/**
 * Regression — `advanceKnockoutWinner` must not double-fill the next match.
 *
 * Two writers place the winner into the next match:
 *
 *  1. the trigger `tournament_match_advance_winner` (20260823151000:41-56), which
 *     fires on the match UPDATE and claims the HOME slot if it is free and the
 *     winner is not already the away side, otherwise the AWAY slot; and
 *  2. this app function, which placed by SLOT PARITY (even slot → home, odd →
 *     away).
 *
 * They disagree. When the odd-slot feeder finishes first the trigger puts the
 * winner in `home`, and parity then also writes it to `away` — the same team
 * occupying BOTH slots of the next match, which is exactly the double-fill
 * 20260823151000 set out to fix. It became newly reachable via
 * `resolveTournamentMatchDispute`, which shares this path.
 *
 * The app write is now gated on the winner not already being placed.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const src = readFileSync(resolve(process.cwd(), "src/lib/tournaments.functions.ts"), "utf8");

const advanceFn = (() => {
  const start = src.indexOf("async function advanceKnockoutWinner");
  expect(start).toBeGreaterThan(-1);
  const end = src.indexOf("async function completeTournamentIfDone", start);
  expect(end).toBeGreaterThan(start);
  return src.slice(start, end);
})();

describe("advanceKnockoutWinner › one writer for the next slot", () => {
  it("reads both slots of the next match, not just its id", () => {
    expect(advanceFn).toMatch(/select\("id, home_team_id, away_team_id"\)/);
  });

  it("skips the write when the winner is already in either slot", () => {
    expect(advanceFn).toContain("alreadyPlaced");
    expect(advanceFn).toMatch(/home_team_id === winnerTeamId/);
    expect(advanceFn).toMatch(/away_team_id === winnerTeamId/);
    expect(advanceFn).toMatch(/if \(!alreadyPlaced\)/);
  });

  it("still writes by slot parity when the trigger did not place the winner", () => {
    // The parity fallback must survive: it keeps progression working where the
    // trigger is absent, it just must not fight it.
    expect(advanceFn).toMatch(/\(match\.bracket_slot \?\? 0\) % 2 === 0/);
    expect(advanceFn).toContain("progression_failed");
  });

  it("checks placement BEFORE issuing the update", () => {
    const guardAt = advanceFn.indexOf("if (!alreadyPlaced)");
    const updateAt = advanceFn.indexOf(".update(nextPatch)");
    expect(guardAt).toBeGreaterThan(-1);
    expect(updateAt).toBeGreaterThan(-1);
    expect(guardAt).toBeLessThan(updateAt);
  });
});

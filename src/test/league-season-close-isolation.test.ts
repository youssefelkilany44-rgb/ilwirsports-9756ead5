import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const closeSource = readFileSync("src/lib/leagues.functions.ts", "utf8");
const gateSource = readFileSync("src/lib/leagues/season-close-gate.ts", "utf8");
const engineStart = closeSource.indexOf("export async function runLeagueSeasonClose(");
const engineEnd = closeSource.indexOf("/* --- getMyLeagueRegistration", engineStart);
const engine = closeSource.slice(engineStart, engineEnd);

describe("R028-16 team season-close isolation", () => {
  it("keeps replay read-only and pauses before the first close write", () => {
    const alreadyClosed = engine.indexOf("alreadyClosed: true");
    const readinessPause = engine.indexOf("if (!gate.ok) throw new Error(LEAGUE_SEASON_CLOSE_DISABLED_MESSAGE)");
    const isolation = engine.indexOf("throwTeamClosePaused();");
    const auditWrite = engine.indexOf("await writeSeasonCloseOverrideAudit");
    const firstInsert = engine.indexOf(".insert(", isolation);
    const firstUpdate = engine.indexOf(".update(", isolation);

    expect(alreadyClosed).toBeGreaterThan(-1);
    expect(readinessPause).toBeGreaterThan(alreadyClosed);
    expect(isolation).toBeGreaterThan(readinessPause);
    expect(auditWrite).toBeGreaterThan(isolation);
    expect(firstInsert).toBeGreaterThan(isolation);
    expect(firstUpdate).toBeGreaterThan(isolation);
  });

  it("retains the candidate's versioned ranking and ambiguity guards", () => {
    const isolation = engine.indexOf("throwTeamClosePaused();");

    expect(engine).toContain("compareStandings(a, b, h2h)");
    expect(engine).toContain("The season tie-break does not give a consistent ranking");
    expect(engine).toContain("ORDERING_VERSION_V2");
    expect(engine).toContain("staff_decision_required");
    expect(engine.indexOf("const version = season.tiebreak_version")).toBeLessThan(isolation);
  });

  it("returns an actionable no-write message", () => {
    expect(gateSource).toContain("export const LEAGUE_SEASON_CLOSE_DISABLED_MESSAGE =");
    expect(gateSource).toContain("No new changes were made");
    expect(gateSource).toContain("Contact ILWIR staff");
  });
});
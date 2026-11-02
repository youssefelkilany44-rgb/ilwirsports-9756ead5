import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  evaluateSeasonCloseGate,
  SEASON_CLOSE_OVERRIDE_MIN_REASON,
} from "@/lib/leagues/season-close-gate";
import type { SeasonCloseReadiness } from "@/lib/season-close-readiness.functions";

/**
 * C3-E — staff override of a disputed season close.
 *
 * Before this change the only override lived in the browser: a prompt asked for
 * the season NAME, then an audit row was written AFTER the close and a failed
 * write was swallowed. The server accepted a close with no readiness check at all.
 *
 * The rule now lives on the canonical close path, for both engines:
 *   - a clean season closes with no override;
 *   - a season blocked by DISPUTES closes only with a staff override carrying a
 *     reason of at least 8 characters, and the override is audited before the close;
 *   - blockers that change the table (unplayed matches, unsigned results, unpaid
 *     teams, no matches, end date not passed) are never overridable.
 */

const READY: SeasonCloseReadiness = {
  unplayedFixtures: 0,
  flexUnplayed: 0,
  flexDisputed: 0,
  disputedSheets: [],
  playedWithoutConfirmedSheet: 0,
  unpaidTeams: 0,
  endsAt: "2026-10-01T00:00:00.000Z",
  endDatePassed: true,
  hasMatches: true,
  isReady: true,
};

function withReadiness(patch: Partial<SeasonCloseReadiness>): SeasonCloseReadiness {
  return { ...READY, ...patch };
}

describe("C3-E season-close gate: clean seasons", () => {
  it("closes a ready season with no override", () => {
    expect(evaluateSeasonCloseGate(READY)).toEqual({ ok: true, overriddenDisputes: 0 });
  });

  it("ignores an override on a ready season: nothing is overridden, nothing is audited", () => {
    expect(evaluateSeasonCloseGate(READY, { reason: "not needed here" })).toEqual({
      ok: true,
      overriddenDisputes: 0,
    });
  });
});

describe("C3-E season-close gate: disputes can be overridden by staff with a reason", () => {
  it("refuses a disputed season without an override", () => {
    const gate = evaluateSeasonCloseGate(withReadiness({ flexDisputed: 2, isReady: false }));
    expect(gate).toMatchObject({ ok: false, code: "SEASON_NOT_READY" });
    if (!gate.ok) expect(gate.message).toContain("2 disputed result(s)");
  });

  it("counts disputed team sheets as disputes too", () => {
    const gate = evaluateSeasonCloseGate(
      withReadiness({ disputedSheets: [{ fixture_id: "f1", round: 1, note: "score wrong" }], isReady: false }),
    );
    expect(gate).toMatchObject({ ok: false, code: "SEASON_NOT_READY" });
  });

  it("refuses an override whose reason is shorter than the minimum", () => {
    expect(SEASON_CLOSE_OVERRIDE_MIN_REASON).toBe(8);
    const gate = evaluateSeasonCloseGate(withReadiness({ flexDisputed: 1, isReady: false }), { reason: "1234567" });
    expect(gate).toMatchObject({ ok: false, code: "OVERRIDE_REASON_REQUIRED" });
  });

  it("measures the reason after trimming, so padding cannot satisfy the minimum", () => {
    const gate = evaluateSeasonCloseGate(withReadiness({ flexDisputed: 1, isReady: false }), { reason: "   short   " });
    expect(gate).toMatchObject({ ok: false, code: "OVERRIDE_REASON_REQUIRED" });
  });

  it("accepts an 8-character reason and reports how many disputes it lifts", () => {
    const gate = evaluateSeasonCloseGate(
      withReadiness({ flexDisputed: 2, disputedSheets: [{ fixture_id: "f1", round: 1, note: null }], isReady: false }),
      { reason: "12345678" },
    );
    expect(gate).toEqual({ ok: true, overriddenDisputes: 3 });
  });
});

describe("C3-E season-close gate: table-changing blockers are never overridable", () => {
  const hard: Array<[string, Partial<SeasonCloseReadiness>]> = [
    ["unplayed fixtures", { unplayedFixtures: 1 }],
    ["unfinished flex matches", { flexUnplayed: 1 }],
    ["played matches without both sign-offs", { playedWithoutConfirmedSheet: 1 }],
    ["unpaid teams", { unpaidTeams: 1 }],
    ["no matches at all", { hasMatches: false }],
    ["end date not yet passed", { endDatePassed: false }],
  ];
  for (const [label, patch] of hard) {
    it(`refuses ${label} even with a valid override`, () => {
      const gate = evaluateSeasonCloseGate(withReadiness({ ...patch, isReady: false }), {
        reason: "a perfectly good reason",
      });
      expect(gate).toMatchObject({ ok: false, code: "SEASON_NOT_READY" });
    });
  }

  it("names the hard blocker first when a dispute is also open", () => {
    const gate = evaluateSeasonCloseGate(withReadiness({ unplayedFixtures: 3, flexDisputed: 1, isReady: false }), {
      reason: "a perfectly good reason",
    });
    expect(gate).toMatchObject({ ok: false, code: "SEASON_NOT_READY" });
    if (!gate.ok) expect(gate.message).toContain("3 unplayed fixture(s)");
  });
});

describe("C3-E season-close gate: Flex keeps its gate and team close stays isolated", () => {
  const read = (rel: string) => readFileSync(path.resolve(process.cwd(), rel), "utf8");

  it("runFlexSeasonClose gates and audits before writing", () => {
    const src = read("src/lib/flex-leagues.functions.ts");
    const start = src.indexOf("export async function runFlexSeasonClose(");
    const body = src.slice(start, src.indexOf("\n}\n", start));
    expect(body).toContain("evaluateSeasonCloseGate(");
    expect(body).toContain("writeSeasonCloseOverrideAudit(");
    const gateAt = body.indexOf("evaluateSeasonCloseGate(");
    const auditAt = body.indexOf("writeSeasonCloseOverrideAudit(");
    const firstWriteAt = [".insert(", ".update("]
      .map((needle) => body.indexOf(needle))
      .filter((at) => at > -1)
      .reduce((min, at) => Math.min(min, at), Number.POSITIVE_INFINITY);
    expect(gateAt).toBeLessThan(auditAt);
    expect(auditAt).toBeLessThan(firstWriteAt);
  });

  it("team close refuses before any non-idempotent write until its atomic RPC exists", () => {
    const src = read("src/lib/leagues.functions.ts");
    const start = src.indexOf("export async function runLeagueSeasonClose(");
    const end = src.indexOf("/* --- getMyLeagueRegistration", start);
    const body = src.slice(start, end);
    expect(body).toContain("alreadyClosed: true");
    const pauseAt = body.indexOf("throwTeamClosePaused();");
    const auditAt = body.indexOf("await writeSeasonCloseOverrideAudit");
    expect(pauseAt).toBeGreaterThan(body.indexOf("alreadyClosed: true"));
    expect(auditAt).toBeGreaterThan(pauseAt);
    expect(body.indexOf(".insert(", pauseAt)).toBeGreaterThan(pauseAt);
    expect(body.indexOf(".update(", pauseAt)).toBeGreaterThan(pauseAt);
  });

  it("the audit writer throws when the audit row cannot be written, so the close never runs unaudited", () => {
    const src = read("src/lib/leagues/season-close-override.server.ts");
    expect(src).toContain("admin_audit_log");
    expect(src).toMatch(/if \(error\) throw new Error\(/);
    expect(src).not.toMatch(/console\.warn/);
  });

  it("an override is refused unless the caller holds a competition staff role", () => {
    const src = read("src/lib/leagues/season-close-override.server.ts");
    expect(src).toMatch(/export async function assertSeasonCloseOverrideStaff/);
    expect(src).toContain("hasCompetitionRole(");
    expect(read("src/lib/competition-roles.ts")).toContain('"tournament_manager"');
  });

  it("the client helper no longer writes its own audit row after the close", () => {
    const src = read("src/lib/season-close-readiness.functions.ts");
    expect(src).not.toMatch(/auditOverrideFn\(/);
  });
});

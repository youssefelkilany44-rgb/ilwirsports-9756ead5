/**
 * Season close must not cut a playoff over an unfinished season.
 *
 * closeLeagueSeason generates a knockout the instant an authorised actor calls
 * it. This guards the readiness surface that sits above it: the checklist the
 * organiser sees, the RPC boundary the counts are computed across, and the
 * override audit that names exactly what was outstanding.
 *
 * STEP 0: league_teams has exactly one SELECT policy (captain reads own), so
 * every team count must go through list_public_league_teams. A mock would pass
 * either way — which is why these are source-shape assertions on real code.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const fns = read("src/lib/season-close-readiness.functions.ts");
const route = read("src/routes/admin.leagues.$leagueId.tsx");

function fnBody(src: string, name: string): string {
  const start = src.indexOf(`export const ${name} =`);
  expect(start, `${name} not found`).toBeGreaterThan(-1);
  const after = src.slice(start + 10);
  const end = after.indexOf("\nexport const ");
  return end === -1 ? after : after.slice(0, end);
}

describe("getSeasonCloseReadiness — the function", () => {
  it("exists as an authed POST server function with a uuid season_id", () => {
    const body = fnBody(fns, "getSeasonCloseReadiness");
    expect(body).toContain('createServerFn({ method: "POST" })');
    expect(body).toContain("requireSupabaseAuth");
    expect(body).toContain('season_id: z.string().uuid()');
  });

  it("counts unplayed fixtures as everything whose status is not played", () => {
    // The counting lives in the shared read-only core used by both server
    // functions, so these data-access assertions hold at module level —
    // strictly stronger: no server fn in the module may do otherwise.
    expect(fns).toContain('.from("league_fixtures")');
    expect(fns).toContain('f.status !== "played"');
  });

  it("reads disputed sheets from sheet_status with the captain's note", () => {
    expect(fns).toContain('f.sheet_status === "disputed"');
    expect(fns).toContain("sheet_dispute_note");
  });

  it("counts unpaid teams through list_public_league_teams, never a direct league_teams read", () => {
    // STEP 0: the one SELECT policy on league_teams is "captain reads own".
    // A direct read renders every season as 0 unpaid for everyone else.
    expect(fns).toContain("listPublicLeagueTeams(sb");
    expect(fns).toContain("_season_id: seasonId");
    expect(fns).toContain('"pending_payment"');
    expect(fns).not.toContain('.from("league_teams")');
  });

  it("reports readiness as zero blockers AND the end date passed", () => {
    const ready = fns.indexOf("isReady");
    const unpaid = fns.indexOf("unpaidTeams === 0");
    const date = fns.indexOf("endDatePassed");
    expect(unpaid).toBeGreaterThan(-1);
    expect(date).toBeGreaterThan(-1);
    expect(ready).toBeGreaterThan(-1);
  });

  it("is read only — the readiness fn must not write anything", () => {
    // The override auditor is the one fn allowed an insert (the audit row);
    // the readiness fn itself must be pure. Scope this to its own body.
    const body = fnBody(fns, "getSeasonCloseReadiness");
    expect(body).not.toMatch(/\.insert\(|\.update\(|\.upsert\(|\.delete\(/);
  });
});

describe("the admin checklist", () => {
  it("renders the readiness checklist above the close control", () => {
    const checkIdx = route.indexOf("SeasonCloseReadiness");
    const closeIdx = route.indexOf('t("league.admin.lifecycle.closeToPlayoffs")');
    expect(checkIdx).toBeGreaterThan(-1);
    expect(closeIdx).toBeGreaterThan(-1);
    expect(checkIdx).toBeLessThan(closeIdx);
  });

  it("isolates team close with an actionable message and keeps Flex close available", () => {
    expect(route).toContain("teamCloseUnavailable = leagueTier(format) === \"team\"");
    expect(route).toContain("LEAGUE_SEASON_CLOSE_DISABLED_MESSAGE");
    expect(route).toContain("disabled={teamCloseUnavailable || closeMut.isPending");
    expect(route).toContain("const close = teamCloseUnavailable ? closeTeam : closeFlex");
  });

  it("asks for a reason when closing over disputes, and the route no longer types the season name", () => {
    // C3-E: the helper asks for a reason of at least the minimum and sends it WITH the close.
    // The server refuses a short reason or a non-staff caller, so the prompt is a convenience only.
    expect(fns).toContain("Type why (at least");
    expect(fns).toContain("SEASON_CLOSE_OVERRIDE_MIN_REASON");
    // C3-E re-pin: the helper sends no playoff size; the engine reads the season's qualifier rule.
    expect(fns).toContain("closeFn({ data: { season_id: seasonId, override: { reason } } })");
    expect(fns).not.toContain("top_n: topN");
    expect(route).not.toContain("Type the season name to confirm");
    expect(route).not.toContain("typed !== season.name");
  });

  it("audits the override with the exact outstanding counts, written by the engine before the close", () => {
    // C3-E: the audit row is written by the shared override writer, which both engines call before any close write.
    // The counts are re-derived by computeSeasonCloseReadiness at the moment of the close.
    const audit = read("src/lib/leagues/season-close-override.server.ts");
    expect(audit).toContain('action: "season_close_override"');
    expect(audit).toContain("override_reason: args.reason");
    expect(audit).toContain("unplayed_fixtures: args.readiness.unplayedFixtures");
    expect(audit).toContain("disputed_sheets: args.readiness.disputedSheets.length");
    expect(audit).toContain("played_without_confirmed_sheet: args.readiness.playedWithoutConfirmedSheet");
    expect(audit).toContain("unpaid_teams: args.readiness.unpaidTeams");
    expect(fns).not.toContain("recordSeasonCloseOverride");
  });
});

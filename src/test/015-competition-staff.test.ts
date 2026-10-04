/**
 * Spec 015 T073 / FR-H02+FR-H03 — competition staff controls.
 *
 * - Sign-off gate: organizer-entered scores land as unsigned drafts and the
 *   standings recompute counts only signed-off (or legacy) sheets — proven
 *   on PGlite by scripts/verify-team-sheet-standings-gate-migration.cjs.
 *   These pins hold the TS half of the contract.
 * - Staff surface: void / auto-confirm / postpone-decide / notify exposed on
 *   the admin league page (confirm-gated) plus a two-step audited MCP tool.
 *   Non-staff are denied at every layer.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const MIGRATION = read("supabase/migrations/20261003108500_team_sheet_standings_gate.sql");
const LEAGUES = read("src/lib/leagues.functions.ts");
const POSTPONE = read("src/lib/league-postponement.functions.ts");
const ADMIN_PAGE = read("src/routes/admin.leagues.$leagueId.tsx");
const MCP = read("src/lib/mcp/tools/competition-staff-action.ts");
const INDEX = read("src/lib/mcp/index.ts");

function bodyOf(source: string, startMarker: string, endMarker: string): string {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + startMarker.length);
  expect(start, `missing ${startMarker}`).toBeGreaterThanOrEqual(0);
  expect(end, `missing ${endMarker}`).toBeGreaterThan(start);
  return source.slice(start, end);
}

describe("T073 sign-off gate — unsigned sheets never reach the table", () => {
  it("enterResult resets every edit to an unsigned draft", () => {
    const fn = bodyOf(LEAGUES, "export const enterResult", "export const scheduleFixtureAsSession");
    expect(fn).toContain('sheet_status: "draft"');
    expect(fn).toContain("home_sheet_confirmed_at: null");
    expect(fn).toContain("away_sheet_confirmed_at: null");
  });

  it("the recompute migration gates every played predicate on a signed sheet", () => {
    expect(MIGRATION).toContain("COALESCE(f.sheet_status,'confirmed')='confirmed'");
    // No schema destruction; the only DELETE is the scoped standings rebuild
    // inherited verbatim from the original function.
    expect(MIGRATION).not.toMatch(/DROP TABLE|DROP COLUMN|ALTER TABLE[^;]*DROP/);
    expect(MIGRATION).toContain("DELETE FROM public.league_standings WHERE season_id = _season_id");
    // T094: the season-wide recompute is service_role only. It is fired by the
    // SECURITY DEFINER trigger and never called from the client, so
    // `authenticated` EXECUTE was an unnecessary season-wide-recompute surface.
    expect(MIGRATION).toContain(
      "REVOKE ALL ON FUNCTION public.recompute_league_standings(uuid) FROM PUBLIC, anon, authenticated",
    );
    expect(MIGRATION).toContain(
      "GRANT EXECUTE ON FUNCTION public.recompute_league_standings(uuid) TO service_role",
    );
  });

  it("organizer-only results stay out of the standings until signed", () => {
    // enterResult stamps played + draft; the gated recompute excludes drafts.
    // The PGlite harness proves the exclusion; this pins the two halves agree.
    expect(LEAGUES).toContain("status: \"played\"");
    expect(MIGRATION).toContain("WHEN COALESCE(f.sheet_status,'confirmed')<>'confirmed' THEN 0");
  });
});

describe("T073 auto-confirm stale sheets — staff recovery, disputed untouched", () => {
  const fn = bodyOf(LEAGUES, "export const autoConfirmStaleMatchSheets", "export const scheduleFixtureAsSession");

  it("is organizer-or-admin gated with a bounded threshold", () => {
    expect(fn).toContain("organizerOfSeason");
    expect(fn).toContain('has_role",');
    expect(fn).toContain("older_than_hours");
    expect(fn).toContain(".default(48)");
  });

  it("flips only stale pending_confirm sheets, conditionally and audited", () => {
    expect(fn).toContain('.eq("sheet_status", "pending_confirm")');
    expect(fn).toContain("sheet_submitted_at");
    expect(fn).not.toContain("disputed");
    expect(fn).toContain(".eq(\"sheet_status\", \"pending_confirm\")\n");
    expect(fn).toContain("league.sheets_auto_confirmed");
  });
});

describe("T073 admin league page exposes all six staff controls", () => {
  it("mounts the staff section with void, auto-confirm, postpone queue and notify", () => {
    expect(ADMIN_PAGE).toContain("SeasonStaffControls");
    expect(ADMIN_PAGE).toContain("voidFixture");
    expect(ADMIN_PAGE).toContain("autoConfirmStaleMatchSheets");
    expect(ADMIN_PAGE).toContain("listPostponementRequests");
    expect(ADMIN_PAGE).toContain("decidePostponement");
    expect(ADMIN_PAGE).toContain("notifySeasonCaptains");
    // Close season was already here; the section completes the set.
    expect(ADMIN_PAGE).toContain("Close → playoffs");
  });

  it("destructive controls are confirm-gated with honest copy", () => {
    expect(ADMIN_PAGE).toContain("window.confirm");
    expect(ADMIN_PAGE).toContain("Disputed sheets are never touched");
    expect(ADMIN_PAGE).toContain("Fixture ID to void (cancel)");
  });

  it("notify targets confirmed squads' captains only", () => {
    const fn = bodyOf(POSTPONE, "export const notifySeasonCaptains", "/** Open postponement requests");
    expect(fn).toContain('.eq("status", "confirmed")');
    expect(fn).toContain("captain_user_id");
    expect(fn).toContain("league.season_notified");
  });
});

describe("T073 MCP competition-staff-action — two-step, guarded, audited", () => {
  it("registers in the MCP index", () => {
    expect(INDEX).toContain("./tools/competition-staff-action");
    expect(INDEX).toContain("competitionStaffActionTool");
  });

  it("requires competition staff before any work", () => {
    expect(MCP).toContain("requireStaff(ctx, [...COMPETITION_ROLES])");
    expect(MCP).toContain("guardStaffError(guard)");
    expect(MCP).not.toMatch(/guess|make up|assume the/i);
  });

  it("previews without mutating and binds confirm tokens to fresh state", () => {
    expect(MCP).toContain("competition_staff_preview");
    expect(MCP).toContain("issuePublishConfirmToken");
    expect(MCP).toContain("verifyPublishConfirmToken");
    // Confirm paths recompute their target set — fixtures confirmed since
    // the preview are not re-touched.
    expect(MCP).toContain("Recompute the stale set at confirm time");
  });

  it("audits every execution and never invents scores or recipients", () => {
    expect(MCP).toContain("league.fixture_voided");
    expect(MCP).toContain("league.sheets_auto_confirmed");
    expect(MCP).toContain("league.season_notified");
    expect(MCP).toContain("Never invent scores, teams, or recipients.");
  });

  it("non-staff callers are denied (unit-shaped guard contract)", () => {
    const guardAt = MCP.indexOf("requireStaff(ctx, [...COMPETITION_ROLES])");
    const workAt = Math.min(
      ...['from("league_fixtures")', 'from("league_teams")']
        .map((m) => MCP.indexOf(m))
        .filter((i) => i >= 0),
    );
    expect(guardAt).toBeGreaterThanOrEqual(0);
    expect(guardAt).toBeLessThan(workAt);
  });
});

/**
 * Spec 024 T045 (FR-024, FR-025): every write branch of the league staff MCP tool runs after the
 * ILWIR role gate. A league grant is not a staff role, so it never reaches these writes via MCP.
 * Static read of the tool source; no MCP call is made.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const SRC = readFileSync(
  join(process.cwd(), "src/lib/mcp/tools/staff-team-league-action.ts"),
  "utf8",
);

describe("T045 league MCP guard", () => {
  const gate = SRC.indexOf("await requireStaff(ctx, COMPETITION_ROLES)");

  it("runs the ILWIR role gate in the tool", () => {
    expect(gate).toBeGreaterThan(-1);
  });

  it.each([
    "issueConfirmToken(",
    "await generateFixtures(",
    "await approveRegistration(",
    "await rejectRegistration(",
    "await enterResult(",
    "await reopenMatchSheet(",
  ])("%s comes after the role gate", (write) => {
    const at = SRC.indexOf(write);
    expect(at, write).toBeGreaterThan(-1);
    expect(at, write).toBeGreaterThan(gate);
  });

  it("does not accept league-scoped grants as an authority", () => {
    expect(SRC).not.toMatch(/league_staff|is_league_staff|league_staff_grants/);
  });
});

/**
 * T045 review (2026-10-28): the tool's role gate is not the whole boundary —
 * each branch delegates to a league server function that applies its own
 * authority check. These pins cover the two branches that do NOT accept a
 * league-stage grant, so a future edit cannot quietly widen them.
 *
 * Guard map at review time:
 *   generate_fixtures     → organizer OR stage "fixtures"
 *   approve_registration  → organizer OR stage "teams" (+ paid-payment guard)
 *   reject_registration   → organizer ONLY
 *   enter_result          → organizer OR stage "results"
 *   reopen_sheet          → organizer OR admin (assertOrganizer)
 */
describe("T045 league MCP guard — delegated authority per branch", () => {
  const LEAGUES = readFileSync(join(process.cwd(), "src/lib/leagues.functions.ts"), "utf8");
  const SHEETS = readFileSync(
    join(process.cwd(), "src/lib/league-sheet-confirm.functions.ts"),
    "utf8",
  );

  function bodyOf(source: string, start: string, end: string): string {
    const from = source.indexOf(start);
    const to = source.indexOf(end, from + 1);
    expect(from, `${start} must exist`).toBeGreaterThan(-1);
    expect(to, `${end} must follow ${start}`).toBeGreaterThan(from);
    return source.slice(from, to);
  }

  it("reject_registration is organizer-only — it never consults a league-stage grant", () => {
    const body = bodyOf(
      LEAGUES,
      "export const rejectRegistration",
      "export const generateFixtures",
    );
    expect(body).toContain("organizerOfSeason(");
    expect(body).toContain('if (organizerId !== userId) throw new Error("Forbidden");');
    // Control: the sibling approve/enter paths DO accept a stage grant, so this
    // absence is a deliberate difference rather than a grep miss.
    expect(body).not.toContain("holdsLeagueStage(");
  });

  it("approve_registration and enter_result do accept a stage grant", () => {
    for (const [start, end, stage] of [
      ["export const approveRegistration", "export const rejectRegistration", '"teams"'],
      ["export const enterResult", "// ───", '"results"'],
    ] as const) {
      const body = bodyOf(LEAGUES, start, end);
      expect(body).toContain("holdsLeagueStage(");
      expect(body).toContain(stage);
    }
  });

  it("reopen_sheet runs assertOrganizer before touching the fixture", () => {
    const body = bodyOf(SHEETS, "export const reopenMatchSheet", "// ─── Captains");
    const guard = body.indexOf("await assertOrganizer(");
    const write = body.indexOf('.from("league_fixtures")');
    expect(guard).toBeGreaterThan(-1);
    expect(write).toBeGreaterThan(guard);
    // assertOrganizer itself: organizer first, admin as the only bypass.
    const helper = SHEETS.slice(SHEETS.indexOf("async function assertOrganizer"));
    expect(helper).toContain("fx.organizerId === userId || fx.organizerUserId === userId");
    expect(helper).toContain('rpc("has_role", { _user_id: userId, _role: "admin" })');
    expect(helper).toContain("throw new Error(SHEET_ORGANIZER_ONLY_MESSAGE)");
  });

  it("both guarded branches run after the staff gate and after confirm-token redemption", () => {
    const gate = SRC.indexOf("await requireStaff(ctx, COMPETITION_ROLES)");
    const redeemed = SRC.indexOf("if (!redeemed.ok)");
    for (const call of ["await rejectRegistration(", "await reopenMatchSheet("]) {
      const at = SRC.indexOf(call);
      expect(at, call).toBeGreaterThan(gate);
      expect(at, call).toBeGreaterThan(redeemed);
    }
  });
});

/**
 * Spec 024 T045 (FR-024, FR-025): every write branch of the league staff MCP tool runs after the
 * ILWIR role gate. A league grant is not a staff role, so it never reaches these writes via MCP.
 * Static read of the tool source; no MCP call is made.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const SRC = readFileSync(join(process.cwd(), "src/lib/mcp/tools/staff-team-league-action.ts"), "utf8");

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

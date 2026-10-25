import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => {
  const absolute = resolve(process.cwd(), path);
  return existsSync(absolute) ? readFileSync(absolute, "utf8") : "";
};
const route = read("src/routes/admin.leagues.$leagueId.tsx");
const component = read("src/components/admin/CompetitionSeasonStaffActions.tsx");
const server = read("src/lib/admin-league-lifecycle.functions.ts");
const shared = read("src/lib/leagues/competition-player-staff-actions.server.ts");
const capability = read("specs/005-mcp-staff-operations/capability-matrix.md");

describe("C3-E-e competition player staff actions", () => {
  it("places the real staff action controls in the admin league Players step", () => {
    expect(route).toContain("<CompetitionSeasonStaffActions");
    expect(component).toContain("staffCompetitionPlayerAction");
    expect(component).toContain("staffListCompetitionSeasonTargets");
    expect(component).toContain("message_season");
    expect(component).toContain("report_player");
    expect(component).toContain("remove_player");
    expect(component).toContain("remove_team");
  });

  it("requires a preview and explicit confirm before writes, including the paid-entry question", () => {
    expect(component).toContain("confirm_token");
    expect(component).toContain("refund_owed");
    expect(component).toContain("league.admin.playerActions.refundQuestion");
    expect(server).toContain("requireCompetitionStaff(supabase, userId)");
    expect(server).toContain("handleCompetitionPlayerStaffAction");
  });

  it("keeps MCP and web actions on the same audited server-side implementation", () => {
    expect(shared).toContain("redeemConfirmTokens");
    expect(shared).toContain("logAdminMutation");
    expect(shared).toContain("notifyUsers");
    expect(capability).toContain("competition_staff_action");
    expect(capability).toContain("staffCompetitionPlayerAction");
  });
});

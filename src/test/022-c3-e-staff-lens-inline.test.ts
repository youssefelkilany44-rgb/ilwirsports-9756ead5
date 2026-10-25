import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const leagueRoute = read("src/routes/leagues.$leagueId.tsx");
const matchRoute = read("src/routes/flexmatch.$leagueId.$matchId.tsx");
const playerRoute = read("src/routes/u.$handle.tsx");
const leagueChip = read("src/components/staff/StaffLeagueChip.tsx");

describe("C3-E-h Staff Lens league surfaces", () => {
  it("shows the shared staff league chip on team and flex league pages with the selected season", () => {
    expect(leagueRoute).toMatch(/<StaffLeagueChip\s+leagueId=\{leagueId\}\s+selectedSeasonId=\{activeSeasonId\}\s*\/>/);
    const flexBranch = leagueRoute.slice(leagueRoute.indexOf('if (league.format ==='), leagueRoute.indexOf("const cfg ="));
    expect(flexBranch).toContain("<StaffLeagueChip");
    expect(flexBranch).toContain("<FlexLeagueShell");
  });

  it("uses the audited future-only price and lifecycle server functions under the Staff Lens gate", () => {
    expect(leagueChip).toContain("<StaffOnly>");
    expect(leagueChip).toContain("useStaffLens");
    expect(leagueChip).toContain("const canEdit = permissions.canEditLeague;");
    expect(leagueChip).toContain("canEdit && (");
    expect(leagueChip).toContain("staffSetSeasonEntryPrice");
    expect(leagueChip).toContain("staffManageLifecycle");
    expect(leagueChip).toContain("expectedEntryFeeCents");
    expect(leagueChip).toMatch(/seasons\.find\(\(season\) => season\.id === selectedSeasonId\)/);
    expect(leagueChip).not.toContain("adminUpdateSeason");
  });

  it("keeps inline Staff Lens controls on the existing match and player surfaces", () => {
    expect(matchRoute).toContain("<StaffFlexMatchChip");
    expect(playerRoute).toContain("<StaffUserChipWrapper userId={profile.id}");
  });
});

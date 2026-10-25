import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => {
  const absolute = resolve(process.cwd(), path);
  return existsSync(absolute) ? readFileSync(absolute, "utf8") : "";
};

const profile = read("src/routes/u.$handle.tsx");
const chip = read("src/components/staff/StaffUserChip.tsx");
const profileActions = read("src/components/staff/StaffPlayerCompetitionActions.tsx");
const actions = read("src/components/admin/CompetitionSeasonStaffActions.tsx");
const adminFunctions = read("src/lib/admin-league-lifecycle.functions.ts");
const sharedActions = read("src/lib/leagues/competition-player-staff-actions.server.ts");

describe("C3-E-h Staff Lens player profile actions", () => {
  it("renders competition actions only inside the verified Staff Lens profile wrapper", () => {
    expect(profile).toContain("<StaffUserChipWrapper userId={profile.id}");
    expect(chip).toContain("<StaffOnly>");
    expect(chip).toContain("<StaffPlayerCompetitionActions userId={props.userId}");
    expect(profileActions).toContain("staffListPlayerCompetitionSeasons");
  });

  it("resolves profile seasons from active Flex entries or confirmed team roster membership", () => {
    expect(sharedActions).toContain("listPlayerCompetitionActionSeasons");
    expect(sharedActions).toContain('.from("flex_players")');
    expect(sharedActions).toContain('.eq("status", "active")');
    expect(sharedActions).toContain('.from("league_team_players")');
    expect(sharedActions).toContain('.from("league_teams")');
    expect(sharedActions).toContain('.eq("status", "confirmed")');
  });

  it("keeps profile actions fixed to that player and guarded by competition staff", () => {
    expect(adminFunctions).toContain("staffListPlayerCompetitionSeasons");
    expect(adminFunctions).toContain("requireCompetitionStaff(supabase, userId)");
    expect(actions).toContain("targetUserId?: string");
    expect(actions).toContain("profileTargetIsCurrentPlayer");
    expect(actions).toContain("staffCompetitionPlayerAction");
    expect(sharedActions).toContain("That user is not a current player in this season.");
  });
});

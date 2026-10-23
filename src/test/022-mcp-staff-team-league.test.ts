import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const state = vi.hoisted(() => ({
  roles: ["tournament_manager"] as string[],
  auditInserts: [] as Array<Record<string, unknown>>,
  telemetryInserts: [] as Array<Record<string, unknown>>,
  generateFixturesMock: vi.fn(),
  approveRegistrationMock: vi.fn(),
  rejectRegistrationMock: vi.fn(),
  enterResultMock: vi.fn(),
  reopenMatchSheetMock: vi.fn(),
}));

vi.mock("@/lib/leagues.functions", () => ({
  generateFixtures: (...args: unknown[]) => state.generateFixturesMock(...args),
  approveRegistration: (...args: unknown[]) => state.approveRegistrationMock(...args),
  rejectRegistration: (...args: unknown[]) => state.rejectRegistrationMock(...args),
  enterResult: (...args: unknown[]) => state.enterResultMock(...args),
}));

vi.mock("@/lib/league-sheet-confirm.functions", () => ({
  reopenMatchSheet: (...args: unknown[]) => state.reopenMatchSheetMock(...args),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    rpc: (fn: string, params: { _role?: string }) => {
      if (fn === "has_role") {
        return Promise.resolve({
          data: Boolean(params?._role && state.roles.includes(params._role)),
          error: null,
        });
      }
      throw new Error(`Unexpected rpc: ${fn}`);
    },
    from: (table: string) => {
      if (table === "store_audit_log") {
        return {
          insert: (row: Record<string, unknown>) => {
            state.auditInserts.push(row);
            return Promise.resolve({ data: null, error: null });
          },
        };
      }
      if (table === "mcp_tool_calls") {
        return {
          insert: (row: Record<string, unknown>) => {
            state.telemetryInserts.push(row);
            return Promise.resolve({ data: null, error: null });
          },
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  }),
}));

import { wrapTool } from "@/lib/mcp/_telemetry";
import staffTeamLeagueActionTool from "@/lib/mcp/tools/staff-team-league-action";

const SEASON_ID = "66666666-6666-4666-8666-666666666666";
const TEAM_ID = "77777777-7777-4777-8777-777777777777";
const FIXTURE_ID = "88888888-8888-4888-8888-888888888888";

function makeCtx(authenticated = true, userId = "comp-tm-022") {
  return {
    isAuthenticated: () => authenticated,
    getUserId: () => (authenticated ? userId : null),
    getToken: () => (authenticated ? "token-022" : null),
  } as any;
}

describe("022 MCP T056 — staff_team_league_action", () => {
  beforeEach(() => {
    vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "anon-key-022");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-role-secret-key-022");
    state.roles = ["tournament_manager"];
    state.auditInserts = [];
    state.telemetryInserts = [];
    state.generateFixturesMock.mockReset();
    state.approveRegistrationMock.mockReset();
    state.rejectRegistrationMock.mockReset();
    state.enterResultMock.mockReset();
    state.reopenMatchSheetMock.mockReset();

    state.generateFixturesMock.mockResolvedValue({ created: 12, rounds: 6 });
    state.approveRegistrationMock.mockResolvedValue({ ok: true });
    state.rejectRegistrationMock.mockResolvedValue({ ok: true });
    state.enterResultMock.mockResolvedValue({ ok: true });
    state.reopenMatchSheetMock.mockResolvedValue({ ok: true });
  });

  it("enforces >=8 char reason schema and COMPETITION_ROLES access", async () => {
    const reasonSchema = z.object(staffTeamLeagueActionTool.inputSchema!).shape.reason;
    expect(reasonSchema.safeParse("short").success).toBe(false);
    expect(reasonSchema.safeParse("Approved team roster and kit payment").success).toBe(true);

    state.roles = ["store_manager"];
    const res: any = await wrapTool(staffTeamLeagueActionTool as any).handler(
      {
        action: "approve_registration",
        team_id: TEAM_ID,
        reason: "Store manager trying competition action",
      },
      makeCtx(true, "store-1"),
    );
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("[forbidden] staff_team_league_action:");
  });

  it("executes all 5 team league actions through preview -> confirm_token and logs audit rows", async () => {
    const wrapped = wrapTool(staffTeamLeagueActionTool as any);

    // 1. generate_fixtures
    const genPreview: any = await wrapped.handler(
      {
        action: "generate_fixtures",
        season_id: SEASON_ID,
        replace_played: false,
        reason: "Generating initial round-robin schedule for Season 1",
      },
      makeCtx(),
    );
    const genToken = JSON.parse(genPreview.content[0].text).confirm_token;
    expect(state.generateFixturesMock).not.toHaveBeenCalled();

    const genConfirm: any = await wrapped.handler(
      {
        action: "generate_fixtures",
        season_id: SEASON_ID,
        replace_played: false,
        reason: "Generating initial round-robin schedule for Season 1",
        confirm_token: genToken,
      },
      makeCtx(),
    );
    expect(genConfirm.isError).toBeUndefined();
    expect(state.generateFixturesMock).toHaveBeenCalledWith({
      data: { season_id: SEASON_ID, replace_played: false },
    });

    // 2. approve_registration
    const appPreview: any = await wrapped.handler(
      {
        action: "approve_registration",
        team_id: TEAM_ID,
        reason: "Verified minimum roster and registration fee",
      },
      makeCtx(),
    );
    const appToken = JSON.parse(appPreview.content[0].text).confirm_token;
    await wrapped.handler(
      {
        action: "approve_registration",
        team_id: TEAM_ID,
        reason: "Verified minimum roster and registration fee",
        confirm_token: appToken,
      },
      makeCtx(),
    );
    expect(state.approveRegistrationMock).toHaveBeenCalledWith({
      data: { team_id: TEAM_ID },
    });

    // 3. reject_registration
    const rejPreview: any = await wrapped.handler(
      {
        action: "reject_registration",
        team_id: TEAM_ID,
        reason: "Duplicate team submission by captain",
      },
      makeCtx(),
    );
    const rejToken = JSON.parse(rejPreview.content[0].text).confirm_token;
    await wrapped.handler(
      {
        action: "reject_registration",
        team_id: TEAM_ID,
        reason: "Duplicate team submission by captain",
        confirm_token: rejToken,
      },
      makeCtx(),
    );
    expect(state.rejectRegistrationMock).toHaveBeenCalledWith({
      data: { team_id: TEAM_ID, reason: "Duplicate team submission by captain" },
    });

    // 4. enter_result
    const resPreview: any = await wrapped.handler(
      {
        action: "enter_result",
        fixture_id: FIXTURE_ID,
        home_score: 3,
        away_score: 1,
        reason: "Official referee match card submitted",
      },
      makeCtx(),
    );
    const resToken = JSON.parse(resPreview.content[0].text).confirm_token;

    // Tampered score must fail with confirm_token_stale
    const tamperedScore: any = await wrapped.handler(
      {
        action: "enter_result",
        fixture_id: FIXTURE_ID,
        home_score: 4,
        away_score: 1,
        reason: "Official referee match card submitted",
        confirm_token: resToken,
      },
      makeCtx(),
    );
    expect(tamperedScore.isError).toBe(true);
    expect(tamperedScore.content[0].text).toContain("[confirm_token_stale] staff_team_league_action:");

    await wrapped.handler(
      {
        action: "enter_result",
        fixture_id: FIXTURE_ID,
        home_score: 3,
        away_score: 1,
        reason: "Official referee match card submitted",
        confirm_token: resToken,
      },
      makeCtx(),
    );
    expect(state.enterResultMock).toHaveBeenCalledWith({
      data: { fixture_id: FIXTURE_ID, home_score: 3, away_score: 1 },
    });

    // 5. reopen_sheet
    const reopenPreview: any = await wrapped.handler(
      {
        action: "reopen_sheet",
        fixture_id: FIXTURE_ID,
        reason: "Captain reported wrong goalscorer attribution",
      },
      makeCtx(),
    );
    const reopenToken = JSON.parse(reopenPreview.content[0].text).confirm_token;
    await wrapped.handler(
      {
        action: "reopen_sheet",
        fixture_id: FIXTURE_ID,
        reason: "Captain reported wrong goalscorer attribution",
        confirm_token: reopenToken,
      },
      makeCtx(),
    );
    expect(state.reopenMatchSheetMock).toHaveBeenCalledWith({
      data: { fixture_id: FIXTURE_ID },
    });

    expect(state.auditInserts.map((r) => r.action)).toEqual([
      "team_league.generate_fixtures",
      "team_league.approve_registration",
      "team_league.reject_registration",
      "team_league.enter_result",
      "team_league.reopen_sheet",
    ]);
  });
});

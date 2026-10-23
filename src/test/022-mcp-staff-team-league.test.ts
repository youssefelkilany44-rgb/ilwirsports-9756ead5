import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const state = vi.hoisted(() => ({
  fixtureRows: [] as Array<Record<string, unknown>>,
  usedNonces: new Set<string>(),
  auditFails: false,
  contextMatches: true,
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

vi.mock("@/lib/mcp/tools/_admin-pulse", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/mcp/tools/_admin-pulse")>()),
  requestMatchesStaffContext: () => state.contextMatches,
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
      if (table === "league_fixtures") {
        const chain: any = {
          select: () => chain,
          eq: () => chain,
          order: () => chain,
          limit: () => chain,
          then: (resolve: (val: unknown) => void) =>
            resolve({ data: state.fixtureRows, error: null, count: state.fixtureRows.length }),
        };
        return chain;
      }
      if (table === "mcp_confirm_token_uses") {
        return {
          insert: (row: Record<string, unknown>) => {
            const nonce = String(row.nonce);
            if (state.usedNonces.has(nonce)) {
              return Promise.resolve({ data: null, error: { code: "23505", message: "duplicate key" } });
            }
            state.usedNonces.add(nonce);
            return Promise.resolve({ data: null, error: null });
          },
        };
      }
      if (table === "store_audit_log") {
        return {
          insert: (row: Record<string, unknown>) => {
            if (state.auditFails) return Promise.resolve({ data: null, error: { code: "XX000", message: "audit down" } });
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
    state.fixtureRows = [
      { id: FIXTURE_ID, round: 1, status: "played", home_team_id: TEAM_ID, away_team_id: "99999999-9999-4999-8999-999999999999", home_score: 2, away_score: 1 },
      { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", round: 2, status: "scheduled", home_team_id: TEAM_ID, away_team_id: "99999999-9999-4999-8999-999999999999", home_score: null, away_score: null },
    ];
    state.usedNonces = new Set();
    state.auditFails = false;
    state.contextMatches = true;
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

  it("lists every fixture that replace_played=true will delete in the preview", async () => {
    const res: any = await wrapTool(staffTeamLeagueActionTool as any).handler(
      { action: "generate_fixtures", season_id: SEASON_ID, replace_played: true, reason: "Regenerate after roster change" },
      makeCtx(),
    );
    const body = JSON.parse(res.content[0].text);
    expect(body.mode).toBe("preview");
    expect(body.fixtures_to_replace.total).toBe(2);
    expect(body.fixtures_to_replace.fixtures.map((f: any) => f.status)).toEqual(["played", "scheduled"]);
  });

  it("does not list fixtures when replace_played is false", async () => {
    const res: any = await wrapTool(staffTeamLeagueActionTool as any).handler(
      { action: "generate_fixtures", season_id: SEASON_ID, reason: "Generate the first schedule" },
      makeCtx(),
    );
    expect(JSON.parse(res.content[0].text).fixtures_to_replace).toBeNull();
  });

  it("refuses replace_played confirmation when the fixture set changed after preview", async () => {
    const input = { action: "generate_fixtures", season_id: SEASON_ID, replace_played: true, reason: "Regenerate after roster change" };
    const wrapped = wrapTool(staffTeamLeagueActionTool as any);
    const preview: any = await wrapped.handler(input, makeCtx());
    const token = JSON.parse(preview.content[0].text).confirm_token;
    state.fixtureRows = state.fixtureRows.slice(0, 1);
    const res: any = await wrapped.handler({ ...input, confirm_token: token }, makeCtx());
    expect(res.content[0].text).toContain("[confirm_token_stale]");
    expect(state.generateFixturesMock).not.toHaveBeenCalled();
  });

  it("refuses a replayed confirm_token for a team league action", async () => {
    const input = { action: "approve_registration", team_id: TEAM_ID, reason: "Approve the registration after payment check" };
    const wrapped = wrapTool(staffTeamLeagueActionTool as any);
    const preview: any = await wrapped.handler(input, makeCtx());
    const confirmed = { ...input, confirm_token: JSON.parse(preview.content[0].text).confirm_token };
    expect(JSON.parse((await wrapped.handler(confirmed, makeCtx())).content[0].text).ok).toBe(true);
    const replay: any = await wrapped.handler(confirmed, makeCtx());
    expect(replay.content[0].text).toContain("[confirm_token_used]");
    expect(state.approveRegistrationMock).toHaveBeenCalledTimes(1);
  });

  it("reports ok with audit_failed:true when the audit write fails after the league action", async () => {
    state.auditFails = true;
    const input = { action: "approve_registration", team_id: TEAM_ID, reason: "Approve the registration after payment check" };
    const wrapped = wrapTool(staffTeamLeagueActionTool as any);
    const preview: any = await wrapped.handler(input, makeCtx());
    const res: any = await wrapped.handler({ ...input, confirm_token: JSON.parse(preview.content[0].text).confirm_token }, makeCtx());
    expect(res.isError).toBeUndefined();
    expect(JSON.parse(res.content[0].text).audit_failed).toBe(true);
  });

  it("refuses when the MCP identity does not match the active request", async () => {
    state.contextMatches = false;
    const res: any = await wrapTool(staffTeamLeagueActionTool as any).handler(
      { action: "approve_registration", team_id: TEAM_ID, reason: "Approve the registration after payment check" },
      makeCtx(),
    );
    expect(res.content[0].text).toContain("[auth_context_mismatch]");
    expect(state.approveRegistrationMock).not.toHaveBeenCalled();
  });

  it("throws when the service signing secret is missing", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    await expect(
      staffTeamLeagueActionTool.handler(
        { action: "approve_registration", team_id: TEAM_ID, reason: "Approve the registration after payment check" } as any,
        makeCtx() as any,
      ),
    ).rejects.toThrow(/service key not configured/);
  });
});

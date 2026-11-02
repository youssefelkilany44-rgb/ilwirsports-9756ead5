import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const state = vi.hoisted(() => ({
  fixtureRows: [] as Array<Record<string, unknown>>,
  fixtureCount: 0 as number | null,
  fixtureOrderCalls: [] as Array<{ column: string; ascending: boolean }>,
  fixtureVersion: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  fixtureRpcError: null as { code: string; message: string } | null,
  fixtureRpcCallCount: 0,
  revokeFixtureScopeAfterPreview: false,
  roleChecks: 0,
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
    rpc: (fn: string, params: { _role?: string; p_season_id?: string }) => {
      if (fn === "has_role") {
        state.roleChecks += 1;
        return Promise.resolve({
          data: Boolean(params?._role && state.roles.includes(params._role)),
          error: null,
        });
      }
      if (fn === "league_staff_fixture_inputs") {
        state.fixtureRpcCallCount += 1;
        const error = state.revokeFixtureScopeAfterPreview && state.fixtureRpcCallCount > 1
          ? { code: "42501", message: "fixtures stage required" }
          : state.fixtureRpcError;
        return Promise.resolve({
          data: error ? null : { fixture_version: state.fixtureVersion },
          error,
        });
      }
      throw new Error(`Unexpected rpc: ${fn}`);
    },
    from: (table: string) => {
      if (table === "league_fixtures") {
        const chain: any = {
          select: () => chain,
          eq: () => chain,
          order: (column: string, options: { ascending: boolean }) => {
            state.fixtureOrderCalls.push({ column, ascending: options.ascending });
            return chain;
          },
          limit: () => chain,
          then: (resolve: (val: unknown) => void) =>
            resolve({ data: state.fixtureRows, error: null, count: state.fixtureCount }),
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
import { LINKED_FIXTURE_DATA_ERROR } from "@/lib/league-fixture-safety";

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
    state.fixtureVersion = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    state.fixtureRpcError = null;
    state.fixtureRpcCallCount = 0;
    state.revokeFixtureScopeAfterPreview = false;
    state.roleChecks = 0;
    state.fixtureCount = 2;
    state.fixtureOrderCalls = [];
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

  it("allows an ordinary authenticated fixtures-stage caller through the scoped projection", async () => {
    state.roles = ["user"];
    const input = {
      action: "generate_fixtures",
      season_id: SEASON_ID,
      reason: "Generate the schedule for this active league season",
    };
    const wrapped = wrapTool(staffTeamLeagueActionTool as any);
    const preview: any = await wrapped.handler(input, makeCtx(true, "fixture-stage-user"));
    expect(preview.isError).toBeUndefined();
    const token = JSON.parse(preview.content[0].text).confirm_token;

    const confirmed: any = await wrapped.handler(
      { ...input, confirm_token: token },
      makeCtx(true, "fixture-stage-user"),
    );

    expect(confirmed.isError).toBeUndefined();
    expect(state.roleChecks).toBe(0);
    expect(state.generateFixturesMock).toHaveBeenCalledWith({
      data: {
        season_id: SEASON_ID,
        replace_played: false,
        expected_fixture_version: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      },
    });
  });

  it("denies a wrong-stage fixture grant before preview or execution", async () => {
    state.roles = ["user"];
    state.fixtureRpcError = { code: "42501", message: "fixtures stage required" };
    const res: any = await wrapTool(staffTeamLeagueActionTool as any).handler(
      {
        action: "generate_fixtures",
        season_id: SEASON_ID,
        reason: "Generate the schedule for this active league season",
      },
      makeCtx(true, "teams-stage-user"),
    );

    expect(res.content[0].text).toContain("[forbidden] staff_team_league_action:");
    expect(state.generateFixturesMock).not.toHaveBeenCalled();
    expect(state.usedNonces.size).toBe(0);
  });

  it("rechecks fixture-stage authority on confirm after a grant is revoked", async () => {
    state.roles = ["user"];
    state.revokeFixtureScopeAfterPreview = true;
    const input = {
      action: "generate_fixtures",
      season_id: SEASON_ID,
      reason: "Generate the schedule for this active league season",
    };
    const wrapped = wrapTool(staffTeamLeagueActionTool as any);
    const preview: any = await wrapped.handler(input, makeCtx(true, "fixture-stage-user"));
    const token = JSON.parse(preview.content[0].text).confirm_token;

    const confirm: any = await wrapped.handler(
      { ...input, confirm_token: token },
      makeCtx(true, "fixture-stage-user"),
    );

    expect(confirm.content[0].text).toContain("[forbidden] staff_team_league_action:");
    expect(state.generateFixturesMock).not.toHaveBeenCalled();
    expect(state.usedNonces.size).toBe(0);
  });

  it("fails closed on a database error while verifying fixture-stage authority", async () => {
    state.roles = ["user"];
    state.fixtureRpcError = { code: "XX000", message: "database unavailable" };
    const res: any = await wrapTool(staffTeamLeagueActionTool as any).handler(
      {
        action: "generate_fixtures",
        season_id: SEASON_ID,
        reason: "Generate the schedule for this active league season",
      },
      makeCtx(true, "fixture-stage-user"),
    );

    expect(res.content[0].text).toContain("[fixture_snapshot_unavailable] staff_team_league_action:");
    expect(res.content[0].text).not.toContain("database unavailable");
    expect(state.generateFixturesMock).not.toHaveBeenCalled();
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
    const genPreviewBody = JSON.parse(genPreview.content[0].text);
    const genToken = genPreviewBody.confirm_token;
    expect(genPreviewBody.fixture_version).toBe("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
    expect(genPreviewBody.next_action).toContain("identical parameters");
    expect(genPreviewBody.next_action).toContain("linked squad, media, match event or MVP records");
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
      data: {
        season_id: SEASON_ID,
        replace_played: false,
        expected_fixture_version: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      },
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

  it("orders same-round fixture rows by id to keep the confirmation fingerprint deterministic", async () => {
    state.fixtureRows = [
      { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", round: 1, status: "scheduled" },
      { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", round: 1, status: "scheduled" },
    ];
    state.fixtureCount = 2;
    const res: any = await wrapTool(staffTeamLeagueActionTool as any).handler(
      { action: "generate_fixtures", season_id: SEASON_ID, replace_played: true, reason: "Regenerate after roster change" },
      makeCtx(),
    );

    expect(JSON.parse(res.content[0].text).mode).toBe("preview");
    expect(state.fixtureOrderCalls).toEqual([
      { column: "round", ascending: true },
      { column: "id", ascending: true },
    ]);
  });

  it("refuses a replacement preview when the exact fixture count is unavailable", async () => {
    state.fixtureCount = null;
    const res: any = await wrapTool(staffTeamLeagueActionTool as any).handler(
      { action: "generate_fixtures", season_id: SEASON_ID, replace_played: true, reason: "Regenerate after roster change" },
      makeCtx(),
    );

    expect(res.content[0].text).toContain("[fixtures_read_failed] staff_team_league_action:");
    expect(res.content[0].text).not.toContain('"mode":"preview"');
    expect(res.content[0].text).not.toContain('"total":');
    expect(state.generateFixturesMock).not.toHaveBeenCalled();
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
    state.fixtureVersion = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
    const res: any = await wrapped.handler({ ...input, confirm_token: token }, makeCtx());
    expect(res.content[0].text).toContain("[confirm_token_stale]");
    expect(state.generateFixturesMock).not.toHaveBeenCalled();
  });

  it("refuses a fixture preview when the authorized snapshot version is invalid", async () => {
    state.fixtureVersion = "not-a-version";
    const res: any = await wrapTool(staffTeamLeagueActionTool as any).handler(
      { action: "generate_fixtures", season_id: SEASON_ID, reason: "Generate the first schedule" },
      makeCtx(),
    );

    expect(res.content[0].text).toContain("[fixture_snapshot_unavailable] staff_team_league_action:");
    expect(state.generateFixturesMock).not.toHaveBeenCalled();
  });

  it("reports an uncertain fixture write without retrying it", async () => {
    const input = { action: "generate_fixtures", season_id: SEASON_ID, reason: "Generate the first schedule" };
    const wrapped = wrapTool(staffTeamLeagueActionTool as any);
    const preview: any = await wrapped.handler(input, makeCtx());
    const token = JSON.parse(preview.content[0].text).confirm_token;
    state.generateFixturesMock.mockRejectedValueOnce(new Error("Could not confirm whether the schedule was saved."));

    const res: any = await wrapped.handler({ ...input, confirm_token: token }, makeCtx());

    expect(res.content[0].text).toContain("[operation_uncertain] staff_team_league_action:");
    expect(res.content[0].text).toContain("request a fresh preview before retrying");
    expect(state.generateFixturesMock).toHaveBeenCalledTimes(1);
  });

  it("reports the linked-record protection instead of an uncertain write", async () => {
    const input = {
      action: "generate_fixtures" as const,
      season_id: SEASON_ID,
      replace_played: undefined,
      team_id: undefined,
      fixture_id: undefined,
      home_score: undefined,
      away_score: undefined,
      reason: "Generate the first schedule",
      confirm_token: undefined,
    };
    const wrapped = wrapTool(staffTeamLeagueActionTool);
    const preview = await wrapped.handler(input, makeCtx());
    const previewContent = preview.content?.[0];
    if (!previewContent || previewContent.type !== "text")
      throw new Error("Expected a text preview");
    const token = JSON.parse(previewContent.text).confirm_token as string;
    state.generateFixturesMock.mockRejectedValueOnce(new Error(LINKED_FIXTURE_DATA_ERROR));

    const res = await wrapped.handler({ ...input, confirm_token: token }, makeCtx());
    const responseContent = res.content?.[0];
    if (!responseContent || responseContent.type !== "text")
      throw new Error("Expected a text response");

    expect(responseContent.text).toContain("[fixture_linked_data]");
    expect(responseContent.text).toContain(LINKED_FIXTURE_DATA_ERROR);
    expect(state.generateFixturesMock).toHaveBeenCalledTimes(1);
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

    const fixtureRes: any = await wrapTool(staffTeamLeagueActionTool as any).handler(
      {
        action: "generate_fixtures",
        season_id: SEASON_ID,
        reason: "Generate the schedule for this active league season",
      },
      makeCtx(true, "fixture-stage-user"),
    );
    expect(fixtureRes.content[0].text).toContain("[auth_context_mismatch]");
    expect(state.fixtureRpcCallCount).toBe(0);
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

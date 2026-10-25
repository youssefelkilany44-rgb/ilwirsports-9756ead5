import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const state = vi.hoisted(() => ({
  usedNonces: new Set<string>(),
  auditFails: false,
  contextMatches: true,
  roles: ["tournament_manager"] as string[],
  auditInserts: [] as Array<Record<string, unknown>>,
  telemetryInserts: [] as Array<Record<string, unknown>>,
  resolveDisputeMock: vi.fn(),
  rescheduleFlexMatchMock: vi.fn(),
  voidFlexMatchMock: vi.fn(),
  forceConfirmFlexMatchMock: vi.fn(),
  closeFlexSeasonMock: vi.fn(),
  playoffTopN: 4,
}));

vi.mock("@/lib/flex-leagues.functions", () => ({
  adminResolveFlexDispute: (...args: unknown[]) => state.resolveDisputeMock(...args),
  organizerResolveDispute: (...args: unknown[]) => state.resolveDisputeMock(...args),
  rescheduleFlexMatch: (...args: unknown[]) => state.rescheduleFlexMatchMock(...args),
  closeFlexSeason: (...args: unknown[]) => state.closeFlexSeasonMock(...args),
  // C3-E: the MCP tool closes through the canonical engine with the verified staff identity.
  runFlexSeasonClose: (...args: unknown[]) => state.closeFlexSeasonMock(...args),
}));
// C3-E: the preview reads readiness first. These cases exercise the confirm path, so the season is ready.
vi.mock("@/lib/season-close-readiness.functions", () => ({
  computeSeasonCloseReadiness: async () => ({
    unplayedFixtures: 0,
    flexUnplayed: 0,
    flexDisputed: 0,
    disputedSheets: [],
    playedWithoutConfirmedSheet: 0,
    unpaidTeams: 0,
    endsAt: null,
    endDatePassed: true,
    hasMatches: true,
    isReady: true,
  }),
}));

// C3-E: the playoff size is the season's qualifier rule. The tool binds it into the confirm token.
vi.mock("@/lib/leagues/playoff-size", () => ({
  readSeasonPlayoffTopN: async () => state.playoffTopN,
}));
vi.mock("@/lib/admin-competitions-hub.functions", () => ({
  adminResolveFlexDispute: (...args: unknown[]) => state.resolveDisputeMock(...args),
}));

vi.mock("@/lib/staff-surfaces.functions", () => ({
  voidFlexMatch: (...args: unknown[]) => state.voidFlexMatchMock(...args),
  forceConfirmFlexMatch: (...args: unknown[]) => state.forceConfirmFlexMatchMock(...args),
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
import staffFlexMatchActionTool from "@/lib/mcp/tools/staff-flex-match-action";
import staffCloseFlexSeasonTool from "@/lib/mcp/tools/staff-close-flex-season";

const MATCH_ID = "44444444-4444-4444-8444-444444444444";
const SEASON_ID = "55555555-5555-4555-8555-555555555555";

function makeCtx(authenticated = true, userId = "comp-tm-022") {
  return {
    isAuthenticated: () => authenticated,
    getUserId: () => (authenticated ? userId : null),
    getToken: () => (authenticated ? "token-022" : null),
  } as any;
}

describe("022 MCP T055 — staff_flex_match_action & staff_close_flex_season", () => {
  beforeEach(() => {
    state.usedNonces = new Set();
    state.auditFails = false;
    state.contextMatches = true;
    vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "anon-key-022");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-role-secret-key-022");
    state.roles = ["tournament_manager"];
    state.auditInserts = [];
    state.telemetryInserts = [];
    state.resolveDisputeMock.mockReset();
    state.rescheduleFlexMatchMock.mockReset();
    state.voidFlexMatchMock.mockReset();
    state.forceConfirmFlexMatchMock.mockReset();
    state.closeFlexSeasonMock.mockReset();

    state.resolveDisputeMock.mockResolvedValue({ ok: true, match_id: MATCH_ID, winner_side: "a" });
    state.rescheduleFlexMatchMock.mockResolvedValue({ ok: true, applied: false, pending: true, reschedulesUsed: 0 });
    state.voidFlexMatchMock.mockResolvedValue({ ok: true, matchId: MATCH_ID, status: "void" });
    state.forceConfirmFlexMatchMock.mockResolvedValue({ ok: true, matchId: MATCH_ID, status: "confirmed" });
    state.closeFlexSeasonMock.mockResolvedValue({
      ok: true,
      movements: [{ user_id: "u1", from_division: 2, to_division: 1, outcome: "promoted" }],
    });
  });

  it("enforces >=8 char reason schema on both flex tools", () => {
    const matchReason = z.object(staffFlexMatchActionTool.inputSchema!).shape.reason;
    const closeReason = z.object(staffCloseFlexSeasonTool.inputSchema!).shape.reason;

    expect(matchReason.safeParse("1234567").success).toBe(false);
    expect(closeReason.safeParse("short").success).toBe(false);
    expect(matchReason.safeParse("Verified scorecard photo from both players").success).toBe(true);
    expect(closeReason.safeParse("End of Q4 flex league cycle").success).toBe(true);
  });

  it("denies non-competition role (store_manager) with D9 structured error", async () => {
    state.roles = ["store_manager"];
    const matchRes: any = await wrapTool(staffFlexMatchActionTool as any).handler(
      {
        action: "void_match",
        match_id: MATCH_ID,
        reason: "Store manager attempting competition action",
      },
      makeCtx(true, "store-user"),
    );
    expect(matchRes.isError).toBe(true);
    expect(matchRes.content[0].text).toContain("[forbidden] staff_flex_match_action:");

    const closeRes: any = await wrapTool(staffCloseFlexSeasonTool as any).handler(
      {
        season_id: SEASON_ID,
        reason: "Store manager attempting to close season",
      },
      makeCtx(true, "store-user"),
    );
    expect(closeRes.isError).toBe(true);
    expect(closeRes.content[0].text).toContain("[forbidden] staff_close_flex_season:");
  });

  it("supports resolve_dispute, void_match, and force_confirm via preview -> confirm_token", async () => {
    const wrapped = wrapTool(staffFlexMatchActionTool as any);

    // 1. resolve_dispute requires winner_side
    const missingWinner: any = await wrapped.handler(
      {
        action: "resolve_dispute",
        match_id: MATCH_ID,
        reason: "Missing winner side check",
      },
      makeCtx(),
    );
    expect(missingWinner.isError).toBe(true);
    expect(missingWinner.content[0].text).toContain("[invalid_input] staff_flex_match_action:");

    // 2. resolve_dispute preview -> confirm
    const disputePreview: any = await wrapped.handler(
      {
        action: "resolve_dispute",
        match_id: MATCH_ID,
        winner_side: "a",
        sets: [
          { a: 6, b: 4 },
          { a: 6, b: 3 },
        ],
        reason: "Referee confirmed side A won in straight sets",
      },
      makeCtx(),
    );
    const disputeToken = JSON.parse(disputePreview.content[0].text).confirm_token;
    expect(state.resolveDisputeMock).not.toHaveBeenCalled();

    const disputeConfirm: any = await wrapped.handler(
      {
        action: "resolve_dispute",
        match_id: MATCH_ID,
        winner_side: "a",
        sets: [
          { a: 6, b: 4 },
          { a: 6, b: 3 },
        ],
        reason: "Referee confirmed side A won in straight sets",
        confirm_token: disputeToken,
      },
      makeCtx(),
    );
    expect(disputeConfirm.isError).toBeUndefined();
    expect(state.resolveDisputeMock).toHaveBeenCalledTimes(1);

    // 3. void_match preview -> confirm
    const voidPreview: any = await wrapped.handler(
      {
        action: "void_match",
        match_id: MATCH_ID,
        reason: "Both players agreed match was rained out",
      },
      makeCtx(),
    );
    const voidToken = JSON.parse(voidPreview.content[0].text).confirm_token;
    const voidConfirm: any = await wrapped.handler(
      {
        action: "void_match",
        match_id: MATCH_ID,
        reason: "Both players agreed match was rained out",
        confirm_token: voidToken,
      },
      makeCtx(),
    );
    expect(voidConfirm.isError).toBeUndefined();
    expect(state.voidFlexMatchMock).toHaveBeenCalledWith({
      data: {
        matchId: MATCH_ID,
        reason: "Both players agreed match was rained out",
      },
    });

    // 4. force_confirm preview -> confirm
    const forcePreview: any = await wrapped.handler(
      {
        action: "force_confirm",
        match_id: MATCH_ID,
        reason: "Opponent unresponsive for 72h after score submission",
      },
      makeCtx(),
    );
    const forceToken = JSON.parse(forcePreview.content[0].text).confirm_token;
    const forceConfirm: any = await wrapped.handler(
      {
        action: "force_confirm",
        match_id: MATCH_ID,
        reason: "Opponent unresponsive for 72h after score submission",
        confirm_token: forceToken,
      },
      makeCtx(),
    );
    expect(forceConfirm.isError).toBeUndefined();
    expect(state.forceConfirmFlexMatchMock).toHaveBeenCalledWith({
      data: {
        matchId: MATCH_ID,
        reason: "Opponent unresponsive for 72h after score submission",
      },
    });
    expect(state.auditInserts.map((r) => r.action)).toEqual([
      "flex_match.resolve_dispute",
      "flex_match.void_match",
      "flex_match.force_confirm",
    ]);
  });

  it("reschedules through the existing server authority only after a bound preview confirmation", async () => {
    const wrapped = wrapTool(staffFlexMatchActionTool as any);
    const reason = "Venue was unavailable at the scheduled time";
    const scheduled_at = "2030-01-15T12:00:00.000Z";

    const missingTime: any = await wrapped.handler(
      { action: "reschedule_match", match_id: MATCH_ID, reason },
      makeCtx(),
    );
    expect(missingTime.isError).toBe(true);
    expect(missingTime.content[0].text).toContain("[invalid_input]");
    expect(state.rescheduleFlexMatchMock).not.toHaveBeenCalled();

    const input = { action: "reschedule_match", match_id: MATCH_ID, scheduled_at, reason };
    const preview: any = await wrapped.handler(input, makeCtx());
    const previewBody = JSON.parse(preview.content[0].text);
    expect(previewBody).toMatchObject({ mode: "preview", action: "reschedule_match", scheduled_at });
    expect(state.rescheduleFlexMatchMock).not.toHaveBeenCalled();

    const stale: any = await wrapped.handler(
      { ...input, scheduled_at: "2030-01-16T12:00:00.000Z", confirm_token: previewBody.confirm_token },
      makeCtx(),
    );
    expect(stale.content[0].text).toContain("[confirm_token_stale]");
    expect(state.rescheduleFlexMatchMock).not.toHaveBeenCalled();

    const confirmed: any = await wrapped.handler(
      { ...input, confirm_token: previewBody.confirm_token },
      makeCtx(),
    );
    expect(confirmed.isError).toBeUndefined();
    expect(state.rescheduleFlexMatchMock).toHaveBeenCalledWith({
      data: { match_id: MATCH_ID, scheduled_at },
    });
    expect(state.forceConfirmFlexMatchMock).not.toHaveBeenCalled();
    expect(state.auditInserts.at(-1)?.action).toBe("flex_match.reschedule_match");
  });

  it("closes flex season via preview -> confirm_token and records audit + telemetry", async () => {
    const wrapped = wrapTool(staffCloseFlexSeasonTool as any);
    const reason = "Closing Season 4 after all division matches completed";

    const previewRes: any = await wrapped.handler(
      {
        season_id: SEASON_ID,
        reason,
      },
      makeCtx(),
    );
    const previewBody = JSON.parse(previewRes.content[0].text);
    expect(previewBody.mode).toBe("preview");
    // C3-E re-pin: the size is the season's qualifier rule, reported in the preview (not a caller input).
    expect(previewBody.playoff_top_n).toBe(4);
    expect(state.closeFlexSeasonMock).not.toHaveBeenCalled();

    // A playoff size that changed after the preview is rejected (the behaviour pin moved to the bound value).
    state.playoffTopN = 6;
    const staleRes: any = await wrapped.handler(
      {
        season_id: SEASON_ID,
        reason,
        confirm_token: previewBody.confirm_token,
      },
      makeCtx(),
    );
    expect(staleRes.isError).toBe(true);
    expect(staleRes.content[0].text).toContain("[confirm_token_stale] staff_close_flex_season:");
    state.playoffTopN = 4;

    const confirmRes: any = await wrapped.handler(
      {
        season_id: SEASON_ID,
        reason,
        confirm_token: previewBody.confirm_token,
      },
      makeCtx(),
    );
    expect(confirmRes.isError).toBeUndefined();
    // C3-E: the tool closes through the canonical engine: service client, the same season, no
    // override unless asked, and the staff identity the tool verified. The engine reads the size.
    expect(state.closeFlexSeasonMock).toHaveBeenCalledWith(
      expect.anything(),
      { season_id: SEASON_ID, override: null },
      expect.any(String),
    );
    expect(state.auditInserts).toHaveLength(1);
    expect(state.auditInserts[0].action).toBe("flex_season.close");
    expect(state.telemetryInserts.some((r) => r.tool === "staff_close_flex_season")).toBe(true);
  });

  it("refuses a replayed confirm_token for staff_flex_match_action void_match", async () => {
    const input = { action: "void_match", match_id: "12121212-1212-4121-8121-121212121212", reason: "Void match after duplicate score entry" };
    const wrapped = wrapTool(staffFlexMatchActionTool as any);
    const preview: any = await wrapped.handler(input, makeCtx());
    const confirmed = { ...input, confirm_token: JSON.parse(preview.content[0].text).confirm_token };
    expect(JSON.parse((await wrapped.handler(confirmed, makeCtx())).content[0].text).ok).toBe(true);
    const replay: any = await wrapped.handler(confirmed, makeCtx());
    expect(replay.content[0].text).toContain("[confirm_token_used]");
    
  });

  it("reports ok with audit_failed:true when the audit write fails after staff_flex_match_action void_match", async () => {
    state.auditFails = true;
    const input = { action: "void_match", match_id: "12121212-1212-4121-8121-121212121212", reason: "Void match after duplicate score entry" };
    const wrapped = wrapTool(staffFlexMatchActionTool as any);
    const preview: any = await wrapped.handler(input, makeCtx());
    const res: any = await wrapped.handler({ ...input, confirm_token: JSON.parse(preview.content[0].text).confirm_token }, makeCtx());
    expect(res.isError).toBeUndefined();
    expect(JSON.parse(res.content[0].text).audit_failed).toBe(true);
  });

  it("refuses when the MCP identity does not match the active request for staff_flex_match_action void_match", async () => {
    state.contextMatches = false;
    const res: any = await wrapTool(staffFlexMatchActionTool as any).handler({ action: "void_match", match_id: "12121212-1212-4121-8121-121212121212", reason: "Void match after duplicate score entry" }, makeCtx());
    expect(res.content[0].text).toContain("[auth_context_mismatch]");
  });

  it("throws when the service signing secret is missing for staff_flex_match_action void_match", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    await expect(staffFlexMatchActionTool.handler({ action: "void_match", match_id: "12121212-1212-4121-8121-121212121212", reason: "Void match after duplicate score entry" } as any, makeCtx() as any)).rejects.toThrow(/service key not configured/);
  });

  it("refuses a replayed confirm_token for staff_close_flex_season", async () => {
    const input = { season_id: "13131313-1313-4131-8131-131313131313", reason: "Close the spring flex season for promotion" };
    const wrapped = wrapTool(staffCloseFlexSeasonTool as any);
    const preview: any = await wrapped.handler(input, makeCtx());
    const confirmed = { ...input, confirm_token: JSON.parse(preview.content[0].text).confirm_token };
    expect(JSON.parse((await wrapped.handler(confirmed, makeCtx())).content[0].text).ok).toBe(true);
    const replay: any = await wrapped.handler(confirmed, makeCtx());
    expect(replay.content[0].text).toContain("[confirm_token_used]");
    
  });

  it("reports ok with audit_failed:true when the audit write fails after staff_close_flex_season", async () => {
    state.auditFails = true;
    const input = { season_id: "13131313-1313-4131-8131-131313131313", reason: "Close the spring flex season for promotion" };
    const wrapped = wrapTool(staffCloseFlexSeasonTool as any);
    const preview: any = await wrapped.handler(input, makeCtx());
    const res: any = await wrapped.handler({ ...input, confirm_token: JSON.parse(preview.content[0].text).confirm_token }, makeCtx());
    expect(res.isError).toBeUndefined();
    expect(JSON.parse(res.content[0].text).audit_failed).toBe(true);
  });

  it("refuses when the MCP identity does not match the active request for staff_close_flex_season", async () => {
    state.contextMatches = false;
    const res: any = await wrapTool(staffCloseFlexSeasonTool as any).handler({ season_id: "13131313-1313-4131-8131-131313131313", reason: "Close the spring flex season for promotion" }, makeCtx());
    expect(res.content[0].text).toContain("[auth_context_mismatch]");
  });

  it("throws when the service signing secret is missing for staff_close_flex_season", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    await expect(staffCloseFlexSeasonTool.handler({ season_id: "13131313-1313-4131-8131-131313131313", reason: "Close the spring flex season for promotion" } as any, makeCtx() as any)).rejects.toThrow(/service key not configured/);
  });
});

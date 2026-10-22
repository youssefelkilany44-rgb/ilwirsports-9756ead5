import type { ToolContext } from "@lovable.dev/mcp-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { wrapTool } from "@/lib/mcp/_telemetry";
import adminLivePulseTool from "@/lib/mcp/tools/admin-live-pulse";
import adminRecentSignupsTool from "@/lib/mcp/tools/admin-recent-signups";

const state = vi.hoisted(() => ({
  getLivePlayerPulse: vi.fn(),
  requestToken: "staff-session-token",
  auditRows: [] as Array<{ table: string; row: Record<string, unknown> }>,
}));

vi.mock("@tanstack/react-start/server", () => ({
  getRequest: vi.fn(() =>
    new Request("https://ilwirsports.test/mcp", {
      headers: { authorization: `Bearer ${state.requestToken}` },
    }),
  ),
}));

vi.mock("@/lib/admin-pulse.functions", () => ({
  getLivePlayerPulse: state.getLivePlayerPulse,
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(() => ({
    from: vi.fn((table: string) => ({
      insert: vi.fn((row: Record<string, unknown>) => {
        state.auditRows.push({ table, row });
        return Promise.resolve({ data: null, error: null });
      }),
    })),
  })),
}));

function context(userId: string, token = "staff-session-token"): ToolContext {
  return {
    isAuthenticated: () => true,
    getUserId: () => userId,
    getToken: () => token,
  } as unknown as ToolContext;
}

function pulse(events = [{
  id: "newprof:player-private-id",
  ts: "2026-10-22T12:00:00.000Z",
  source: "profiles.created_at",
  action: "Account created",
  user_id: "player-private-id",
  display_name: "Player player@example.test",
  username: "player60123456789",
  city: "Kuala Lumpur",
  severity: "info",
}]) {
  return {
    summary: {
      onlineNow: 3,
      active7d: 12,
      newToday: 2,
      new7d: 5,
      onboardingCompletedToday: 1,
      legacyOnboardedUnknownAt: 0,
      firstAttendanceToday: 1,
      openSupport: 1,
      pendingPaymentsAggregate: 2,
      urgentSafety: 0,
      scope: "real_only",
      generatedAt: "2026-10-22T12:05:00.000Z",
      windowStart: "2026-10-21T12:05:00.000Z",
      windowEnd: "2026-10-22T12:05:00.000Z",
      freshness: "polling_30s",
    },
    events,
    capabilities: { canSeeReports: true, canSeePayments: true },
  };
}

describe("T052 MCP live pulse and recent signups", () => {
  beforeEach(() => {
    state.getLivePlayerPulse.mockReset();
    state.auditRows.length = 0;
    state.requestToken = "staff-session-token";
    vi.stubEnv("SUPABASE_URL", "https://supabase.example.test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("returns a projected, masked live pulse and records one MCP audit row", async () => {
    state.getLivePlayerPulse.mockResolvedValue(pulse());
    const input = { reason: "Review recent staff activity", include_internal_test: false, window_hours: 24, limit: 60 };
    const wrapped = wrapTool(adminLivePulseTool as never) as typeof adminLivePulseTool;
    const result = await wrapped.handler(input, context("staff-user-id"));
    const payload = result.structuredContent as any;

    expect(state.getLivePlayerPulse).toHaveBeenCalledTimes(1);
    expect(state.getLivePlayerPulse).toHaveBeenCalledWith({
      data: { includeInternalTest: false, limit: 60, windowHours: 24 },
    });
    expect(payload.summary).toMatchObject({ onlineNow: 3, newToday: 2, scope: "real_only" });
    expect(payload.events).toHaveLength(1);
    expect(payload.events[0].display_name).toBe("Player pl••••@example.test");
    expect(payload.events[0].username).toBe("player+••••••••789");
    expect(payload.capabilities).toBeUndefined();
    expect(JSON.stringify(payload)).not.toContain("player@example.test");
    expect(JSON.stringify(payload)).not.toContain("60123456789");

    expect(state.auditRows).toHaveLength(1);
    expect(state.auditRows[0].table).toBe("mcp_tool_calls");
    expect(state.auditRows[0].row).toMatchObject({
      user_id: "staff-user-id",
      tool: "admin_live_pulse",
      ok: true,
      reason: input.reason,
    });
    expect(state.auditRows[0].row.args_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(state.auditRows[0].row)).not.toContain("player-private-id");
    expect(state.auditRows[0].row).not.toHaveProperty("args");
  });

  it("preserves the server staff refusal, with one audit row and no raw error text", async () => {
    state.getLivePlayerPulse.mockRejectedValue(Object.assign(new Error("Forbidden"), { status: 403 }));
    const input = { reason: "Review the reported account", include_internal_test: false, window_hours: 24, limit: 60 };
    const wrapped = wrapTool(adminLivePulseTool as never) as typeof adminLivePulseTool;
    const result = await wrapped.handler(input, context("player-user-id"));

    expect(result.isError).toBe(true);
    expect((result.structuredContent as any).error.code).toBe("not_permitted");
    expect(JSON.stringify(result)).not.toContain("Forbidden");
    expect(state.getLivePlayerPulse).toHaveBeenCalledTimes(1);
    expect(state.auditRows).toHaveLength(1);
    expect(state.auditRows[0].row).toMatchObject({
      user_id: "player-user-id",
      tool: "admin_live_pulse",
      ok: false,
      error_code: "not_permitted",
    });
  });

  it("returns only profile-created events for the requested signup window", async () => {
    state.getLivePlayerPulse.mockResolvedValue(
      pulse([
        ...pulse().events,
        {
          id: "join:other-player",
          ts: "2026-10-22T11:00:00.000Z",
          source: "session_participants.joined_at",
          action: "Joined a session",
          user_id: "other-player",
          display_name: "Another Player",
          username: "another",
          city: "Shah Alam",
          severity: "info",
        },
      ]),
    );
    const input = { reason: "Review new member signups", window_hours: 48, limit: 5 };
    const wrapped = wrapTool(adminRecentSignupsTool as never) as typeof adminRecentSignupsTool;
    const result = await wrapped.handler(input, context("staff-user-id"));
    const payload = result.structuredContent as any;

    expect(state.getLivePlayerPulse).toHaveBeenCalledWith({
      data: { includeInternalTest: false, limit: 200, windowHours: 48 },
    });
    expect(payload.signups).toHaveLength(1);
    expect(payload.signups[0].source).toBe("profiles.created_at");
    expect(payload.returned).toBe(1);
    expect(payload.window_hours).toBe(48);
    expect(payload.window_start).toBe("2026-10-21T12:05:00.000Z");
    expect(payload.summary).toBeUndefined();
    expect(state.auditRows).toHaveLength(1);
    expect(state.auditRows[0].row).toMatchObject({ tool: "admin_recent_signups", ok: true });
  });

  it("rejects a mismatched active request before calling the staff server function", async () => {
    state.requestToken = "other-request-token";
    const wrapped = wrapTool(adminRecentSignupsTool as never) as typeof adminRecentSignupsTool;
    const result = await wrapped.handler(
      { reason: "Review new member signups", window_hours: 24, limit: 10 },
      context("staff-user-id"),
    );

    expect(result.isError).toBe(true);
    expect((result.structuredContent as any).error.code).toBe("auth_context_mismatch");
    expect(state.getLivePlayerPulse).not.toHaveBeenCalled();
    expect(state.auditRows).toHaveLength(1);
    expect(state.auditRows[0].row).toMatchObject({ tool: "admin_recent_signups", ok: false });
  });

  it("requires a meaningful reason on both staff tools", () => {
    for (const tool of [adminLivePulseTool, adminRecentSignupsTool]) {
      expect(tool.inputSchema!.reason.safeParse("short").success).toBe(false);
      expect(tool.inputSchema!.reason.safeParse("Review recent staff activity").success).toBe(true);
    }
  });
});

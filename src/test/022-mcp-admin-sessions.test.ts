import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const state = vi.hoisted(() => ({
  roles: ["moderator"] as string[],
  sessionRows: [
    {
      id: "11111111-1111-4111-8111-111111111111",
      host_id: "22222222-2222-4222-8222-222222222222",
      title: "Evening Futsal contact host@example.com or +65 9123 4567",
      status: "published",
      capacity: 14,
      fee_cents: 1200,
      currency: "SGD",
      city: "Singapore",
      venue_name: "Kallang Cage",
      start_at: "2026-11-01T12:00:00Z",
      end_at: "2026-11-01T14:00:00Z",
      visibility: "public",
      sport_id: "33333333-3333-4333-8333-333333333333",
    },
  ] as Array<Record<string, unknown>>,
  auditInserts: [] as Array<Record<string, unknown>>,
  telemetryInserts: [] as Array<Record<string, unknown>>,
  sessionQueries: [] as Array<{ op: string; args: unknown[] }>,
  previewCancelMock: vi.fn(),
  cancelSessionMock: vi.fn(),
}));

vi.mock("@/lib/staff-surfaces.functions", () => ({
  previewCancelStaffSession: (...args: unknown[]) => state.previewCancelMock(...args),
  cancelStaffSession: (...args: unknown[]) => state.cancelSessionMock(...args),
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
      if (table === "sports") {
        return {
          select: () => ({
            limit: () =>
              Promise.resolve({
                data: [
                  {
                    id: "33333333-3333-4333-8333-333333333333",
                    slug: "futsal",
                    name: "Futsal",
                  },
                ],
                error: null,
              }),
          }),
        };
      }
      if (table === "sessions") {
        const chain: any = {
          select: (...args: unknown[]) => {
            state.sessionQueries.push({ op: "select", args });
            return chain;
          },
          order: (...args: unknown[]) => {
            state.sessionQueries.push({ op: "order", args });
            return chain;
          },
          limit: (...args: unknown[]) => {
            state.sessionQueries.push({ op: "limit", args });
            return chain;
          },
          eq: (...args: unknown[]) => {
            state.sessionQueries.push({ op: "eq", args });
            return chain;
          },
          ilike: (...args: unknown[]) => {
            state.sessionQueries.push({ op: "ilike", args });
            return chain;
          },
          then: (resolve: (val: unknown) => void) =>
            resolve({ data: state.sessionRows, error: null }),
        };
        return chain;
      }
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
      throw new Error(`Unexpected table access: ${table}`);
    },
  }),
}));

import { wrapTool } from "@/lib/mcp/_telemetry";
import adminSessionsTool from "@/lib/mcp/tools/admin-sessions";
import adminSessionActionTool from "@/lib/mcp/tools/admin-session-action";
import adminInsertTool from "@/lib/mcp/tools/admin-insert";
import adminUpdateTool from "@/lib/mcp/tools/admin-update";
import adminDeleteTool from "@/lib/mcp/tools/admin-delete";

const SESSION_ID = "11111111-1111-4111-8111-111111111111";

function makeCtx(authenticated = true, userId = "staff-user-022") {
  return {
    isAuthenticated: () => authenticated,
    getUserId: () => (authenticated ? userId : null),
    getToken: () => (authenticated ? "token-022" : null),
  } as any;
}

describe("022 MCP T054 — admin_sessions, admin_session_action & sessions table guard", () => {
  beforeEach(() => {
    vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "anon-key-022");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-role-secret-key-022");
    state.roles = ["moderator"];
    state.auditInserts = [];
    state.telemetryInserts = [];
    state.sessionQueries = [];
    state.previewCancelMock.mockReset();
    state.cancelSessionMock.mockReset();
    state.previewCancelMock.mockResolvedValue({
      sessionId: SESSION_ID,
      title: "Evening Futsal",
      status: "published",
      confirmedBookings: 6,
      paidBookings: 4,
      estimatedRefundCents: 4800,
    });
    state.cancelSessionMock.mockResolvedValue({
      sessionId: SESSION_ID,
      alreadyCancelled: false,
      cancelledBookings: 6,
      refundedCount: 4,
    });
  });

  it("enforces >=8 char reason schema on admin_sessions and admin_session_action", () => {
    const listReasonSchema = z.object(adminSessionsTool.inputSchema!).shape.reason;
    const actionReasonSchema = z.object(adminSessionActionTool.inputSchema!).shape.reason;

    expect(listReasonSchema.safeParse("short").success).toBe(false);
    expect(actionReasonSchema.safeParse("too-sh").success).toBe(false);
    expect(listReasonSchema.safeParse("Investigating venue capacity report").success).toBe(true);
    expect(actionReasonSchema.safeParse("Host requested emergency weather cancellation").success).toBe(true);
  });

  it("denies non-staff users on admin_sessions and admin_session_action with structured D9 error", async () => {
    state.roles = ["member"];
    const wrappedList = wrapTool(adminSessionsTool as any);
    const wrappedAction = wrapTool(adminSessionActionTool as any);

    const listRes: any = await wrappedList.handler(
      { reason: "Checking sessions list as member" },
      makeCtx(true, "member-1"),
    );
    expect(listRes.isError).toBe(true);
    expect(listRes.content[0].text).toContain("[forbidden] admin_sessions:");

    const actionRes: any = await wrappedAction.handler(
      {
        action: "cancel",
        session_id: SESSION_ID,
        reason: "Attempting unauthorized cancel",
      },
      makeCtx(true, "member-1"),
    );
    expect(actionRes.isError).toBe(true);
    expect(actionRes.content[0].text).toContain("[forbidden] admin_session_action:");
    expect(state.cancelSessionMock).not.toHaveBeenCalled();
  });

  it("lists filtered sessions for staff, masks contact PII in text, and records telemetry", async () => {
    const wrappedList = wrapTool(adminSessionsTool as any);
    const res: any = await wrappedList.handler(
      {
        status: "published",
        city: "Singapore",
        sport: "futsal",
        search: "Evening",
        limit: 10,
        reason: "Auditing published futsal sessions in Singapore",
      },
      makeCtx(),
    );

    expect(res.isError).toBeUndefined();
    const payload = JSON.parse(res.content[0].text);
    expect(payload.count).toBe(1);
    expect(payload.sessions[0].id).toBe(SESSION_ID);
    expect(payload.sessions[0].title).not.toContain("host@example.com");
    expect(payload.sessions[0].title).not.toContain("9123 4567");
    expect(state.sessionQueries.some((q) => q.op === "eq" && q.args[0] === "status" && q.args[1] === "published")).toBe(
      true,
    );
    expect(state.telemetryInserts).toHaveLength(1);
    expect(state.telemetryInserts[0].tool).toBe("admin_sessions");
    expect(state.telemetryInserts[0].reason).toBe("Auditing published futsal sessions in Singapore");
  });

  it("requires preview -> confirm_token before cancelling a session and logs store_audit_log + mcp_tool_calls", async () => {
    const wrappedAction = wrapTool(adminSessionActionTool as any);
    const reason = "Severe lightning warning at Kallang Cage";

    // Step 1: Preview call without confirm_token
    const previewRes: any = await wrappedAction.handler(
      {
        action: "cancel",
        session_id: SESSION_ID,
        reason,
      },
      makeCtx(),
    );
    expect(previewRes.isError).toBeUndefined();
    const previewPayload = JSON.parse(previewRes.content[0].text);
    expect(previewPayload.mode).toBe("preview");
    expect(previewPayload.confirm_token).toEqual(expect.any(String));
    expect(previewPayload.preview.confirmedBookings).toBe(6);
    expect(state.cancelSessionMock).not.toHaveBeenCalled();
    expect(state.auditInserts).toHaveLength(0);

    // Step 2: Tampered reason with the preview token must fail with confirm_token_stale
    const staleRes: any = await wrappedAction.handler(
      {
        action: "cancel",
        session_id: SESSION_ID,
        reason: "Different reason than previewed",
        confirm_token: previewPayload.confirm_token,
      },
      makeCtx(),
    );
    expect(staleRes.isError).toBe(true);
    expect(staleRes.content[0].text).toContain("[confirm_token_stale] admin_session_action:");
    expect(state.cancelSessionMock).not.toHaveBeenCalled();

    // Step 3: Valid confirm_token executes cancelStaffSession and logs audit
    const confirmRes: any = await wrappedAction.handler(
      {
        action: "cancel",
        session_id: SESSION_ID,
        reason,
        confirm_token: previewPayload.confirm_token,
      },
      makeCtx(),
    );
    expect(confirmRes.isError).toBeUndefined();
    const confirmPayload = JSON.parse(confirmRes.content[0].text);
    expect(confirmPayload.ok).toBe(true);
    expect(confirmPayload.mode).toBe("confirmed");
    expect(state.cancelSessionMock).toHaveBeenCalledWith({
      data: {
        sessionId: SESSION_ID,
        reason,
      },
    });
    expect(state.auditInserts).toHaveLength(1);
    expect(state.auditInserts[0].action).toBe("session.cancel");
    expect(state.telemetryInserts.length).toBeGreaterThanOrEqual(3);
  });

  it("blocks raw sessions mutations on admin_insert, admin_update, and admin_delete with session_guard_required", async () => {
    state.roles = ["admin"];
    const insertRes: any = await wrapTool(adminInsertTool as any).handler(
      {
        table: "sessions",
        rows: [{ title: "Bypass Session" }],
        reason: "Testing session table guard on insert",
      },
      makeCtx(true, "admin-1"),
    );
    expect(insertRes.isError).toBe(true);
    expect(insertRes.content[0].text).toContain("[session_guard_required] admin_insert:");

    const updateRes: any = await wrapTool(adminUpdateTool as any).handler(
      {
        table: "sessions",
        filters: [{ column: "id", op: "eq", value: SESSION_ID }],
        patch: { status: "cancelled" },
        reason: "Testing session table guard on update",
      },
      makeCtx(true, "admin-1"),
    );
    expect(updateRes.isError).toBe(true);
    expect(updateRes.content[0].text).toContain("[session_guard_required] admin_update:");

    const deleteRes: any = await wrapTool(adminDeleteTool as any).handler(
      {
        table: "sessions",
        filters: [{ column: "id", op: "eq", value: SESSION_ID }],
        reason: "Testing session table guard on delete",
      },
      makeCtx(true, "admin-1"),
    );
    expect(deleteRes.isError).toBe(true);
    expect(deleteRes.content[0].text).toContain("[session_guard_required] admin_delete:");
  });
});

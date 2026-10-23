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
  participantRows: [] as Array<Record<string, unknown>>,
  paymentRows: [] as Array<Record<string, unknown>>,
  refundEventRows: [] as Array<Record<string, unknown>>,
  usedNonces: new Set<string>(),
  auditFails: false,
  contextMatches: true,
  hostCancelSession: vi.fn(),
}));

// m3: the list function lives in admin-sessions-list; the fallback reader is what this file exercises.
vi.mock("@/lib/admin-sessions-list.functions", () => ({ listStaffSessions: undefined }));

vi.mock("@/lib/session-host-ops.server", () => ({
  hostCancelSession: (...args: unknown[]) => state.hostCancelSession(...args),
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
      if (table === "session_participants" || table === "participant_payments" || table === "payment_refund_events") {
        const rows =
          table === "session_participants"
            ? state.participantRows
            : table === "participant_payments"
              ? state.paymentRows
              : state.refundEventRows;
        const chain: any = {
          select: () => chain,
          eq: () => chain,
          in: () => chain,
          then: (resolve: (val: unknown) => void) => resolve({ data: rows, error: null }),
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
      if (table === "sessions") {
        const chain: any = {
          maybeSingle: () => Promise.resolve({ data: state.sessionRows[0] ?? null, error: null }),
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
    state.usedNonces = new Set();
    state.auditFails = false;
    state.contextMatches = true;
    state.participantRows = [
      { id: "p1", status: "joined" },
      { id: "p2", status: "joined" },
      { id: "p3", status: "joined" },
      { id: "p4", status: "left" },
    ];
    state.paymentRows = [
      { id: "pay-1", amount_cents: 1200 },
      { id: "pay-2", amount_cents: 1200 },
    ];
    state.refundEventRows = [];
    state.hostCancelSession.mockReset();
    state.hostCancelSession.mockResolvedValue({
      ok: true,
      data: { session_id: SESSION_ID, cancelled: true, reason: "other" },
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
    expect(state.hostCancelSession).not.toHaveBeenCalled();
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
    expect(previewPayload.preview.joined_count).toBe(3);
    expect(previewPayload.preview.paid_count).toBe(2);
    expect(previewPayload.preview.refund_total_cents).toBe(2400);
    expect(state.hostCancelSession).not.toHaveBeenCalled();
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
    expect(state.hostCancelSession).not.toHaveBeenCalled();

    // Step 3: Valid confirm_token runs the host cancel path and logs audit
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
    expect(state.hostCancelSession).toHaveBeenCalledWith(expect.anything(), {
      session_id: SESSION_ID,
      reason: "other",
      note: reason,
      confirm: true,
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

  it("excludes payments already recorded as refunded from the preview refund total", async () => {
    state.refundEventRows = [{ payment_id: "pay-1" }];
    const preview: any = await wrapTool(adminSessionActionTool as any).handler(
      { action: "cancel", session_id: SESSION_ID, reason: "Venue closed for resurfacing works" },
      makeCtx(),
    );
    const body = JSON.parse(preview.content[0].text);
    expect(body.preview.paid_count).toBe(1);
    expect(body.preview.refund_total_cents).toBe(1200);
  });

  it("refuses a replayed confirm_token and does not cancel twice", async () => {
    const wrapped = wrapTool(adminSessionActionTool as any);
    const reason = "Severe lightning warning at Kallang Cage";
    const preview: any = await wrapped.handler({ action: "cancel", session_id: SESSION_ID, reason }, makeCtx());
    const token = JSON.parse(preview.content[0].text).confirm_token;
    const input = { action: "cancel", session_id: SESSION_ID, reason, confirm_token: token };
    expect((await wrapped.handler(input, makeCtx())).isError).toBeUndefined();
    const replay: any = await wrapped.handler(input, makeCtx());
    expect(replay.content[0].text).toContain("[confirm_token_used] admin_session_action:");
    expect(state.hostCancelSession).toHaveBeenCalledTimes(1);
  });

  it("surfaces a host cancel refusal instead of reporting success", async () => {
    state.hostCancelSession.mockResolvedValueOnce({ ok: false, code: "session_cancelled", message: "This session has already been cancelled." });
    const wrapped = wrapTool(adminSessionActionTool as any);
    const reason = "Severe lightning warning at Kallang Cage";
    const preview: any = await wrapped.handler({ action: "cancel", session_id: SESSION_ID, reason }, makeCtx());
    const token = JSON.parse(preview.content[0].text).confirm_token;
    const res: any = await wrapped.handler({ action: "cancel", session_id: SESSION_ID, reason, confirm_token: token }, makeCtx());
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("[session_cancelled]");
  });

  it("reports success with audit_failed:true when the audit write fails after the cancel", async () => {
    state.auditFails = true;
    const wrapped = wrapTool(adminSessionActionTool as any);
    const reason = "Severe lightning warning at Kallang Cage";
    const preview: any = await wrapped.handler({ action: "cancel", session_id: SESSION_ID, reason }, makeCtx());
    const token = JSON.parse(preview.content[0].text).confirm_token;
    const res: any = await wrapped.handler({ action: "cancel", session_id: SESSION_ID, reason, confirm_token: token }, makeCtx());
    expect(res.isError).toBeUndefined();
    expect(JSON.parse(res.content[0].text).audit_failed).toBe(true);
  });

  it("refuses when the MCP identity does not match the active request", async () => {
    state.contextMatches = false;
    const res: any = await wrapTool(adminSessionActionTool as any).handler(
      { action: "cancel", session_id: SESSION_ID, reason: "Severe lightning warning at Kallang Cage" },
      makeCtx(),
    );
    expect(res.content[0].text).toContain("[auth_context_mismatch]");
    expect(state.hostCancelSession).not.toHaveBeenCalled();
  });

  it("throws when the service signing secret is missing", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    await expect(
      adminSessionActionTool.handler(
        { action: "cancel", session_id: SESSION_ID, reason: "Severe lightning warning at Kallang Cage" } as any,
        makeCtx() as any,
      ),
    ).rejects.toThrow(/service key not configured/);
  });
});

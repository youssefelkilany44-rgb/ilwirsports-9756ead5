import { beforeEach, describe, expect, it, vi } from "vitest";

const ORDER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ACTOR = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const REASON = "Verified paid competition entry";
const TOKEN = "test-confirm-token-long-enough";
const h = vi.hoisted(() => ({
  contextMatches: true,
  requireAdmin: vi.fn(),
  retry: vi.fn(),
  serviceClient: vi.fn(),
  audit: vi.fn(),
  approve: vi.fn(), reject: vi.fn(), payoutPaid: vi.fn(), payoutFailed: vi.fn(), replay: vi.fn(),
}));

// Keep the actual registered input schema and handler; replace only transport.
vi.mock("@lovable.dev/mcp-js", () => ({ defineTool: (definition: unknown) => definition }));
vi.mock("@/lib/admin.functions", () => ({ approveManualPayment: h.approve, rejectManualPayment: h.reject }));
vi.mock("@/lib/payouts.functions", () => ({ markOrganizerPayoutPaid: h.payoutPaid, markOrganizerPayoutFailed: h.payoutFailed }));
vi.mock("@/lib/hitpay-replay.functions", () => ({ replayHitpayCompletedWebhook: h.replay }));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  requireAdmin: h.requireAdmin,
  supabaseServiceRole: h.serviceClient,
  errorResult: (message: string, code = "tool_error") => ({ isError: true, structuredContent: { error: { code, message } } }),
  guardError: (guard: { code: string; error: string }) => ({ isError: true, structuredContent: { error: { code: guard.code, message: guard.error } } }),
  jsonResult: (payload: unknown) => ({ structuredContent: payload }),
}));
vi.mock("@/lib/mcp/tools/_admin-pulse", () => ({ requestMatchesStaffContext: () => h.contextMatches }));
vi.mock("@/lib/mcp/tools/_admin-audit", () => ({ logAdminMutation: h.audit }));
vi.mock("@/lib/order-recovery.server", () => ({ retryCompetitionFulfilmentForAdmin: h.retry }));

import tool from "@/lib/mcp/tools/admin-payments-action";
const action = tool as unknown as { inputSchema: Record<string, any>; handler: (input: any, context: any) => Promise<any> };
const ctx = { isAuthenticated: () => true, getUserId: () => ACTOR, getToken: () => "unit-test-token" };
const invoke = (input: Record<string, unknown>) => action.handler(input, ctx);

beforeEach(() => {
  vi.clearAllMocks();
  h.contextMatches = true;
  h.requireAdmin.mockResolvedValue({ ok: true, userId: ACTOR });
  h.retry.mockResolvedValue({ phase: "preview", order_id: ORDER, confirm_token: TOKEN,
    summary: { eligible: true, reason: "Paid competition entry can be fulfilled.", status: "paid", binding_kind: "flex_entry" } });
});

describe("MCP admin_payments_action retry_fulfilment dispatch", () => {
  it("registers the action in the actual tool schema", () => {
    expect(action.inputSchema.action.safeParse("retry_fulfilment").success).toBe(true);
    expect(action.inputSchema.action.safeParse("unknown_action").success).toBe(false);
    expect(action.inputSchema.reason.safeParse("short").success).toBe(false);
    expect(action.inputSchema.order_id.safeParse(ORDER).success).toBe(true);
  });

  it("returns the authorized preview without calling any direct mutation", async () => {
    const result = await invoke({ action: "retry_fulfilment", order_id: ORDER, reason: REASON });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ phase: "preview", order_id: ORDER, confirm_token: TOKEN, summary: { eligible: true } });
    expect(h.retry).toHaveBeenCalledWith({ order_id: ORDER, reason: REASON, confirm_token: undefined }, ACTOR);
    expect(h.serviceClient).not.toHaveBeenCalled();
    expect(h.audit).not.toHaveBeenCalled();
    for (const mutation of [h.approve, h.reject, h.payoutPaid, h.payoutFailed, h.replay]) expect(mutation).not.toHaveBeenCalled();
  });

  it("forwards the same order, reason, token, and authenticated actor on confirmation", async () => {
    h.retry.mockResolvedValue({ phase: "completed", order_id: ORDER, fulfilled: true, skipped: false });
    const result = await invoke({ action: "retry_fulfilment", order_id: ORDER, reason: REASON, confirm_token: TOKEN });
    expect(result.structuredContent).toEqual({ phase: "completed", order_id: ORDER, fulfilled: true, skipped: false });
    expect(h.retry).toHaveBeenCalledWith({ order_id: ORDER, reason: REASON, confirm_token: TOKEN }, ACTOR);
    expect(h.serviceClient).not.toHaveBeenCalled();
  });

  it("returns a retryable capacity error and never reports completion", async () => {
    h.retry.mockRejectedValueOnce(new Error("[competition_entitlement_failed] competition_tournament_capacity_unavailable: retry when a place opens; request a fresh recovery preview"));
    const result = await invoke({ action: "retry_fulfilment", order_id: ORDER, reason: REASON, confirm_token: TOKEN });
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error).toMatchObject({
      code: "payment_action_failed", message: expect.stringMatching(/capacity_unavailable.*retry.*fresh recovery preview/i),
    });
    expect(result.structuredContent.phase).toBeUndefined();
  });

  it("refuses missing order IDs and unauthorized or mismatched identities before the shared helper", async () => {
    const missing = await invoke({ action: "retry_fulfilment", reason: REASON });
    expect(missing.isError).toBe(true);
    expect(missing.structuredContent.error.code).toBe("invalid_input");
    h.requireAdmin.mockResolvedValueOnce({ ok: false, code: "forbidden", error: "Admin access required" });
    const denied = await invoke({ action: "retry_fulfilment", order_id: ORDER, reason: REASON });
    expect(denied.isError).toBe(true);
    expect(denied.structuredContent.error.code).toBe("forbidden");
    h.contextMatches = false;
    const mismatch = await invoke({ action: "retry_fulfilment", order_id: ORDER, reason: REASON });
    expect(mismatch.isError).toBe(true);
    expect(mismatch.structuredContent.error.code).toBe("auth_context_mismatch");
    expect(h.retry).not.toHaveBeenCalled();
  });

  it.each(["confirm_token_expired", "confirm_token_stale"])("returns a structured error for %s, with no success", async (code) => {
    h.retry.mockRejectedValueOnce(new Error(`[${code}] Request a fresh recovery preview`));
    const result = await invoke({ action: "retry_fulfilment", order_id: ORDER, reason: REASON, confirm_token: TOKEN });
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error).toMatchObject({ code: "payment_action_failed", message: expect.stringContaining(code) });
    expect(result.structuredContent.phase).toBeUndefined();
    expect(h.serviceClient).not.toHaveBeenCalled();
    expect(h.audit).not.toHaveBeenCalled();
  });
});

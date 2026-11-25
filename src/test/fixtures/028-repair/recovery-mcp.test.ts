import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ORDER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ACTOR = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const REASON = "Verified paid competition entry";
let token: string;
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
import { issueConfirmToken } from "@/lib/mcp/tools/_confirm-token";
const action = tool as unknown as { inputSchema: Record<string, any>; handler: (input: any, context: any) => Promise<any> };
const ctx = { isAuthenticated: () => true, getUserId: () => ACTOR, getToken: () => "unit-test-token" };
const invoke = (input: Record<string, unknown>) => action.handler(input, ctx);

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "synthetic-recovery-fixture-signing-key");
  token = issueConfirmToken({
    actorId: ACTOR,
    tool: "retryOrderCompetitionFulfilment",
    target: ORDER,
    fingerprint: "a".repeat(64),
  });
  h.contextMatches = true;
  h.requireAdmin.mockResolvedValue({ ok: true, userId: ACTOR });
  h.retry.mockResolvedValue({
    phase: "preview",
    order_id: ORDER,
    confirm_token: token,
    summary: { eligible: true, reason: "Paid competition entry can be fulfilled.", status: "paid", binding_kind: "flex_entry" } });
});

afterEach(() => vi.unstubAllEnvs());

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
    expect(result.structuredContent.payment_action).toMatchObject({
      action: "retry_fulfilment",
      recovery: {
        phase: "preview",
        order_id: ORDER,
        confirm_token: token,
        summary: { eligible: true },
      },
    });
    expect(h.retry).toHaveBeenCalledWith({ order_id: ORDER, reason: REASON, confirm_token: undefined }, ACTOR);
    expect(h.serviceClient).not.toHaveBeenCalled();
    expect(h.audit).not.toHaveBeenCalled();
    for (const mutation of [h.approve, h.reject, h.payoutPaid, h.payoutFailed, h.replay]) expect(mutation).not.toHaveBeenCalled();
  });

  it("forwards the same order, reason, token, and authenticated actor on confirmation", async () => {
    h.retry.mockResolvedValue({ phase: "completed", order_id: ORDER, fulfilled: true, skipped: false });
    const result = await invoke({
      action: "retry_fulfilment",
      order_id: ORDER,
      reason: REASON,
      confirm_token: token,
    });
    expect(result.structuredContent).toEqual({
      payment_action: {
        action: "retry_fulfilment",
        recovery: { phase: "completed", order_id: ORDER, fulfilled: true, skipped: false },
      },
    });
    expect(h.retry).toHaveBeenCalledWith(
      { order_id: ORDER, reason: REASON, confirm_token: token },
      ACTOR,
    );
    expect(h.serviceClient).not.toHaveBeenCalled();
  });

  it("requires reconciliation after an unverified recovery exception and never reports completion", async () => {
    h.retry.mockRejectedValueOnce(new Error("[competition_entitlement_failed] competition_tournament_capacity_unavailable: retry when a place opens; request a fresh recovery preview"));
    const result = await invoke({
      action: "retry_fulfilment",
      order_id: ORDER,
      reason: REASON,
      confirm_token: token,
    });
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error).toMatchObject({
      code: "payment_action_unverified",
      outcome: "unverified",
      message:
        "The action may already have taken effect. Verify the current payment, order and provider state before retrying.",
      trace_id: expect.stringMatching(
        /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/,
      ),
    });
    expect(result.structuredContent.payment_action).toBeUndefined();
    expect(JSON.stringify(result)).not.toContain("capacity_unavailable");
    expect(h.retry).toHaveBeenCalledTimes(1);
    expect(h.serviceClient).not.toHaveBeenCalled();
    expect(h.audit).not.toHaveBeenCalled();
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

  it.each(["confirm_token_expired", "confirm_token_stale"])(
    "does not infer a safe retry from an untyped %s exception",
    async (code) => {
    h.retry.mockRejectedValueOnce(new Error(`[${code}] Request a fresh recovery preview`));
      const result = await invoke({
        action: "retry_fulfilment",
        order_id: ORDER,
        reason: REASON,
        confirm_token: token,
      });
    expect(result.isError).toBe(true);
      expect(result.structuredContent.error).toMatchObject({
        code: "payment_action_unverified",
        outcome: "unverified",
        message:
          "The action may already have taken effect. Verify the current payment, order and provider state before retrying.",
      });
      expect(JSON.stringify(result)).not.toContain(code);
      expect(h.retry).toHaveBeenCalledTimes(1);
      expect(result.structuredContent.payment_action).toBeUndefined();
    expect(h.serviceClient).not.toHaveBeenCalled();
    expect(h.audit).not.toHaveBeenCalled();
  });
});

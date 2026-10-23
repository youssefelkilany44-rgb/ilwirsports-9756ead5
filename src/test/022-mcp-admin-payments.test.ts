import type { ToolContext } from "@lovable.dev/mcp-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import adminPaymentsActionTool from "@/lib/mcp/tools/admin-payments-action";
import adminPaymentsHealthTool from "@/lib/mcp/tools/admin-payments-health";

// Obviously-fake fixtures, built by concatenation so the push secret-scan stays strict (Phase C).
const FAKE_SANDBOX_KEY = ["sk", "test", "fixture-not-a-real-key"].join("_");
const FAKE_LIVE_KEY = ["sk", "live", "fixture-not-a-real-key"].join("_");

const state = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  supabaseServiceRole: vi.fn(),
  approveManualPayment: vi.fn(),
  rejectManualPayment: vi.fn(),
  markOrganizerPayoutPaid: vi.fn(),
  markOrganizerPayoutFailed: vi.fn(),
  replayHitpayCompletedWebhook: vi.fn(),
  checkHitpayBootStatus: vi.fn(),
  auditRows: [] as Array<{ table: string; row: Record<string, unknown> }>,
}));

vi.mock("@/lib/admin.functions", () => ({
  approveManualPayment: state.approveManualPayment,
  rejectManualPayment: state.rejectManualPayment,
}));

vi.mock("@/lib/payouts.functions", () => ({
  markOrganizerPayoutPaid: state.markOrganizerPayoutPaid,
  markOrganizerPayoutFailed: state.markOrganizerPayoutFailed,
}));

vi.mock("@/lib/hitpay-replay.functions", () => ({
  replayHitpayCompletedWebhook: state.replayHitpayCompletedWebhook,
}));

vi.mock("@/lib/hitpay-mode", () => ({
  checkHitpayBootStatus: state.checkHitpayBootStatus,
}));

vi.mock("@/lib/mcp/tools/_admin", () => ({
  requireAdmin: state.requireAdmin,
  supabaseServiceRole: state.supabaseServiceRole,
  guardError: (guard: { code: string; error: string }) => ({
    content: [{ type: "text", text: `[${guard.code}] ${guard.error}` }],
    structuredContent: { error: { code: guard.code, message: guard.error } },
    isError: true,
  }),
  errorResult: (message: string, code = "tool_error") => ({
    content: [{ type: "text", text: `[${code}] ${message}` }],
    structuredContent: { error: { code, message } },
    isError: true,
  }),
  jsonResult: (payload: unknown) => ({
    content: [{ type: "text", text: JSON.stringify(payload) }],
    structuredContent: payload,
  }),
}));

function ctx(userId = "admin-user-1"): ToolContext {
  return {
    isAuthenticated: () => true,
    getUserId: () => userId,
    getToken: () => "token-admin",
  } as unknown as ToolContext;
}

const invokePaymentsActionTool = (
  input: Record<string, unknown>,
  context: ToolContext = ctx(),
) => (adminPaymentsActionTool.handler as any)(input, context);

const invokePaymentsHealthTool = (
  input: Record<string, unknown>,
  context: ToolContext = ctx(),
) => (adminPaymentsHealthTool.handler as any)(input, context);

const PAYMENT_ID = "44444444-4444-4444-8444-444444444444";
const PAYOUT_ID = "55555555-5555-4555-8555-555555555555";
const ORDER_ID = "66666666-6666-4666-8666-666666666666";

describe("T065 MCP admin_payments_action & admin_payments_health", () => {
  beforeEach(() => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-secret-key";
    state.auditRows = [];

    state.requireAdmin.mockReset().mockResolvedValue({
      ok: true,
      userId: "admin-user-1",
    });

    state.supabaseServiceRole.mockReset().mockImplementation(() => ({
      from: (table: string) => ({
        insert: (row: Record<string, unknown>) => {
          state.auditRows.push({ table, row });
          return Promise.resolve({ data: null, error: null });
        },
      }),
    }));

    state.approveManualPayment.mockReset().mockResolvedValue({ ok: true });
    state.rejectManualPayment.mockReset().mockResolvedValue({ ok: true });
    state.markOrganizerPayoutPaid.mockReset().mockResolvedValue({ ok: true });
    state.markOrganizerPayoutFailed.mockReset().mockResolvedValue({ ok: true });
    state.replayHitpayCompletedWebhook.mockReset().mockResolvedValue({
      ok: true,
      http_status: 200,
    });

    state.checkHitpayBootStatus.mockReset().mockReturnValue({
      mode: "sandbox",
      hasApiKey: true,
      hasSalt: true,
      ready: true,
      issues: [],
      environments: {
        sandbox: { apiKey: true, salt: true, webhookSalt: true },
        live: { apiKey: false, salt: false, webhookSalt: false },
      },
      sharedVarsPresent: false,
    });
  });

  it("refuses non-admin players on both admin_payments_action and admin_payments_health", async () => {
    state.requireAdmin.mockResolvedValue({
      ok: false,
      code: "forbidden",
      error: "Admin access required (role='admin')",
    });

    const actRes = await invokePaymentsActionTool(
      {
        action: "approve_manual",
        payment_id: PAYMENT_ID,
        reason: "Player trying to approve own payment",
      },
      ctx("player-user-1"),
    );
    expect(actRes.isError).toBe(true);
    expect((actRes.structuredContent as any)?.error?.code).toBe("forbidden");
    expect(state.approveManualPayment).not.toHaveBeenCalled();

    const healthRes = await invokePaymentsHealthTool(
      {
        reason: "Player trying to inspect payment rail health",
      },
      ctx("player-user-1"),
    );
    expect(healthRes.isError).toBe(true);
    expect((healthRes.structuredContent as any)?.error?.code).toBe("forbidden");
    expect(state.checkHitpayBootStatus).not.toHaveBeenCalled();
  });

  it("requires preview -> confirm_token for approve_manual, mark_payout, and retry_webhook and writes audit rows", async () => {
    const approvePreview = await invokePaymentsActionTool(
      {
        action: "approve_manual",
        payment_id: PAYMENT_ID,
        reason: "Verified bank receipt match for order",
      },
      ctx(),
    );
    expect(approvePreview.isError).toBeFalsy();
    const approveToken = (approvePreview.structuredContent as any).confirm_token;
    expect(state.approveManualPayment).not.toHaveBeenCalled();

    const approveConfirm = await invokePaymentsActionTool(
      {
        action: "approve_manual",
        payment_id: PAYMENT_ID,
        reason: "Verified bank receipt match for order",
        confirm_token: approveToken,
      },
      ctx(),
    );
    expect((approveConfirm.structuredContent as any).ok).toBe(true);
    expect(state.approveManualPayment).toHaveBeenCalledWith({
      data: {
        payment_id: PAYMENT_ID,
      },
    });

    const payoutPreview = await invokePaymentsActionTool(
      {
        action: "mark_payout",
        payout_id: PAYOUT_ID,
        payout_status: "paid",
        payout_reference: "DUITNOW-REF-9001",
        reason: "Settled organizer payout via DuitNow",
      },
      ctx(),
    );
    const payoutConfirm = await invokePaymentsActionTool(
      {
        action: "mark_payout",
        payout_id: PAYOUT_ID,
        payout_status: "paid",
        payout_reference: "DUITNOW-REF-9001",
        reason: "Settled organizer payout via DuitNow",
        confirm_token: (payoutPreview.structuredContent as any).confirm_token,
      },
      ctx(),
    );
    expect((payoutConfirm.structuredContent as any).ok).toBe(true);
    expect(state.markOrganizerPayoutPaid).toHaveBeenCalledWith({
      data: {
        payoutId: PAYOUT_ID,
        payoutReference: "DUITNOW-REF-9001",
        notes: "Settled organizer payout via DuitNow",
      },
    });

    const retryPreview = await invokePaymentsActionTool(
      {
        action: "retry_webhook",
        order_id: ORDER_ID,
        reason: "Replay sandbox HitPay webhook after transient timeout",
      },
      ctx(),
    );
    const retryConfirm = await invokePaymentsActionTool(
      {
        action: "retry_webhook",
        order_id: ORDER_ID,
        reason: "Replay sandbox HitPay webhook after transient timeout",
        confirm_token: (retryPreview.structuredContent as any).confirm_token,
      },
      ctx(),
    );
    expect((retryConfirm.structuredContent as any).ok).toBe(true);
    expect(state.replayHitpayCompletedWebhook).toHaveBeenCalledWith({
      data: {
        orderId: ORDER_ID,
        status: undefined,
      },
    });
    expect(state.auditRows).toHaveLength(3);
  });

  it("returns HitPay mode and boolean secret presence by name without leaking secret values", async () => {
    process.env.HITPAY_SANDBOX_API_KEY = FAKE_SANDBOX_KEY;
    process.env.HITPAY_LIVE_API_KEY = FAKE_LIVE_KEY;

    const res = await invokePaymentsHealthTool(
      {
        reason: "Pre-flight check of HitPay credential presence",
      },
      ctx(),
    );

    expect(res.isError).toBeFalsy();
    const rawText = JSON.stringify(res);
    expect(rawText).not.toContain(FAKE_SANDBOX_KEY);
    expect(rawText).not.toContain(FAKE_LIVE_KEY);

    const body = res.structuredContent as any;
    expect(body.ok).toBe(true);
    expect(body.mode).toBe("sandbox");
    expect(body.live_credentials_present).toBe(false);
    expect(body.sandbox_credentials_present).toBe(true);
    expect(body.secret_names).toEqual({
      sandbox: {
        HITPAY_SANDBOX_API_KEY: true,
        HITPAY_SANDBOX_SALT: true,
        HITPAY_SANDBOX_WEBHOOK_SALT: true,
      },
      live: {
        HITPAY_LIVE_API_KEY: false,
        HITPAY_LIVE_SALT: false,
        HITPAY_LIVE_WEBHOOK_SALT: false,
      },
    });
  });
});

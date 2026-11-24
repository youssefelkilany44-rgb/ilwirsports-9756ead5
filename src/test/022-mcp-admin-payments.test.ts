import type { ToolContext } from "@lovable.dev/mcp-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import adminPaymentsActionTool from "@/lib/mcp/tools/admin-payments-action";
import adminPaymentsHealthTool from "@/lib/mcp/tools/admin-payments-health";

// Obviously-fake fixtures, built by concatenation so the push secret-scan stays strict (Phase C).
const FAKE_SANDBOX_KEY = ["sk", "test", "fixture-not-a-real-key"].join("_");
const FAKE_LIVE_KEY = ["sk", "live", "fixture-not-a-real-key"].join("_");

const state = vi.hoisted(() => ({
  usedNonces: new Set<string>(),
  auditFails: false,
  contextMatches: true,
  requireAdmin: vi.fn(),
  supabaseServiceRole: vi.fn(),
  approveManualPayment: vi.fn(),
  rejectManualPayment: vi.fn(),
  markOrganizerPayoutPaid: vi.fn(),
  markOrganizerPayoutFailed: vi.fn(),
  replayHitpayCompletedWebhook: vi.fn(),
  checkHitpayBootStatus: vi.fn(),
  saltCandidateReport: vi.fn(),
  resolveHitpayCurrentMode: vi.fn(),
  resolveHitpayRuntime: vi.fn(),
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
  saltCandidateReport: state.saltCandidateReport,
}));
vi.mock("@/lib/hitpay-runtime.server", () => ({
  resolveHitpayCurrentMode: state.resolveHitpayCurrentMode,
  resolveHitpayRuntime: state.resolveHitpayRuntime,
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

vi.mock("@/lib/mcp/tools/_admin-pulse", () => ({
  requestMatchesStaffContext: () => state.contextMatches,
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

const FIXTURES: Record<string, Record<string, unknown>> = {
  payments: {
    id: "44444444-4444-4444-8444-444444444444",
    order_id: "66666666-6666-4666-8666-666666666666",
    amount_cents: 2500,
    currency: "MYR",
    status: "pending",
    user_id: "77777777-7777-4777-8777-777777777777",
  },
  profiles: { display_name: "Aisha Rahman" },
  organizer_payouts: {
    id: "55555555-5555-4555-8555-555555555555",
    status: "pending",
    gross_cents: 10000,
    commission_cents: 1000,
    net_cents: 9000,
    order_count: 3,
    organizer_user_id: "88888888-8888-4888-8888-888888888888",
  },
  orders: {
    id: "66666666-6666-4666-8666-666666666666",
    status: "pending",
    total_cents: 2500,
    currency: "MYR",
    user_id: "77777777-7777-4777-8777-777777777777",
  },
};

const PAYMENT_ID = "44444444-4444-4444-8444-444444444444";
const PAYOUT_ID = "55555555-5555-4555-8555-555555555555";
const ORDER_ID = "66666666-6666-4666-8666-666666666666";

describe("T065 MCP admin_payments_action & admin_payments_health", () => {
  afterEach(()=>vi.unstubAllEnvs());
  beforeEach(() => {
    for(const name of ["HITPAY_SANDBOX_API_KEY","HITPAY_SANDBOX_SALT","HITPAY_SANDBOX_WEBHOOK_SALT"])vi.stubEnv(name,"fixture-present");
    for(const name of ["HITPAY_LIVE_API_KEY","HITPAY_LIVE_SALT","HITPAY_LIVE_WEBHOOK_SALT"])vi.stubEnv(name,"");
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-secret-key";
    state.auditRows = [];
    state.usedNonces = new Set();
    state.auditFails = false;
    state.contextMatches = true;

    state.requireAdmin.mockReset().mockResolvedValue({
      ok: true,
      userId: "admin-user-1",
    });

    state.supabaseServiceRole.mockReset().mockImplementation(() => ({
      from: (table: string) => ({
        select: () => ({
          eq: () => ({
            maybeSingle: () => Promise.resolve({ data: FIXTURES[table] ?? null, error: null }),
          }),
        }),
        insert: (row: Record<string, unknown>) => {
          if (table === "mcp_confirm_token_uses") {
            const nonce = String(row.nonce);
            if (state.usedNonces.has(nonce)) {
              return Promise.resolve({ data: null, error: { code: "23505", message: "duplicate key" } });
            }
            state.usedNonces.add(nonce);
            return Promise.resolve({ data: null, error: null });
          }
          if (table === "store_audit_log" && state.auditFails) {
            return Promise.resolve({ data: null, error: { code: "XX000", message: "audit down" } });
          }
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
    // T250: the health tool now reports salt fingerprints so the owner can prove
    // the environment holds the endpoint's salt without printing it.
    state.saltCandidateReport.mockReset().mockResolvedValue([
      { name: "HITPAY_SANDBOX_WEBHOOK_SALT", fingerprint: "a1b2c3", length: 32 },
    ]);
    state.resolveHitpayCurrentMode.mockReset().mockResolvedValue({
      mode: "sandbox", modeSource: "env",
    });
    state.resolveHitpayRuntime.mockReset().mockImplementation(({mode}: {mode: string}) => {
      if (mode === "sandbox") return Promise.resolve({credentialSource:"env"});
      return Promise.reject(new Error("No live credentials"));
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
        HITPAY_LIVE_API_KEY: true,
        HITPAY_LIVE_SALT: false,
        HITPAY_LIVE_WEBHOOK_SALT: false,
      },
    });
  });

  it("validates diagnostic shape, strips unexpected credential fields and labels fingerprints as environment-only",async()=>{
    state.saltCandidateReport.mockResolvedValue([{name:"HITPAY_SANDBOX_WEBHOOK_SALT",fingerprint:"a1b2c3",length:32,value:"PRIVATE_SALT"}]);
    const r=await invokePaymentsHealthTool({reason:"Check local configuration metadata"});
    expect(r.isError).toBeFalsy();
    expect(r.structuredContent.salt_fingerprint_scope).toBe("environment_only");
    expect(r.structuredContent.salt_fingerprints.event).toEqual([{name:"HITPAY_SANDBOX_WEBHOOK_SALT",fingerprint:"a1b2c3",length:32}]);
    expect(JSON.stringify(r)).not.toContain("PRIVATE_SALT");
    state.saltCandidateReport.mockResolvedValue([{name:"PRIVATE_SALT",fingerprint:"not-valid",length:32}]);
    const denied=await invokePaymentsHealthTool({reason:"Check invalid diagnostic metadata"});
    expect(denied.structuredContent.error.code).toBe("backend_unavailable");
    expect(JSON.stringify(denied)).not.toContain("PRIVATE_SALT");
  });
  it("distinguishes exact variable presence, unavailable probes and private audit text",async()=>{
    for(const name of ["HITPAY_SANDBOX_API_KEY","HITPAY_SANDBOX_SALT","HITPAY_SANDBOX_WEBHOOK_SALT"])vi.stubEnv(name,"");
    const r=await invokePaymentsHealthTool({reason:"PRIVATE_REQUEST_TEXT"});
    expect(r.structuredContent.secret_names.sandbox).toEqual({HITPAY_SANDBOX_API_KEY:false,HITPAY_SANDBOX_SALT:false,HITPAY_SANDBOX_WEBHOOK_SALT:false});
    expect(r.structuredContent.environments.sandbox.apiKey).toBe(true);
    expect(r.structuredContent.runtime.live).toEqual({state:"unavailable",ready:false,credential_source:null});
    expect(JSON.stringify(r)).not.toContain("PRIVATE_REQUEST_TEXT");
  });
  it("uses actual owner settings and Vault readiness over stale sandbox environment", async () => {
    state.resolveHitpayCurrentMode.mockResolvedValue({
      mode: "live", modeSource: "settings",
    });
    state.resolveHitpayRuntime.mockImplementation(({mode}: {mode:string}) => {
      if (mode === "live") return Promise.resolve({credentialSource:"vault"});
      return Promise.resolve({credentialSource:"env"});
    });
    const res = await invokePaymentsHealthTool({
      reason: "Verify active live mode differs from environment boot fallback",
    });
    const body = res.structuredContent as any;
    expect(body.mode).toBe("live");
    expect(body.ready).toBe(true);
    expect(body.environment_mode).toBe("sandbox");
    expect(body.environment_ready).toBe(true);
    expect(body.runtime.mode_source).toBe("settings");
    expect(body.runtime.live).toEqual({state:"resolved",ready:true,credential_source:"vault"});
    expect(body.secret_names.live.HITPAY_LIVE_API_KEY).toBe(false);
    expect(body.credential_presence_scope).toBe("environment_only");
    expect(JSON.stringify(body)).not.toContain(FAKE_LIVE_KEY);
  });

  it("fails closed if the authoritative settings resolver is unavailable", async () => {
    state.resolveHitpayCurrentMode.mockRejectedValue(new Error("settings offline"));
    const res = await invokePaymentsHealthTool({
      reason: "Refuse to guess payment mode from ambient variables",
    });
    const body = res.structuredContent as any;
    expect(body.mode).toBeNull();
    expect(body.ready).toBe(false);
    expect(body.environment_mode).toBe("sandbox");
    expect(body.runtime.available).toBe(false);
  });

  it("refuses a replayed confirm_token (single-use) for the same action", async () => {
    const input = {"action":"approve_manual","payment_id":"44444444-4444-4444-8444-444444444444","reason":"Verified bank receipt match for order"};
    const preview = await invokePaymentsActionTool(input);
    const confirmed = { ...input, confirm_token: (preview.structuredContent as any).confirm_token };
    expect(((await invokePaymentsActionTool(confirmed)).structuredContent as any).ok).toBe(true);
    const replay = await invokePaymentsActionTool(confirmed);
    expect((replay.structuredContent as any).error.code).toBe("confirm_token_used");
  });

  it("refuses a confirm_token whose parameters changed after preview", async () => {
    const input = {"action":"approve_manual","payment_id":"44444444-4444-4444-8444-444444444444","reason":"Verified bank receipt match for order"};
    const preview = await invokePaymentsActionTool(input);
    const res = await invokePaymentsActionTool({ ...input, ...{"notes":"changed"}, confirm_token: (preview.structuredContent as any).confirm_token });
    expect(res.isError).toBe(true);
    expect((res.structuredContent as any).error.code).toMatch(/^confirm_token_/);
  });

  it("refuses a confirm_token minted for another admin", async () => {
    const input = {"action":"approve_manual","payment_id":"44444444-4444-4444-8444-444444444444","reason":"Verified bank receipt match for order"};
    const preview = await invokePaymentsActionTool(input, ctx("admin-user-1"));
    state.requireAdmin.mockResolvedValueOnce({ ok: true, userId: "admin-user-2" });
    const res = await invokePaymentsActionTool({ ...input, confirm_token: (preview.structuredContent as any).confirm_token }, ctx("admin-user-2"));
    expect((res.structuredContent as any).error.code).toBe("confirm_token_invalid");
  });

  it("reports ok with audit_failed:true when the audit write fails after the mutation succeeded", async () => {
    state.auditFails = true;
    const input = {"action":"approve_manual","payment_id":"44444444-4444-4444-8444-444444444444","reason":"Verified bank receipt match for order"};
    const preview = await invokePaymentsActionTool(input);
    const res = await invokePaymentsActionTool({ ...input, confirm_token: (preview.structuredContent as any).confirm_token });
    expect(res.isError).toBeFalsy();
    expect((res.structuredContent as any).ok).toBe(true);
    expect((res.structuredContent as any).audit_failed).toBe(true);
  });

  it("refuses when the MCP identity does not match the active request", async () => {
    state.contextMatches = false;
    const res = await invokePaymentsActionTool({"action":"approve_manual","payment_id":"44444444-4444-4444-8444-444444444444","reason":"Verified bank receipt match for order"});
    expect((res.structuredContent as any).error.code).toBe("auth_context_mismatch");
  });

  it("throws when the service signing secret is missing", async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    await expect(invokePaymentsActionTool({"action":"approve_manual","payment_id":"44444444-4444-4444-8444-444444444444","reason":"Verified bank receipt match for order"})).rejects.toThrow(/service key not configured/);
  });

  it("preview shows the record with a masked payer and never the full name", async () => {
    const res = await invokePaymentsActionTool({ action: "approve_manual", payment_id: PAYMENT_ID, reason: "Verified bank receipt match for order" });
    const body = res.structuredContent as any;
    expect(body.preview.record).toMatchObject({ amount_cents: 2500, currency: "MYR", state: "pending", payer: "A•••" });
    expect(JSON.stringify(body)).not.toContain("Aisha Rahman");
  });

  it("drops retry_webhook amount/currency/payment_request_id params and whitelists the replay result", async () => {
    state.replayHitpayCompletedWebhook.mockResolvedValueOnce({
      ok: true,
      http_status: 200,
      body: "raw provider body with secrets",
      target_url: "https://provider.example/webhook",
    });
    const input = { action: "retry_webhook", order_id: ORDER_ID, reason: "Replay missed completed webhook for order" };
    const preview = await invokePaymentsActionTool(input);
    const res = await invokePaymentsActionTool({ ...input, confirm_token: (preview.structuredContent as any).confirm_token });
    expect((res.structuredContent as any).result).toEqual({ ok: true, http_status: 200 });
    expect(JSON.stringify(res.structuredContent)).not.toContain("raw provider body");
  });
});

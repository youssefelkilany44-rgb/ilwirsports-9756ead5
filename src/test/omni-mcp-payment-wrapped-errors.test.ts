// @vitest-environment node
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { defineMcp } from "@lovable.dev/mcp-js";
import { createTanStackMcpHandler } from "@lovable.dev/mcp-js/stacks/tanstack";
import action from "@/lib/mcp/tools/admin-payments-action";
import { paymentActionSuccessSchema } from "@/lib/mcp/payment-action-contracts.server";
import { wrapTool } from "@/lib/mcp/_telemetry";
import { issueConfirmToken } from "@/lib/mcp/tools/_confirm-token";

const services = vi.hoisted(() => ({
  guard: vi.fn(),
  db: vi.fn(),
  approve: vi.fn(),
  recovery: vi.fn(),
  audit: vi.fn(),
  telemetryRows: [] as Array<Record<string, unknown>>,
}));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  requireAdmin: services.guard,
  supabaseServiceRole: services.db,
}));
vi.mock("@/lib/mcp/tools/_admin-pulse", () => ({ requestMatchesStaffContext: () => true }));
vi.mock("@/lib/mcp/tools/_admin-audit", () => ({ logAdminMutation: services.audit }));
vi.mock("@/lib/admin.functions", () => ({ approveManualPayment: services.approve }));
vi.mock("@/lib/order-recovery.server", () => ({
  retryCompetitionFulfilmentForAdmin: services.recovery,
}));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
vi.mock("@/lib/staff-guard.server", () => ({ assertStaff: vi.fn() }));
vi.mock("@/lib/notify-best-effort", () => ({ notifyCustomerBestEffort: vi.fn() }));
vi.mock("@/lib/restock-reconciliation.server", () => ({ restockOrderItemsOrThrow: vi.fn() }));
vi.mock("@/lib/admin-order-paid.server", () => ({
  finishManualPaymentApproval: vi.fn(),
  markOrderPaidWithFallback: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: (table: string) => ({
      insert: async (row: Record<string, unknown>) => {
        if (table !== "mcp_tool_calls") throw new Error("Unexpected telemetry table");
        services.telemetryRows.push(row);
        return { error: null };
      },
    }),
  }),
}));

const ADMIN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const PAYER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const PAYMENT = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";
const ORDER = "dddddddd-dddd-4ddd-8ddd-ddddddddddd1";
const PRIVATE = "PRIVATE_PAYMENT_RESULT";
type Row = Record<string, unknown>;
interface Query {
  select(columns: string): Query;
  eq(column: string, value: unknown): Query;
  maybeSingle(): Promise<{ data: Row | null; error: null }>;
  insert(row: Row): Promise<{ error: null }>;
}
let rows: Record<string, Row>;
let nonceWrites: number;
const client = {
  from(table: string): Query {
    let selected: string[] = [];
    const builder: Query = {
      select: (columns) => ((selected = columns.split(",")), builder),
      eq: () => builder,
      maybeSingle: async () => ({
        data: rows[table]
          ? Object.fromEntries(selected.map((key) => [key, rows[table][key]]))
          : null,
        error: null,
      }),
      insert: async () => {
        if (table !== "mcp_confirm_token_uses") throw new Error("Unexpected mutation");
        nonceWrites += 1;
        return { error: null };
      },
    };
    return builder;
  },
};
const route = createTanStackMcpHandler(
  defineMcp({
    name: "ilwir-payment-action-wrapped-error-test",
    title: "Payment action output contract test",
    version: "1.0.0",
    metrics: false,
    instructions: "Isolated protocol contract checks; no real accounts or financial calls.",
    tools: [wrapTool(action)],
  }),
  { resourcePath: "/mcp" },
);
type RpcResult = {
  result?: {
    isError?: boolean;
    structuredContent?: Record<string, unknown>;
    tools?: Array<{ name: string; outputSchema?: { required?: string[] } }>;
  };
  error?: unknown;
};
async function invoke(method: string, params: unknown): Promise<RpcResult> {
  const response = await route({
    request: new Request("https://ilwirsports.app/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-06-18",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  });
  const raw = await response.text();
  expect(response.status, raw.slice(0, 500)).toBe(200);
  return JSON.parse(
    raw.startsWith("event:") || raw.startsWith("data:")
      ? raw
          .split("\n")
          .find((line) => line.startsWith("data:"))!
          .slice(5)
          .trim()
      : raw,
  );
}
const call = (extra: Row = {}) =>
  invoke("tools/call", {
    name: "admin_payments_action",
    arguments: {
      action: "approve_manual",
      payment_id: PAYMENT,
      reason: "Owner reviewed the receipt",
      ...extra,
    },
  });
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv(
    "SUPABASE_SERVICE_ROLE_KEY",
    "synthetic-unit-test-signing-key-never-a-real-credential",
  );
  services.guard.mockResolvedValue({ ok: true, userId: ADMIN });
  services.db.mockReturnValue(client);
  services.audit.mockResolvedValue(undefined);
  vi.stubEnv("SUPABASE_URL", "https://synthetic.invalid");
  services.telemetryRows.length = 0;
  nonceWrites = 0;
  rows = {
    payments: {
      id: PAYMENT,
      order_id: ORDER,
      amount_cents: 5000,
      currency: "MYR",
      status: "pending_review",
      user_id: PAYER,
      provider: "duitnow",
      provider_ref: "synthetic-receipt-object",
    },
    orders: {
      id: ORDER,
      total_cents: 5000,
      currency: "MYR",
      status: "pending_review",
      user_id: PAYER,
    },
    profiles: { id: PAYER, display_name: "Test Payer" },
  };
  services.approve.mockImplementation(async () => {
    rows.payments.status = "succeeded";
    rows.orders.status = "paid";
    return { ok: true };
  });
  services.recovery.mockResolvedValue({
    phase: "preview",
    order_id: ORDER,
    confirm_token: issueConfirmToken({
      actorId: ADMIN,
      tool: "retryOrderCompetitionFulfilment",
      target: ORDER,
      fingerprint: "a".repeat(64),
    }),
    summary: {
      eligible: true,
      reason: "Paid competition entry can be fulfilled.",
      status: "paid",
      binding_kind: "flex_entry",
    },
  });
});
afterEach(() => vi.unstubAllEnvs());

const TRACE = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1";
async function previewToken(): Promise<string> {
  const first = await call();
  const shown = paymentActionSuccessSchema.parse(first.result?.structuredContent?.payment_action);
  if (!("mode" in shown) || shown.mode !== "preview") throw new Error("Expected signed preview");
  return shown.confirm_token;
}
function expectUnverified(body: RpcResult, traceId: string | null) {
  expect(body.error).toBeUndefined();
  expect(body.result?.isError).toBe(true);
  expect(body.result?.structuredContent).toEqual({
    error: {
      code: "payment_action_unverified",
      outcome: "unverified",
      trace_id: traceId,
      message: "The operation may already have taken effect. Its outcome could not be verified.",
      hint: "Verify the current state and authoritative receipt before any retry. Do not repeat the mutation while its outcome is unknown.",
    },
  });
  expect(JSON.stringify(body)).not.toMatch(/PRIVATE|Retry once|payment_action":/);
}

describe("production telemetry wrapper around the real payment adapter and installed SDK", () => {
  it("retains the required success schema and a real HMAC preview/confirmation round trip", async () => {
    const listing = await invoke("tools/list", {});
    expect(listing.result?.tools?.map((tool) => [tool.name, tool.outputSchema?.required])).toEqual([
      ["admin_payments_action", ["payment_action"]],
    ]);
    const token = await previewToken();
    const receipt = await call({ confirm_token: token, trace_id: TRACE });
    expect(receipt.result?.isError).not.toBe(true);
    expect(
      paymentActionSuccessSchema.parse(receipt.result?.structuredContent?.payment_action),
    ).toMatchObject({
      mode: "confirmed",
      result: { payment_status: "succeeded", order_status: "paid" },
    });
    expect(nonceWrites).toBe(1);
    expect(services.telemetryRows.map((row) => row.ok)).toEqual([true, true]);
    expect(JSON.stringify(services.telemetryRows)).not.toContain(token);
  });

  it("preserves unverified outcome and UUID correlation after a malformed post-call receipt", async () => {
    const token = await previewToken();
    services.approve.mockResolvedValue({ ok: "true", provider_body: PRIVATE });
    expectUnverified(await call({ confirm_token: token, trace_id: TRACE.toUpperCase() }), TRACE);
    expect(nonceWrites).toBe(1);
    expect(services.approve).toHaveBeenCalledTimes(1);
    expect(services.telemetryRows.at(-1)).toMatchObject({
      ok: false,
      error_code: "payment_action_unverified",
    });
    expect(JSON.stringify(services.telemetryRows)).not.toContain(PRIVATE);
  });

  it("keeps uncertainty after a recorded financial effect followed by a thrown service failure", async () => {
    const token = await previewToken();
    services.approve.mockImplementation(async () => {
      rows.payments.status = "succeeded";
      rows.orders.status = "paid";
      throw new Error(PRIVATE);
    });
    expectUnverified(await call({ confirm_token: token, trace_id: TRACE }), TRACE);
    expect(rows.payments.status).toBe("succeeded");
    expect(rows.orders.status).toBe("paid");
    expect(nonceWrites).toBe(1);
    expect(services.approve).toHaveBeenCalledTimes(1);
  });

  it("does not preserve a caller's arbitrary trace text as error metadata", async () => {
    const token = await previewToken();
    services.approve.mockResolvedValue(null);
    expectUnverified(await call({ confirm_token: token, trace_id: PRIVATE }), null);
  });

  it.each(["reject_manual", "mark_payout", "retry_webhook"])(
    "keeps %s unavailable before confirmation or a business call",
    async (selected) => {
      const body = await call({ action: selected });
      expect(body.result?.isError).toBe(true);
      expect(body.result?.structuredContent?.error).toMatchObject({ code: "action_unavailable" });
      expect(Object.keys(body.result?.structuredContent ?? {})).toEqual(["error"]);
      expect(nonceWrites).toBe(0);
      expect(services.db).not.toHaveBeenCalled();
      expect(services.approve).not.toHaveBeenCalled();
      expect(services.recovery).not.toHaveBeenCalled();
    },
  );
});

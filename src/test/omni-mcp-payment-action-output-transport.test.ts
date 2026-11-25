// @vitest-environment node
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { defineMcp } from "@lovable.dev/mcp-js";
import { createTanStackMcpHandler } from "@lovable.dev/mcp-js/stacks/tanstack";
import action from "@/lib/mcp/tools/admin-payments-action";
import {
  paymentActionErrorSchema,
  paymentActionSuccessSchema,
} from "@/lib/mcp/payment-action-contracts.server";
import { issueConfirmToken } from "@/lib/mcp/tools/_confirm-token";

const services = vi.hoisted(() => ({
  guard: vi.fn(),
  db: vi.fn(),
  approve: vi.fn(),
  recovery: vi.fn(),
  audit: vi.fn(),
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
    name: "ilwir-payment-action-output-contract-test",
    title: "Payment action output contract test",
    version: "1.0.0",
    metrics: false,
    instructions: "Isolated protocol contract checks; no real accounts or financial calls.",
    tools: [action],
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

describe("installed SDK payment action output contract", () => {
  it("advertises one required concrete success payload", async () => {
    const body = await invoke("tools/list", {});
    expect(body.result?.tools?.map((tool) => [tool.name, tool.outputSchema?.required])).toEqual([
      ["admin_payments_action", ["payment_action"]],
    ]);
  });
  it("serializes a signed preview and verified record receipt through the actual SDK", async () => {
    const first = await call();
    const shown = paymentActionSuccessSchema.parse(first.result?.structuredContent?.payment_action);
    if (!("mode" in shown) || shown.mode !== "preview") throw new Error("Expected preview");
    expect(first.error).toBeUndefined();
    expect(nonceWrites).toBe(0);
    const second = await call({ confirm_token: shown.confirm_token });
    expect(second.error).toBeUndefined();
    expect(second.result?.isError).not.toBe(true);
    expect(
      paymentActionSuccessSchema.parse(second.result?.structuredContent?.payment_action),
    ).toMatchObject({
      mode: "confirmed",
      result: { payment_status: "succeeded", order_status: "paid" },
    });
    expect(nonceWrites).toBe(1);
  });
  it.each(["reject_manual", "mark_payout", "retry_webhook"])(
    "preserves a typed unavailable %s error without a success payload",
    async (selected) => {
      const body = await call({ action: selected });
      expect(body.error).toBeUndefined();
      expect(body.result?.isError).toBe(true);
      expect(paymentActionErrorSchema.parse(body.result?.structuredContent?.error)).toMatchObject({
        code: "action_unavailable",
        outcome: "not_attempted",
      });
      expect(Object.keys(body.result?.structuredContent ?? {})).toEqual(["error"]);
      expect(nonceWrites).toBe(0);
      expect(services.db).not.toHaveBeenCalled();
    },
  );
  it("serializes the canonical recovery preview without reminting or redeeming its token", async () => {
    const body = await call({ action: "retry_fulfilment", order_id: ORDER });
    expect(body.result?.isError).not.toBe(true);
    expect(
      paymentActionSuccessSchema.parse(body.result?.structuredContent?.payment_action),
    ).toMatchObject({
      action: "retry_fulfilment",
      recovery: { phase: "preview", summary: { eligible: true } },
    });
    expect(nonceWrites).toBe(0);
    expect(services.db).not.toHaveBeenCalled();
  });
  it("rejects an unknown post-call receipt and exposes no private fields", async () => {
    const first = await call();
    const shown = paymentActionSuccessSchema.parse(first.result?.structuredContent?.payment_action);
    if (!("mode" in shown) || shown.mode !== "preview") throw new Error("Expected preview");
    services.approve.mockResolvedValue({ ok: "true", provider_body: PRIVATE });
    const body = await call({ confirm_token: shown.confirm_token });
    expect(body.result?.isError).toBe(true);
    expect(paymentActionErrorSchema.parse(body.result?.structuredContent?.error)).toMatchObject({
      code: "payment_action_unverified",
      outcome: "unverified",
    });
    expect(Object.keys(body.result?.structuredContent ?? {})).toEqual(["error"]);
    expect(JSON.stringify(body)).not.toContain(PRIVATE);
  });
});

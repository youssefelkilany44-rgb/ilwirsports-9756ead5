import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  salt: "wave1-test-salt",
  order: {
    id: "order-1",
    total_cents: 21263,
    currency: "MYR",
    status: "pending",
  } as Record<string, unknown> | null,
  orderLookupError: null as { code?: string; message: string } | null,
  orderUpdateError: null as { code?: string; message: string } | null,
  payment: { id: "payment-1", status: "pending" } as Record<string, unknown> | null,
  paymentUpdateError: null as { code?: string; message: string } | null,
  dedupeError: null as { code?: string; message: string } | null,
  orderUpdates: [] as Array<Record<string, unknown>>,
  paymentUpdates: [] as Array<Record<string, unknown>>,
  auditRows: [] as Array<Record<string, unknown>>,
  webhookRows: [] as Array<Record<string, unknown>>,
  releases: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      let operation: "select" | "update" | "insert" | "delete" | null = null;
      let updatePatch: Record<string, unknown> | null = null;
      const builder: any = {
        select: () => {
          if (operation === null) operation = "select";
          return builder;
        },
        eq: () => builder,
        is: () => builder,
        order: () => builder,
        limit: () => builder,
        update: (patch: Record<string, unknown>) => {
          operation = "update";
          updatePatch = patch;
          if (table === "orders") state.orderUpdates.push(patch);
          if (table === "payments") state.paymentUpdates.push(patch);
          return builder;
        },
        insert: async (row: Record<string, unknown>) => {
          operation = "insert";
          if (table === "hitpay_webhook_events") {
            state.webhookRows.push(row);
            return { error: state.dedupeError };
          }
          if (table === "payment_audit_logs") state.auditRows.push(row);
          if (table === "webhook_events") state.webhookRows.push(row);
          return { error: null };
        },
        upsert: async () => ({ error: null }),
        delete: () => {
          operation = "delete";
          return builder;
        },
        maybeSingle: async () => {
          if (table === "orders" && operation === "select") {
            return { data: state.order, error: state.orderLookupError };
          }
          if (table === "payments" && operation === "select") {
            return { data: state.payment, error: null };
          }
          if (table === "orders" && operation === "update") {
            return {
              data: state.order ? { ...state.order, ...updatePatch, status: "paid" } : null,
              error: state.orderUpdateError,
            };
          }
          return { data: null, error: null };
        },
        then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => {
          const result =
            table === "payments" && operation === "update"
              ? { data: null, error: state.paymentUpdateError }
              : table === "hitpay_webhook_events" && operation === "delete"
                ? (state.releases.push({}), { error: null })
                : { data: null, error: null };
          return Promise.resolve(result).then(resolve, reject);
        },
      };
      return builder;
    },
    rpc: async () => ({ data: null, error: null }),
  },
}));

vi.mock("@/lib/hitpay-mode", () => ({
  resolveHitpayMode: () => "sandbox",
  resolveWebhookSalts: () => [{ name: "HITPAY_SALT", value: state.salt }],
}));

vi.mock("@/lib/entry-checkout.server", () => ({
  ENTRY_TAG_LEAGUE: "league",
  parseEntryTag: () => null,
}));

function sign(payload: Record<string, string>): string {
  const source = Object.keys(payload)
    .filter((key) => key !== "hmac")
    .sort()
    .map((key) => `${key}${payload[key]}`)
    .join("");
  return createHmac("sha256", state.salt).update(source).digest("hex");
}

function payload(overrides: Partial<Record<string, string>> = {}): Record<string, string> {
  return {
    status: "completed",
    amount: "212.63",
    currency: "MYR",
    reference_number: "order-1",
    payment_request_id: "provider-request-1",
    ...overrides,
  };
}

async function invoke(input: Record<string, string>, signed = true) {
  const body = signed ? { ...input, hmac: sign(input) } : { ...input, hmac: "invalid" };
  const { Route } = await import("@/routes/api.public.webhooks.hitpay");
  const handler = (Route.options as any).server.handlers.POST;
  const response = await handler({
    request: new Request("http://localhost/api/public/webhooks/hitpay", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
  return { response, body: await response.text() };
}

function expectNoFinancialMutation() {
  expect(state.paymentUpdates).toEqual([]);
  expect(state.orderUpdates).toEqual([]);
}

beforeEach(() => {
  state.order = { id: "order-1", total_cents: 21263, currency: "MYR", status: "pending" };
  state.orderLookupError = null;
  state.orderUpdateError = null;
  state.payment = { id: "payment-1", status: "pending" };
  state.paymentUpdateError = null;
  state.dedupeError = null;
  state.orderUpdates = [];
  state.paymentUpdates = [];
  state.auditRows = [];
  state.webhookRows = [];
  state.releases = [];
});

describe("Wave 1 Store HitPay webhook evidence gate", () => {
  it.each([
    ["missing amount", { amount: undefined }, "webhook_amount_unverified"],
    ["malformed amount", { amount: "RM212.63" }, "webhook_amount_unverified"],
    ["missing currency", { currency: undefined }, "webhook_amount_unverified"],
    ["wrong currency", { currency: "SGD" }, "webhook_amount_mismatch"],
    ["wrong amount", { amount: "212.62" }, "webhook_amount_mismatch"],
  ])("leaves the order and payment ledger untouched for %s", async (_label, override, action) => {
    const input = payload();
    for (const [key, value] of Object.entries(override)) {
      if (value === undefined) delete input[key];
      else input[key] = value;
    }

    const { response, body } = await invoke(input);

    expect(response.status).toBe(200);
    expect(body).toContain("reconciliation");
    expectNoFinancialMutation();
    expect(state.auditRows).toEqual(expect.arrayContaining([
      expect.objectContaining({ action }),
    ]));
  });

  it("does not infer a missing provider currency from the order", async () => {
    const input = payload();
    delete input.currency;

    await invoke(input);

    expect(state.auditRows).toEqual(expect.arrayContaining([
      expect.objectContaining({ action: "webhook_amount_unverified", reason: expect.stringContaining("no currency") }),
    ]));
    expectNoFinancialMutation();
  });

  it("returns retryable failure and releases dedupe when order lookup errors", async () => {
    state.orderLookupError = { code: "57014", message: "order read unavailable" };

    const { response } = await invoke(payload());

    expect(response.status).toBe(500);
    expectNoFinancialMutation();
    expect(state.releases).toHaveLength(1);
    expect(state.auditRows).toEqual(expect.arrayContaining([
      expect.objectContaining({ action: "webhook_order_lookup_failed" }),
    ]));
  });

  it("returns retryable failure and releases dedupe when the order is missing", async () => {
    state.order = null;

    const { response } = await invoke(payload());

    expect(response.status).toBe(500);
    expectNoFinancialMutation();
    expect(state.releases).toHaveLength(1);
    expect(state.auditRows).toEqual(expect.arrayContaining([
      expect.objectContaining({ action: "webhook_order_missing" }),
    ]));
  });

  it("does not let an unavailable dedupe recorder through to financial writes", async () => {
    state.dedupeError = { code: "08006", message: "connection lost" };

    await expect(invoke(payload())).rejects.toThrow("HITPAY_DEDUPE_UNAVAILABLE");
    expectNoFinancialMutation();
  });

  it("treats a duplicate callback as a no-op before any financial write", async () => {
    state.dedupeError = { code: "23505", message: "duplicate key" };

    const { response, body } = await invoke(payload());

    expect(response.status).toBe(200);
    expect(body).toBe("duplicate ignored");
    expectNoFinancialMutation();
  });

  it("does not turn a store cancellation into a paid order", async () => {
    const { response } = await invoke(payload({ status: "cancelled" }));

    expect(response.status).toBe(200);
    expect(state.paymentUpdates).not.toContainEqual({ status: "succeeded" });
    expect(state.orderUpdates).not.toContainEqual({ status: "paid" });
  });

  it("rejects an invalid signature before dedupe or financial writes", async () => {
    const { response, body } = await invoke(payload(), false);

    expect(response.status).toBe(401);
    expect(body).toBe("Invalid signature");
    expect(state.webhookRows).toEqual(expect.arrayContaining([
      expect.objectContaining({ signature_valid: false, http_status: 401 }),
    ]));
    expectNoFinancialMutation();
  });

  it("keeps a valid late payment on a closed order in reconciliation", async () => {
    state.order!.status = "cancelled";

    const { response, body } = await invoke(payload());

    expect(response.status).toBe(200);
    expect(body).toContain("reconciliation");
    expectNoFinancialMutation();
    expect(state.auditRows).toEqual(expect.arrayContaining([
      expect.objectContaining({ action: "webhook_paid_after_order_closed" }),
    ]));
  });

  it("allows the exact, explicitly evidenced callback through the financial path", async () => {
    const { response } = await invoke(payload());

    expect(response.status).toBe(200);
    expect(state.paymentUpdates).toEqual([{ status: "succeeded" }]);
    expect(state.orderUpdates).toEqual([{ status: "paid" }]);
  });
});

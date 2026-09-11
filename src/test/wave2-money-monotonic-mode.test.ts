import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Wave 2 money guards: provider/mode binding and a monotonic ledger.
 *
 * 1. MODE BINDING. `orders.payment_mode` stamps the environment the charge was
 *    created in. A signature valid under either of the merchant's own salts is
 *    authentic, but a live-signed delivery against a sandbox-stamped order (or
 *    the reverse) must never auto-fulfil: one side is real money and the other
 *    is a test. Either side "unknown" keeps today's behaviour — legacy rows
 *    predating payment_mode, and the shared HITPAY_SALT that could be either
 *    side, proceed through the existing amount/closed checks.
 *
 * 2. MONOTONIC LEDGER. HitPay topics are different names for the same money. A
 *    'failed' (or 'pending') delivery arriving AFTER the payment row already
 *    reads `succeeded` describes an older event, not a refund — acting on it
 *    would un-pay a paid order. The ledger moves forward only; the stale
 *    delivery is acknowledged durably so the provider stops retrying a settled
 *    event. failed -> succeeded recovery (a real retry after a failure) still
 *    fulfils.
 */

const ORDER_ID = "44444444-4444-4444-8444-444444444444";
const PAYMENT_ID = "55555555-5555-4555-8555-555555555555";
const PROVIDER_REF = "66666666-6666-4666-8666-666666666666";

const state = vi.hoisted(() => ({
  salt: "wave2-test-salt",
  saltName: "HITPAY_SALT",
  order: {
    id: "order-1",
    total_cents: 21263,
    currency: "MYR",
    status: "pending",
    payment_mode: null,
  } as Record<string, unknown> | null,
  orderLookupError: null as { code?: string; message: string } | null,
  payment: {
    id: "payment-1",
    status: "pending",
    provider_ref: "66666666-6666-4666-8666-666666666666",
    amount_cents: 21263,
    currency: "MYR",
  } as Record<string, unknown> | null,
  paymentLookupError: null as { code?: string; message: string } | null,
  dedupeError: null as { code?: string; message: string } | null,
  webhookEventError: null as { code?: string; message: string } | null,
  orderUpdates: [] as Array<Record<string, unknown>>,
  paymentUpdates: [] as Array<Record<string, unknown>>,
  auditRows: [] as Array<Record<string, unknown>>,
  webhookEventRows: [] as Array<Record<string, unknown>>,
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
            return { error: state.dedupeError };
          }
          if (table === "payment_audit_logs") state.auditRows.push(row);
          if (table === "webhook_events") {
            state.webhookEventRows.push(row);
            state.auditRows.push({ action: row.event_type, reason: row.error });
            return { error: state.webhookEventError };
          }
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
            return { data: state.payment, error: state.paymentLookupError };
          }
          if (table === "payments" && operation === "update") {
            return {
              data: state.payment ? { id: state.payment.id } : null,
              error: null,
            };
          }
          if (table === "orders" && operation === "update") {
            return {
              data: state.order ? { ...state.order, ...updatePatch, status: "paid" } : null,
              error: null,
            };
          }
          return { data: null, error: null };
        },
        then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => {
          const result =
            table === "hitpay_webhook_events" && operation === "delete"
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
  resolveWebhookSalts: () => [{ name: state.saltName, value: state.salt }],
  webhookDeliveryMode: (saltName: string | null) =>
    saltName === "HITPAY_LIVE_SALT"
      ? "live"
      : saltName === "HITPAY_SANDBOX_SALT"
        ? "sandbox"
        : "sandbox",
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
    reference_number: ORDER_ID,
    payment_request_id: PROVIDER_REF,
    ...overrides,
  };
}

async function invoke(input: Record<string, string>) {
  const body = { ...input, hmac: sign(input) };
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
  state.saltName = "HITPAY_SALT";
  state.order = {
    id: ORDER_ID,
    total_cents: 21263,
    currency: "MYR",
    status: "pending",
    payment_mode: null,
  };
  state.orderLookupError = null;
  state.payment = {
    id: PAYMENT_ID,
    status: "pending",
    provider_ref: PROVIDER_REF,
    amount_cents: 21263,
    currency: "MYR",
  };
  state.paymentLookupError = null;
  state.dedupeError = null;
  state.webhookEventError = null;
  state.orderUpdates = [];
  state.paymentUpdates = [];
  state.auditRows = [];
  state.webhookEventRows = [];
  state.releases = [];
});

describe("provider/mode binding", () => {
  it("refuses a live-signed delivery against a sandbox-stamped order, durably", async () => {
    state.saltName = "HITPAY_LIVE_SALT";
    state.order!.payment_mode = "sandbox";

    const { response, body } = await invoke(payload());

    expect(response.status).toBe(200);
    expect(body).toContain("reconciliation");
    expectNoFinancialMutation();
    expect(state.auditRows).toEqual(
      expect.arrayContaining([expect.objectContaining({ action: "webhook_mode_mismatch" })]),
    );
    expect(state.webhookEventRows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          http_status: 200,
          error: expect.stringContaining("mode_mismatch"),
        }),
      ]),
    );
    // Reconciliation is not fulfilment: release the claim so a later
    // operator-approved delivery is not buried as a duplicate.
    expect(state.releases).toHaveLength(1);
  });

  it("refuses a sandbox-signed delivery against a live-stamped order", async () => {
    state.saltName = "HITPAY_SANDBOX_SALT";
    state.order!.payment_mode = "live";

    const { response } = await invoke(payload());

    expect(response.status).toBe(200);
    expectNoFinancialMutation();
    expect(state.webhookEventRows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ error: expect.stringContaining("mode_mismatch") }),
      ]),
    );
  });

  it("fulfils when stamped and signed environments agree", async () => {
    state.saltName = "HITPAY_LIVE_SALT";
    state.order!.payment_mode = "live";

    const { response } = await invoke(payload());

    expect(response.status).toBe(200);
    expect(state.paymentUpdates).toEqual([{ status: "succeeded" }]);
    expect(state.orderUpdates).toEqual([{ status: "paid" }]);
  }, 30000);

  it("NEGATIVE CONTROL: an order predating payment_mode still fulfils on exact evidence", async () => {
    // payment_mode null genuinely has no recorded environment. Refusing it
    // would strand every legacy order — the one mistake that costs a customer
    // an order they paid for.
    state.saltName = "HITPAY_LIVE_SALT";
    state.order!.payment_mode = null;

    const { response } = await invoke(payload());

    expect(response.status).toBe(200);
    expect(state.paymentUpdates).toEqual([{ status: "succeeded" }]);
    expect(state.orderUpdates).toEqual([{ status: "paid" }]);
  }, 30000);

  it("NEGATIVE CONTROL: the shared salt stays unambiguous-blind, like today", async () => {
    // HITPAY_SALT could belong to either side, so it answers "unknown" and the
    // check is skipped. Single-pair deployments behave byte-identically.
    state.saltName = "HITPAY_SALT";
    state.order!.payment_mode = "sandbox";

    const { response } = await invoke(payload());

    expect(response.status).toBe(200);
    expect(state.paymentUpdates).toEqual([{ status: "succeeded" }]);
    expect(state.orderUpdates).toEqual([{ status: "paid" }]);
  }, 30000);

  it("returns retryable failure and releases dedupe when reconciliation cannot be recorded", async () => {
    state.saltName = "HITPAY_LIVE_SALT";
    state.order!.payment_mode = "sandbox";
    state.webhookEventError = { code: "08006", message: "webhook event write unavailable" };

    const { response } = await invoke(payload());

    expect(response.status).toBe(500);
    expectNoFinancialMutation();
    expect(state.releases).toHaveLength(1);
  });
});

describe("a monotonic ledger", () => {
  it("ignores a late failure for an already-succeeded payment, durably", async () => {
    state.payment = {
      id: PAYMENT_ID,
      status: "succeeded",
      provider_ref: PROVIDER_REF,
      amount_cents: 21263,
      currency: "MYR",
    };

    const { response, body } = await invoke(payload({ status: "failed" }));

    expect(response.status).toBe(200);
    expect(body).toContain("ledger left untouched");
    expectNoFinancialMutation();
    expect(state.auditRows).toEqual(
      expect.arrayContaining([expect.objectContaining({ action: "webhook_stale_event_ignored" })]),
    );
    expect(state.webhookEventRows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          http_status: 200,
          error: expect.stringContaining("stale_event_ignored"),
        }),
      ]),
    );
    // The stale delivery was acknowledged, not fulfilled; release its claim
    // so the ledger remains retryable without holding a false duplicate.
    expect(state.releases).toHaveLength(1);
  });

  it("ignores a late pending topic for an already-succeeded payment", async () => {
    state.payment = { id: PAYMENT_ID, status: "succeeded" };

    const { response } = await invoke(payload({ status: "pending" }));

    expect(response.status).toBe(200);
    expectNoFinancialMutation();
  });

  it("still recovers failed -> succeeded on a real retry", async () => {
    // The guard blocks backwards movement only. A failure followed by a real
    // success must still move the order — otherwise a customer who retries
    // after a decline pays and stays pending.
    state.payment = {
      id: PAYMENT_ID,
      status: "failed",
      provider_ref: PROVIDER_REF,
      amount_cents: 21263,
      currency: "MYR",
    };

    const { response } = await invoke(payload());

    expect(response.status).toBe(200);
    expect(state.paymentUpdates).toEqual([{ status: "succeeded" }]);
    expect(state.orderUpdates).toEqual([{ status: "paid" }]);
  }, 30000);
});

describe("dedupe crash recovery leaves a trace", () => {
  it("records a durable row before failing closed on an unavailable gate", async () => {
    state.dedupeError = { code: "08006", message: "connection lost" };

    await expect(invoke(payload())).rejects.toThrow("HITPAY_DEDUPE_UNAVAILABLE");
    expectNoFinancialMutation();
    expect(state.webhookEventRows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          http_status: 500,
          error: expect.stringContaining("dedupe_unavailable"),
        }),
      ]),
    );
  });
});

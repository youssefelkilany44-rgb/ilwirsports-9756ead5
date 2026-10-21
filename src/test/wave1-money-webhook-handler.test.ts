import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const ORDER_ID = "11111111-1111-4111-8111-111111111111";
const PAYMENT_ID = "22222222-2222-4222-8222-222222222222";
const PROVIDER_REF = "33333333-3333-4333-8333-333333333333";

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
  payment: { id: "payment-1", status: "pending", provider_ref: "33333333-3333-4333-8333-333333333333", amount_cents: 21263, currency: "MYR" } as Record<string, unknown> | null,
  paymentLookupError: null as { code?: string; message: string } | null,
  paymentUpdateError: null as { code?: string; message: string } | null,
  paymentUpdateEmpty: false,
  dedupeError: null as { code?: string; message: string } | null,
  webhookEventError: null as { code?: string; message: string } | null,
  orderUpdates: [] as Array<Record<string, unknown>>,
  paymentUpdates: [] as Array<Record<string, unknown>>,
  auditRows: [] as Array<Record<string, unknown>>,
  webhookRows: [] as Array<Record<string, unknown>>,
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
          if (table === "orders") {
            state.orderUpdates.push(patch);
            // A committed status change is visible to the next delivery, as in
            // Postgres. Without this, a replay would always see "pending".
            if (typeof patch.status === "string" && state.order) {
              state.order = { ...state.order, status: patch.status };
            }
          }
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
          if (table === "webhook_events") {
            state.webhookRows.push(row);
            state.webhookEventRows.push(row);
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
              data: state.paymentUpdateEmpty || !state.payment ? null : { id: state.payment.id },
              error: state.paymentUpdateError,
            };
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
  // Header deliveries try the per-endpoint salts first, then the API-key salts.
  resolveEventWebhookSalts: () => [{ name: "HITPAY_SALT", value: state.salt }],
  // The shared salt now binds to the configured mode (sandbox here) rather
  // than reporting "unknown" and disabling the environment check.
  webhookDeliveryMode: (saltName: string | null) =>
    saltName === "HITPAY_LIVE_SALT"
      ? "live"
      : saltName === "HITPAY_SANDBOX_SALT" || saltName === "HITPAY_SALT"
        ? "sandbox"
        : "unknown",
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

async function invoke(
  input: Record<string, string>,
  signed = true,
  delivery: "legacy" | "header" = "legacy",
) {
  const rawBody = JSON.stringify(input);
  const body = signed ? { ...input, hmac: sign(input) } : { ...input, hmac: "invalid" };
  const headers: Record<string, string> = { "content-type": "application/json" };
  let requestBody = JSON.stringify(body);
  if (delivery === "header") {
    headers["hitpay-signature"] = signed
      ? createHmac("sha256", state.salt).update(rawBody).digest("hex")
      : "invalid";
    requestBody = rawBody;
  }
  const { Route } = await import("@/routes/api.public.webhooks.hitpay");
  const handler = (Route.options as any).server.handlers.POST;
  const response = await handler({
    request: new Request("http://localhost/api/public/webhooks/hitpay", {
      method: "POST",
      headers,
      body: requestBody,
    }),
  });
  return { response, body: await response.text() };
}

function expectNoFinancialMutation() {
  expect(state.paymentUpdates).toEqual([]);
  expect(state.orderUpdates).toEqual([]);
}

function expectDurableWebhookEvent(httpStatus: number) {
  expect(state.webhookEventRows).toEqual(expect.arrayContaining([
    expect.objectContaining({
      provider: "hitpay",
      order_id: ORDER_ID,
      payment_id: PROVIDER_REF,
      signature_valid: true,
      http_status: httpStatus,
    }),
  ]));
}

beforeEach(() => {
  state.order = { id: ORDER_ID, total_cents: 21263, currency: "MYR", status: "pending" };
  state.orderLookupError = null;
  state.orderUpdateError = null;
  state.payment = { id: PAYMENT_ID, status: "pending", provider_ref: PROVIDER_REF, amount_cents: 21263, currency: "MYR" };
  state.paymentLookupError = null;
  state.paymentUpdateError = null;
  state.paymentUpdateEmpty = false;
  state.dedupeError = null;
  state.webhookEventError = null;
  state.orderUpdates = [];
  state.paymentUpdates = [];
  state.auditRows = [];
  state.webhookRows = [];
  state.webhookEventRows = [];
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
    expect(state.webhookEventRows).toEqual(expect.arrayContaining([
      expect.objectContaining({ event_type: action }),
    ]));
  });

  it("does not infer a missing provider currency from the order", async () => {
    const input = payload();
    delete input.currency;

    await invoke(input);

    expect(state.webhookEventRows).toEqual(expect.arrayContaining([
      expect.objectContaining({ event_type: "webhook_amount_unverified", error: expect.stringContaining("no currency") }),
    ]));
    expectNoFinancialMutation();
  });

  it("returns retryable failure and releases dedupe when order lookup errors", async () => {
    state.orderLookupError = { code: "57014", message: "order read unavailable" };

    const { response } = await invoke(payload());

    expect(response.status).toBe(500);
    expectNoFinancialMutation();
    expect(state.releases).toHaveLength(1);
    expect(state.webhookEventRows).toEqual(expect.arrayContaining([
      expect.objectContaining({ event_type: "webhook_order_lookup_failed" }),
    ]));
  });

  it("returns retryable failure and releases dedupe when the order is missing", async () => {
    state.order = null;

    const { response } = await invoke(payload());

    expect(response.status).toBe(500);
    expectNoFinancialMutation();
    expect(state.releases).toHaveLength(1);
    expect(state.webhookEventRows).toEqual(expect.arrayContaining([
      expect.objectContaining({ event_type: "webhook_order_missing" }),
    ]));
  });

  it("returns retryable failure before marking the order paid when the payment lookup errors", async () => {
    state.paymentLookupError = { code: "57014", message: "payment read unavailable" };

    const { response } = await invoke(payload());

    expect(response.status).toBe(500);
    expect(state.orderUpdates).toEqual([]);
    expect(state.releases).toHaveLength(1);
    expect(state.webhookEventRows).toEqual(expect.arrayContaining([
      expect.objectContaining({
        http_status: 500,
        error: expect.stringContaining("payment_ledger_unavailable"),
      }),
    ]));
  });

  it("returns retryable failure before marking the order paid when the payment ledger row is missing", async () => {
    state.payment = null;

    const { response } = await invoke(payload());

    expect(response.status).toBe(500);
    expect(state.orderUpdates).toEqual([]);
    expect(state.releases).toHaveLength(1);
    expect(state.webhookEventRows).toEqual(expect.arrayContaining([
      expect.objectContaining({
        http_status: 500,
        error: expect.stringContaining("payment_ledger_unavailable"),
      }),
    ]));
  });

  it("returns retryable failure and releases dedupe when the payment ledger update errors", async () => {
    state.paymentUpdateError = { code: "08006", message: "payment update unavailable" };

    const { response } = await invoke(payload());

    expect(response.status).toBe(500);
    expect(state.orderUpdates).toEqual([]);
    expect(state.releases).toHaveLength(1);
    expect(state.webhookEventRows).toEqual(expect.arrayContaining([
      expect.objectContaining({
        http_status: 500,
        error: expect.stringContaining("payment_ledger_update_failed"),
      }),
    ]));
  });

  it("returns retryable failure and releases dedupe when the payment ledger update matches zero rows", async () => {
    state.paymentUpdateEmpty = true;

    const { response } = await invoke(payload());

    expect(response.status).toBe(500);
    expect(state.orderUpdates).toEqual([]);
    expect(state.releases).toHaveLength(1);
    expect(state.webhookEventRows).toEqual(expect.arrayContaining([
      expect.objectContaining({
        http_status: 500,
        error: expect.stringContaining("payment_ledger_update_failed"),
      }),
    ]));
  });

  it("does not let an unavailable dedupe recorder through to financial writes", async () => {
    state.dedupeError = { code: "08006", message: "connection lost" };

    await expect(invoke(payload())).rejects.toThrow("HITPAY_DEDUPE_UNAVAILABLE");
    expectNoFinancialMutation();
  });

  it("treats a duplicate callback as a no-op once the order is already paid", async () => {
    // The first worker committed pending -> paid; the replay must not touch money.
    state.order!.status = "paid";
    state.dedupeError = { code: "23505", message: "duplicate key" };

    const { response, body } = await invoke(payload());

    expect(response.status).toBe(200);
    expect(body).toBe("duplicate ignored");
    expectNoFinancialMutation();
  });

  it("resumes a duplicate claim whose first worker died before the paid CAS, exactly once", async () => {
    // Claim exists but the order is still pending: the replay must complete
    // the pending -> paid transition itself, and never a second time.
    state.dedupeError = { code: "23505", message: "duplicate key" };

    await invoke(payload());
    await invoke(payload());
    await invoke(payload());

    expect(state.orderUpdates).toEqual([{ status: "paid" }]);
    expect(state.paymentUpdates).toEqual([{ status: "succeeded" }]);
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
    // MONEY-02: the verified capture is recorded so it can be refunded; the
    // closed order itself is never reopened.
    expect(state.orderUpdates).toEqual([]);
    expect(state.paymentUpdates).toEqual([{ status: "succeeded" }]);
    expect(state.webhookEventRows).toEqual(expect.arrayContaining([
      expect.objectContaining({ event_type: "webhook_paid_after_order_closed" }),
    ]));
  });

  it("persists the durable webhook event before returning 200 for an amount mismatch", async () => {
    const { response } = await invoke(payload({ amount: "212.62" }));

    expect(response.status).toBe(200);
    expectDurableWebhookEvent(200);
    expectNoFinancialMutation();
  });

  it("persists the durable webhook event before returning 200 for a closed order", async () => {
    state.order!.status = "cancelled";

    const { response } = await invoke(payload());

    expect(response.status).toBe(200);
    expectDurableWebhookEvent(200);
    expect(state.orderUpdates).toEqual([]);
  });

  it("returns retryable failure and releases dedupe when durable reconciliation logging fails", async () => {
    state.webhookEventError = { code: "08006", message: "webhook event write unavailable" };

    const { response } = await invoke(payload({ amount: "212.62" }));

    expect(response.status).toBe(500);
    expectNoFinancialMutation();
    expect(state.releases).toHaveLength(1);
  });

  it("accepts signed raw JSON header delivery and dedupes a repeated callback", async () => {
    const first = await invoke(payload(), true, "header");

    expect(first.response.status).toBe(200);
    expect(state.paymentUpdates).toEqual([{ status: "succeeded" }]);
    expect(state.orderUpdates).toEqual([{ status: "paid" }]);

    state.dedupeError = { code: "23505", message: "duplicate key" };
    const repeated = await invoke(payload(), true, "header");

    expect(repeated.response.status).toBe(200);
    expect(repeated.body).toBe("duplicate ignored");
    expect(state.paymentUpdates).toEqual([{ status: "succeeded" }]);
    expect(state.orderUpdates).toEqual([{ status: "paid" }]);
  });

  it("allows the exact, explicitly evidenced callback through the financial path", async () => {
    const { response } = await invoke(payload());

    expect(response.status).toBe(200);
    expect(state.paymentUpdates).toEqual([{ status: "succeeded" }]);
    expect(state.orderUpdates).toEqual([{ status: "paid" }]);
  });
});

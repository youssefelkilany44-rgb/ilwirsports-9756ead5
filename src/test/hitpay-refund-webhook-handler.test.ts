/* eslint-disable @typescript-eslint/no-explicit-any -- Fluent Supabase query mock spans heterogeneous tables. */
import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const ORDER = "11111111-1111-4111-8111-111111111111";
const PAYMENT = "22222222-2222-4222-8222-222222222222";
const REF = "charge-test-1";
const state = vi.hoisted(() => ({
  order: { status: "paid", total_cents: 10000, currency: "MYR", payment_mode: "sandbox" } as Record<
    string,
    any
  >,
  payment: {
    id: "22222222-2222-4222-8222-222222222222",
    status: "succeeded",
    provider_ref: "charge-test-1",
    amount_cents: 10000,
    currency: "MYR",
  } as Record<string, any>,
  ledger: [] as Array<{ amount_cents: number; idempotency_key: string }>,
  claims: new Set<string>(),
  reversals: 0,
  restocks: 0,
  paymentUpdates: [] as string[],
  orderUpdates: [] as string[],
  audits: [] as Array<Record<string, any>>,
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      let operation = "select";
      let patch: Record<string, any> = {};
      let key = "";
      let event = "";
      let requestedOrder = "";
      const q: any = {
        select: () => q,
        eq: (col: string, value: string) => {
          if (col === "payment_request_id") key = value;
          if (col === "event_type") event = value;
          if ((table === "orders" && col === "id") || (table === "payments" && col === "order_id"))
            requestedOrder = value;
          return q;
        },
        in: () => q,
        order: () => q,
        limit: () => q,
        update: (value: Record<string, any>) => {
          operation = "update";
          patch = value;
          return q;
        },
        delete: () => {
          operation = "delete";
          return q;
        },
        insert: async (row: any) => {
          if (table === "hitpay_webhook_events") {
            const k = `${row.payment_request_id}:${row.event_type}`;
            if (state.claims.has(k)) return { error: { code: "23505", message: "duplicate" } };
            state.claims.add(k);
          }
          if (table === "refund_requests") {
            if (state.ledger.some((r) => r.idempotency_key === row.idempotency_key)) {
              return { error: { code: "23505", message: "duplicate" } };
            }
            state.ledger.push(row);
          }
          if (table === "webhook_events") state.audits.push(row);
          return { error: null };
        },
        maybeSingle: async () => {
          if (table === "payments") {
            if (requestedOrder && requestedOrder !== "11111111-1111-4111-8111-111111111111")
              return { data: null, error: null };
            if (operation === "update") {
              state.paymentUpdates.push(patch.status);
              state.payment.status = patch.status;
              return { data: { id: PAYMENT }, error: null };
            }
            return { data: state.payment, error: null };
          }
          if (table === "orders") {
            if (requestedOrder && requestedOrder !== "11111111-1111-4111-8111-111111111111")
              return { data: null, error: null };
            if (operation === "update") {
              state.orderUpdates.push(patch.status);
              state.order.status = patch.status;
              return { data: { id: ORDER }, error: null };
            }
            return { data: state.order, error: null };
          }
          return { data: null, error: null };
        },
        then: (resolve: (value: unknown) => unknown) =>
          Promise.resolve(
            table === "refund_requests"
              ? { data: state.ledger, error: null }
              : table === "hitpay_webhook_events" && operation === "delete"
                ? (state.claims.delete(`${key}:${event}`), { error: null })
                : { data: [], error: null },
          ).then(resolve),
      };
      return q;
    },
    rpc: async (name: string, args?: { _payment_id: string; _cumulative: number }) => {
      if (name === "record_hitpay_refund_snapshot" && args) {
        expect(args._payment_id).toBe(PAYMENT);
        const prior = state.ledger.reduce((n, r) => n + r.amount_cents, 0);
        if (args._cumulative > prior)
          state.ledger.push({
            amount_cents: args._cumulative - prior,
            idempotency_key: `hitpay:snapshot:${REF}:${args._cumulative}`,
          });
        if (args._cumulative === 10000 && state.payment.status !== "refunded") {
          state.payment.status = "refunded";
          state.order.status = "refunded";
          state.paymentUpdates.push("refunded");
          state.orderUpdates.push("refunded");
          state.reversals++;
        }
        return { data: { inserted: args._cumulative > prior, settled: true }, error: null };
      }
      if (name === "create_order_refund_reversal") state.reversals++;
      return { data: null, error: null };
    },
  },
}));

vi.mock("@/lib/hitpay-mode", () => ({
  resolveHitpayMode: () => "sandbox",
  resolveWebhookSalts: () => [{ name: "HITPAY_SANDBOX_SALT", value: "test-refund-salt" }],
  webhookDeliveryMode: () => "sandbox",
}));

async function send(
  status: string,
  refundedAmount?: string,
  overrides: Record<string, string> = {},
) {
  const body: Record<string, string> = {
    reference_number: ORDER,
    payment_request_id: REF,
    status,
    amount: "100.00",
    currency: "MYR",
    ...overrides,
  };
  if (refundedAmount !== undefined) body.refunded_amount = refundedAmount;
  body.hmac = createHmac("sha256", "test-refund-salt")
    .update(
      Object.keys(body)
        .sort()
        .map((k) => `${k}${body[k]}`)
        .join(""),
    )
    .digest("hex");
  const { Route } = await import("@/routes/api.public.webhooks.hitpay");
  const handler = (Route.options as any).server.handlers.POST;
  return handler({
    request: new Request("https://ilwirsports.app/api/public/webhooks/hitpay", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "hitpay-event-object": "charge",
        "hitpay-event-type": "updated",
      },
      body: JSON.stringify(body),
    }),
  }) as Promise<Response>;
}

beforeEach(() => {
  state.order = { status: "paid", total_cents: 10000, currency: "MYR", payment_mode: "sandbox" };
  state.payment = {
    id: PAYMENT,
    status: "succeeded",
    provider_ref: REF,
    amount_cents: 10000,
    currency: "MYR",
  };
  state.ledger = [];
  state.claims = new Set();
  state.reversals = 0;
  state.restocks = 0;
  state.paymentUpdates = [];
  state.orderUpdates = [];
  state.audits = [];
});

describe("signed HitPay charge.updated refund snapshots", () => {
  it("records 20 + 30 + 50, not 20 + 50 + 100; terminal settlement once", async () => {
    expect((await send("partially_refunded", "20.00")).status).toBe(200);
    expect((await send("partially_refunded", "20.00")).status).toBe(200);
    expect((await send("partially_refunded", "50.00")).status).toBe(200);
    expect(state.ledger.map((r) => r.amount_cents)).toEqual([2000, 3000]);
    expect(state.order.status).toBe("paid");
    expect(state.payment.status).toBe("succeeded");
    expect(state.reversals).toBe(0);
    expect(state.restocks).toBe(0);
    expect((await send("refunded", "100.00")).status).toBe(200);
    expect((await send("refunded", "100.00")).status).toBe(200);
    expect(state.ledger.map((r) => r.amount_cents)).toEqual([2000, 3000, 5000]);
    expect(state.orderUpdates).toEqual(["refunded"]);
    expect(state.paymentUpdates).toEqual(["refunded"]);
    expect(state.reversals).toBe(1);
    expect(state.restocks).toBe(0);
  });

  it("dashboard-initiated full refund (no prior refund_requests row): one insert, order flips once", async () => {
    expect(state.ledger).toEqual([]);
    expect((await send("refunded", "100.00")).status).toBe(200);
    expect(state.ledger.map((r) => r.amount_cents)).toEqual([10000]);
    expect(state.ledger[0].idempotency_key).toBe(`hitpay:snapshot:${REF}:10000`);
    expect(state.orderUpdates).toEqual(["refunded"]);
    expect(state.paymentUpdates).toEqual(["refunded"]);
    expect(state.reversals).toBe(1);
  });

  it("parks missing/wrong evidence before any money mutation", async () => {
    for (const [amount, overrides] of [
      [undefined, {}],
      ["101.00", {}],
      ["50.00", { currency: "SGD" }],
      ["50.00", { amount: "99.00" }],
      ["50.00", { payment_request_id: "other" }],
      ["50.00", { reference_number: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }],
    ] as Array<[string | undefined, Record<string, string>]>) {
      const res = await send(
        amount === "50.00" ? "partially_refunded" : "refunded",
        amount,
        overrides,
      );
      expect(res.status, `${JSON.stringify(overrides)}: ${await res.text()}`).toBe(
        overrides.reference_number ? 500 : 200,
      );
    }
    expect(state.ledger).toEqual([]);
    expect(state.orderUpdates).toEqual([]);
    expect(state.paymentUpdates).toEqual([]);
    expect(state.reversals).toBe(0);
  });

  it("ignores a 20.00 snapshot arriving after 50.00", async () => {
    await send("partially_refunded", "50.00");
    await send("partially_refunded", "20.00");
    expect(state.ledger.map((r) => r.amount_cents)).toEqual([5000]);
    expect(state.paymentUpdates).toEqual([]);
    expect(state.reversals).toBe(0);
  });
});

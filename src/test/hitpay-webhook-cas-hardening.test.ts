import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * PACKET C0 — HitPay sandbox hardening & webhook CAS.
 *
 * Hermetic by design: the supabase admin is an in-memory fake (no docker, no
 * network), so these guards are proven on every run, not only where a daemon
 * happens to be available.
 *
 * 1. ORDER STATUS CAS. A late or out-of-order delivery must never downgrade a
 *    settled order: a `failed` event against a `paid`/`refunded` order is
 *    parked with 200, and a `completed` event against a `shipped` order leaves
 *    it shipped instead of rewriting it to `paid`.
 * 2. FAIL-CLOSED HMAC. verifyHmac / verifyHeaderHmac refuse an empty, null, or
 *    undefined salt even when the signature itself is well-formed.
 * 3. ZERO/NEGATIVE AMOUNT. verifyProviderAmount reports mismatch for a
 *    non-positive sum even against a zero-total order, and a mismatched sum is
 *    held for reconciliation at the handler level without touching the ledger.
 * 4. IDEMPOTENCY LEASE SAFETY. recordHitpayWebhookEvent converts transport
 *    throws and keyless claims into the named fail-closed error; the release
 *    path resolves instead of throwing on every failure shape.
 */

const TEST_SALT = "cas-hardening-test-salt-13579";

const state = vi.hoisted(() => ({
  orders: new Map<string, Record<string, unknown>>(),
  payments: new Map<string, Record<string, unknown>>(),
  dedupe: new Set<string>(),
  webhookEvents: [] as Array<Record<string, unknown>>,
  audits: [] as Array<Record<string, unknown>>,
  releases: 0,
  adminNotices: 0,
  memberReceipts: 0,
  guestReceipts: 0,
  competitionRpcMode: "skipped" as "skipped" | "malformed" | "error",
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const filters: Array<[string, unknown]> = [];
      let op: "select" | "update" | "insert" | "delete" | null = null;
      let patch: Record<string, unknown> | null = null;
      const builder: any = {
        select: () => {
          if (op === null) op = "select";
          return builder;
        },
        eq: (c: string, v: unknown) => {
          filters.push([c, v]);
          return builder;
        },
        in: (c: string, values: unknown[]) => {
          filters.push([c, values]);
          return builder;
        },
        is: (c: string, v: unknown) => {
          filters.push([c, v]);
          return builder;
        },
        order: () => builder,
        limit: () => builder,
        update: (p: Record<string, unknown>) => {
          op = "update";
          patch = p;
          return builder;
        },
        insert: async (row: Record<string, unknown>) => {
          if (table === "hitpay_webhook_events") {
            const key = `${String(row.payment_request_id)}:${String(row.event_type)}`;
            if (state.dedupe.has(key)) {
              return {
                error: {
                  code: "23505",
                  message: "duplicate key value violates unique constraint (hitpay_webhook_events_uniq)",
                },
              };
            }
            state.dedupe.add(key);
            return { error: null };
          }
          if (table === "webhook_events") {
            state.webhookEvents.push(row);
            return { error: null };
          }
          return { data: row, error: null };
        },
        delete: () => {
          op = "delete";
          return builder;
        },
        maybeSingle: async () => {
          if (table === "orders" && op === "select") {
            const id = filters.find(([c]) => c === "id")?.[1];
            return { data: state.orders.get(String(id)) ?? null, error: null };
          }
          if (table === "payments" && op === "select") {
            const orderId = filters.find(([c]) => c === "order_id")?.[1];
            const provider = filters.find(([c]) => c === "provider")?.[1];
            const row = [...state.payments.values()].find(
              (p) => String(p.order_id) === String(orderId) && (!provider || String(p.provider) === String(provider)),
            );
            return { data: row ?? null, error: null };
          }
          if (table === "payments" && op === "update") {
            const id = filters.find(([c]) => c === "id")?.[1];
            const expectedStatus = filters.find(([c]) => c === "status")?.[1];
            const row = state.payments.get(String(id));
            // Mirror the production compare-and-set: the write only lands when
            // the row still carries the status the handler read.
            if (!row || (expectedStatus !== undefined && row.status !== expectedStatus)) {
              return { data: null, error: null };
            }
            Object.assign(row, patch);
            return { data: { id: row.id }, error: null };
          }
          if (table === "orders" && op === "update") {
            const id = filters.find(([c]) => c === "id")?.[1];
            const row = state.orders.get(String(id));
            if (!row) return { data: null, error: null };
            Object.assign(row, patch);
            return { data: { ...row }, error: null };
          }
          return { data: null, error: null };
        },
        then: (resolve: (value: unknown) => unknown) => {
          if (table === "hitpay_webhook_events" && op === "delete") {
            const pr = filters.find(([c]) => c === "payment_request_id")?.[1];
            const et = filters.find(([c]) => c === "event_type")?.[1];
            state.dedupe.delete(`${String(pr)}:${String(et)}`);
            state.releases++;
            resolve({ error: null });
            return undefined;
          }
          return Promise.resolve({ data: null, error: null }).then(resolve);
        },
      };
      return builder;
    },
    rpc: async (name: string) => {
      if (name !== "fulfil_paid_competition_order") return { data: null, error: null };
      if (state.competitionRpcMode === "error") {
        return { data: null, error: { code: "XX000", message: "simulated RPC outage" } };
      }
      if (state.competitionRpcMode === "malformed") {
        return { data: null, error: null };
      }
      // Production database RPC returns an explicit typed "skipped" for this
      // merchandise-only fixture. Null is invalid and must stay 500.
      return { data: { fulfilled: false, skipped: true }, error: null };
    },
  },
}));

vi.mock("@/lib/payment-audit.server", () => ({
  logPaymentAudit: async (row: Record<string, unknown>) => {
    state.audits.push(row);
  },
}));
vi.mock("@/lib/store-events.server", () => ({ recordStoreEvent: async () => ({ ok: true }) }));
vi.mock("@/lib/notify-admins.server", () => ({ notifyAdmins: async () => {
  state.adminNotices++;
  return { ok: true };
} }));
vi.mock("@/lib/notify.server", () => ({ notifyUsers: async () => ({ ok: true }) }));
vi.mock("@/lib/guest-account.server", () => ({
  handleGuestOrderPaid: async () => {
    state.guestReceipts++;
    return { ok: true };
  },
  sendMemberOrderReceipt: async () => {
    state.memberReceipts++;
    return { ok: true };
  },
}));
vi.mock("@/lib/membership-emails.server", () => ({ sendMembershipReceipt: async () => ({ ok: true }) }));
vi.mock("@/lib/entry-checkout.server", () => ({
  ENTRY_TAG_LEAGUE: "league",
  parseEntryTag: () => null,
}));

function signHitpay(payload: Record<string, string>, salt: string): string {
  const keys = Object.keys(payload)
    .filter((k) => k !== "hmac")
    .sort();
  const src = keys.map((k) => `${k}${payload[k]}`).join("");
  return createHmac("sha256", salt).update(src).digest("hex");
}

async function invoke(input: Record<string, string>) {
  const body = { ...input, hmac: signHitpay(input, TEST_SALT) };
  const { Route } = await import("@/routes/api.public.webhooks.hitpay");
  const handler = (Route.options as any).server?.handlers?.POST;
  const response = await handler({
    request: new Request("http://localhost/api/public/webhooks/hitpay", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
  return { response, body: await response.text() };
}

function seedSettledOrder(opts: {
  orderId: string;
  orderStatus: string;
  paymentStatus: string;
  providerRef: string;
}) {
  state.orders.set(opts.orderId, {
    id: opts.orderId,
    status: opts.orderStatus,
    user_id: null,
    total_cents: 5000,
    currency: "MYR",
    payment_mode: null,
    guest_email: null,
    guest_token: null,
    shipping_name: null,
    notes: null,
  });
  state.payments.set(`pay_${opts.orderId}`, {
    id: `pay_${opts.orderId}`,
    order_id: opts.orderId,
    provider: "hitpay",
    status: opts.paymentStatus,
    provider_ref: opts.providerRef,
    amount_cents: 5000,
    currency: "MYR",
  });
}

const savedEnv = {
  HITPAY_SALT: process.env.HITPAY_SALT,
  HITPAY_SANDBOX_SALT: process.env.HITPAY_SANDBOX_SALT,
  HITPAY_LIVE_SALT: process.env.HITPAY_LIVE_SALT,
};

beforeEach(() => {
  process.env.HITPAY_SALT = TEST_SALT;
  delete process.env.HITPAY_SANDBOX_SALT;
  delete process.env.HITPAY_LIVE_SALT;
  state.orders.clear();
  state.payments.clear();
  state.dedupe.clear();
  state.webhookEvents = [];
  state.audits = [];
  state.releases = 0;
  state.adminNotices = 0;
  state.memberReceipts = 0;
  state.guestReceipts = 0;
  state.competitionRpcMode = "skipped";
});

afterEach(() => {
  if (savedEnv.HITPAY_SALT === undefined) delete process.env.HITPAY_SALT;
  else process.env.HITPAY_SALT = savedEnv.HITPAY_SALT;
  if (savedEnv.HITPAY_SANDBOX_SALT === undefined) delete process.env.HITPAY_SANDBOX_SALT;
  else process.env.HITPAY_SANDBOX_SALT = savedEnv.HITPAY_SANDBOX_SALT;
  if (savedEnv.HITPAY_LIVE_SALT === undefined) delete process.env.HITPAY_LIVE_SALT;
  else process.env.HITPAY_LIVE_SALT = savedEnv.HITPAY_LIVE_SALT;
});

describe("PACKET C0: order-status CAS — late deliveries never downgrade settled orders", () => {
  it("a late failed event does not move a paid order back to failed", async () => {
    seedSettledOrder({ orderId: "ord_cas_paid", orderStatus: "paid", paymentStatus: "pending", providerRef: "pr_cas_paid" });

    const { response, body } = await invoke({
      status: "failed",
      amount: "50.00",
      currency: "MYR",
      reference_number: "ord_cas_paid",
      payment_request_id: "pr_cas_paid",
    });

    expect(response.status).toBe(200);
    expect(body).toBe("Order already settled — failure event ignored");
    expect(state.orders.get("ord_cas_paid")?.status).toBe("paid");
    expect(state.payments.get("pay_ord_cas_paid")?.status).toBe("pending");
    expect(state.audits).toEqual(
      expect.arrayContaining([expect.objectContaining({ action: "webhook_stale_failure_ignored" })]),
    );
    expect(state.webhookEvents).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ http_status: 200, error: expect.stringContaining("stale_failure_ignored") }),
      ]),
    );
  });

  it("replays missed merchant and member messages after a deduped paid delivery", async () => {
    seedSettledOrder({ orderId: "ord_replay", orderStatus: "paid", paymentStatus: "succeeded", providerRef: "pr_replay" });
    state.orders.get("ord_replay")!.user_id = "member_1";
    state.dedupe.add("pr_replay:completed");

    const { response } = await invoke({
      status: "completed", amount: "50.00", currency: "MYR",
      reference_number: "ord_replay", payment_request_id: "pr_replay",
    });

    expect(response.status).toBe(200);
    expect(state.adminNotices).toBe(1);
    expect(state.memberReceipts).toBe(1);
    expect(state.orders.get("ord_replay")?.status).toBe("paid");
  });

  it("lets a deduped completed delivery recover a still-pending Store order", async () => {
    seedSettledOrder({ orderId: "ord_pending_replay", orderStatus: "pending", paymentStatus: "pending", providerRef: "pr_pending_replay" });
    state.dedupe.add("pr_pending_replay:completed");

    const { response, body } = await invoke({
      status: "completed", amount: "50.00", currency: "MYR",
      reference_number: "ord_pending_replay", payment_request_id: "pr_pending_replay",
    });

    expect(response.status, body).toBe(200);
    expect(state.orders.get("ord_pending_replay")?.status).toBe("paid");
    expect(state.payments.get("pay_ord_pending_replay")?.status).toBe("succeeded");
    expect(state.adminNotices).toBe(1);
  });

  it("a deduped pending retry still rejects mismatched money evidence", async () => {
    seedSettledOrder({ orderId: "ord_pending_bad", orderStatus: "pending", paymentStatus: "pending", providerRef: "pr_pending_bad" });
    state.dedupe.add("pr_pending_bad:completed");

    const { response } = await invoke({
      status: "completed", amount: "1.00", currency: "MYR",
      reference_number: "ord_pending_bad", payment_request_id: "pr_pending_bad",
    });

    expect(response.status).toBe(200);
    expect(state.orders.get("ord_pending_bad")?.status).toBe("pending");
    expect(state.payments.get("pay_ord_pending_bad")?.status).toBe("pending");
    expect(state.adminNotices).toBe(0);
  });

  it("never replays messages against a mismatched provider reference", async () => {
    seedSettledOrder({ orderId: "ord_wrong_ref", orderStatus: "paid", paymentStatus: "succeeded", providerRef: "pr_real" });
    state.orders.get("ord_wrong_ref")!.user_id = "member_1";
    state.dedupe.add("pr_other:completed");

    const { response } = await invoke({
      status: "completed", amount: "50.00", currency: "MYR",
      reference_number: "ord_wrong_ref", payment_request_id: "pr_other",
    });

    expect(response.status).toBe(200);
    expect(state.adminNotices).toBe(0);
    expect(state.memberReceipts).toBe(0);
  });

  it("never replays paid messages for a mismatched amount or unpaid ledger", async () => {
    seedSettledOrder({ orderId: "ord_wrong_amount", orderStatus: "paid", paymentStatus: "succeeded", providerRef: "pr_wrong_amount" });
    state.orders.get("ord_wrong_amount")!.user_id = "member_1";
    state.dedupe.add("pr_wrong_amount:completed");
    await invoke({
      status: "completed", amount: "1.00", currency: "MYR",
      reference_number: "ord_wrong_amount", payment_request_id: "pr_wrong_amount",
    });
    expect(state.adminNotices).toBe(0);
    expect(state.memberReceipts).toBe(0);

    seedSettledOrder({ orderId: "ord_unpaid_ledger", orderStatus: "paid", paymentStatus: "pending", providerRef: "pr_unpaid_ledger" });
    state.orders.get("ord_unpaid_ledger")!.user_id = "member_1";
    state.dedupe.add("pr_unpaid_ledger:completed");
    await invoke({
      status: "completed", amount: "50.00", currency: "MYR",
      reference_number: "ord_unpaid_ledger", payment_request_id: "pr_unpaid_ledger",
    });
    expect(state.adminNotices).toBe(0);
    expect(state.memberReceipts).toBe(0);
  });

  it("replays a guest receipt even after the guest order was linked to an account", async () => {
    seedSettledOrder({ orderId: "ord_guest_replay", orderStatus: "paid", paymentStatus: "succeeded", providerRef: "pr_guest_replay" });
    Object.assign(state.orders.get("ord_guest_replay")!, { user_id: "linked_user", guest_email: "guest@example.test" });
    state.dedupe.add("pr_guest_replay:completed");

    const { response } = await invoke({
      status: "completed", amount: "50.00", currency: "MYR",
      reference_number: "ord_guest_replay", payment_request_id: "pr_guest_replay",
    });

    expect(response.status).toBe(200);
    expect(state.guestReceipts).toBe(1);
    expect(state.memberReceipts).toBe(0);
  });

  it("a late failed event does not move a refunded order back to failed", async () => {
    seedSettledOrder({ orderId: "ord_cas_refunded", orderStatus: "refunded", paymentStatus: "pending", providerRef: "pr_cas_ref" });

    const { response } = await invoke({
      status: "failed",
      amount: "50.00",
      currency: "MYR",
      reference_number: "ord_cas_refunded",
      payment_request_id: "pr_cas_ref",
    });

    expect(response.status).toBe(200);
    expect(state.orders.get("ord_cas_refunded")?.status).toBe("refunded");
  });

  it("a redelivered completed event does not rewrite a shipped order back to paid", async () => {
    seedSettledOrder({ orderId: "ord_cas_shipped", orderStatus: "shipped", paymentStatus: "pending", providerRef: "pr_cas_ship" });

    const { response, body } = await invoke({
      status: "completed",
      amount: "50.00",
      currency: "MYR",
      reference_number: "ord_cas_shipped",
      payment_request_id: "pr_cas_ship",
    });

    expect(response.status).toBe(200);
    expect(body).toBe("Order already fulfilled — delivery ignored");
    expect(state.orders.get("ord_cas_shipped")?.status).toBe("shipped");
    expect(state.audits).toEqual(
      expect.arrayContaining([expect.objectContaining({ action: "webhook_already_fulfilled_ignored" })]),
    );
  });

  it("negative control: an invalid/missing competition fulfilment RPC remains HTTP 500 with dedupe released", async () => {
    for (const mode of ["malformed", "error"] as const) {
      const orderId = `ord_missing_competition_${mode}`;
      const providerRef = `pr_missing_competition_${mode}`;
      seedSettledOrder({ orderId, orderStatus: "pending", paymentStatus: "pending", providerRef });
      state.competitionRpcMode = mode;
      const { response, body } = await invoke({
        status: "completed", amount: "50.00", currency: "MYR",
        reference_number: orderId, payment_request_id: providerRef,
      });
      expect(response.status, body).toBe(500);
      expect(body).toBe("Competition entitlement not fulfilled");
      expect(state.dedupe.has(`${providerRef}:completed`)).toBe(false);
      expect(state.adminNotices).toBe(0);
      expect(state.memberReceipts).toBe(0);
      expect(state.guestReceipts).toBe(0);
    }
  });

  it("NEGATIVE CONTROL: a pending order still fulfils on exact evidence", async () => {
    seedSettledOrder({ orderId: "ord_cas_pending", orderStatus: "pending", paymentStatus: "pending", providerRef: "pr_cas_ok" });

    const { response, body } = await invoke({
      status: "completed",
      amount: "50.00",
      currency: "MYR",
      reference_number: "ord_cas_pending",
      payment_request_id: "pr_cas_ok",
    });

    expect(response.status, body).toBe(200);
    expect(body).toBe("ok");
    expect(state.orders.get("ord_cas_pending")?.status).toBe("paid");
    expect(state.payments.get("pay_ord_cas_pending")?.status).toBe("succeeded");
  });
});

describe("PACKET C0: HMAC verification fails closed on an empty salt", () => {
  it("verifyHmac refuses empty, null, and undefined salts even for a well-formed signature", async () => {
    const { verifyHmac } = await import("@/routes/api.public.webhooks.hitpay");
    const unsigned = { amount: "50.00", currency: "MYR", reference_number: "ord_x" };
    const signed = { ...unsigned, hmac: signHitpay(unsigned, TEST_SALT) };

    expect(verifyHmac(signed, TEST_SALT)).toBe(true);
    expect(verifyHmac(signed, "")).toBe(false);
    expect(verifyHmac(signed, null as any)).toBe(false);
    expect(verifyHmac(signed, undefined as any)).toBe(false);
    expect(verifyHmac(signed, "wrong-salt")).toBe(false);
  });

  it("verifyHeaderHmac refuses empty, null, and undefined salts even for a well-formed signature", async () => {
    const { verifyHeaderHmac } = await import("@/routes/api.public.webhooks.hitpay");
    const raw = JSON.stringify({ status: "completed", amount: "50.00" });
    const sig = createHmac("sha256", TEST_SALT).update(raw).digest("hex");

    expect(verifyHeaderHmac(raw, sig, TEST_SALT)).toBe(true);
    expect(verifyHeaderHmac(raw, sig, "")).toBe(false);
    expect(verifyHeaderHmac(raw, sig, null as any)).toBe(false);
    expect(verifyHeaderHmac(raw, sig, undefined as any)).toBe(false);
    expect(verifyHeaderHmac(raw, null, TEST_SALT)).toBe(false);
  });
});

describe("PACKET C0: zero, negative, and mismatched amounts never fulfil", () => {
  it("a zero amount is a mismatch even against a zero-total order", async () => {
    const { verifyProviderAmount } = await import("@/lib/provider-amount-check");
    const verdict = verifyProviderAmount(
      { amount: "0.00", currency: "MYR" },
      { total_cents: 0, currency: "MYR" },
    );
    expect(verdict.state).toBe("mismatch");
  });

  it("a zero amount against a real total is a mismatch, and negatives never match", async () => {
    const { verifyProviderAmount } = await import("@/lib/provider-amount-check");
    expect(
      verifyProviderAmount({ amount: "0.00", currency: "MYR" }, { total_cents: 5000, currency: "MYR" }).state,
    ).toBe("mismatch");
    // "-5.00" is not a money literal (absent); either way it must never read as a match.
    expect(
      verifyProviderAmount({ amount: "-5.00", currency: "MYR" }, { total_cents: 5000, currency: "MYR" }).state,
    ).not.toBe("match");
    expect(
      verifyProviderAmount({ amount: "50.00", currency: "MYR" }, { total_cents: 5000, currency: "MYR" }).state,
    ).toBe("match");
  });

  it("a mismatched amount is held for reconciliation without touching the ledger", async () => {
    seedSettledOrder({ orderId: "ord_cas_amount", orderStatus: "pending", paymentStatus: "pending", providerRef: "pr_cas_amt" });

    const { response, body } = await invoke({
      status: "completed",
      amount: "1.00",
      currency: "MYR",
      reference_number: "ord_cas_amount",
      payment_request_id: "pr_cas_amt",
    });

    expect(response.status).toBe(200);
    expect(body).toContain("reconciliation");
    expect(state.orders.get("ord_cas_amount")?.status).toBe("pending");
    expect(state.payments.get("pay_ord_cas_amount")?.status).toBe("pending");
  });
});

describe("PACKET C0: idempotency lease safety", () => {
  it("a throwing transport becomes the named fail-closed error, not a raw exception", async () => {
    const { recordHitpayWebhookEvent } = await import("@/lib/hitpay-idempotency.server");
    const rejecting = { from: () => ({ insert: async () => { throw new Error("connection reset"); } }) };
    await expect(
      recordHitpayWebhookEvent(rejecting as any, { paymentRequestId: "pr_x", eventType: "completed", payload: {} }),
    ).rejects.toThrow("HITPAY_DEDUPE_UNAVAILABLE");
    const syncThrowing = {
      from: () => { throw new Error("client gone"); },
    };
    await expect(
      recordHitpayWebhookEvent(syncThrowing as any, { paymentRequestId: "pr_x", eventType: "completed", payload: {} }),
    ).rejects.toThrow("HITPAY_DEDUPE_UNAVAILABLE");
  });

  it("a keyless claim fails closed instead of latching one shared row", async () => {
    const { recordHitpayWebhookEvent } = await import("@/lib/hitpay-idempotency.server");
    const ok = { from: () => ({ insert: async () => ({ error: null }) }) };
    await expect(
      recordHitpayWebhookEvent(ok as any, { paymentRequestId: "", eventType: "completed", payload: {} }),
    ).rejects.toThrow("HITPAY_DEDUPE_UNAVAILABLE");
  });

  it("the release path resolves — never throws — on every failure shape", async () => {
    const { releaseHitpayWebhookEvent } = await import("@/lib/hitpay-idempotency.server");
    await expect(
      releaseHitpayWebhookEvent({ from: () => { throw new Error("down"); } } as any, {
        paymentRequestId: "pr_x",
        eventType: "completed",
      }),
    ).resolves.toMatchObject({ released: false });
    await expect(
      releaseHitpayWebhookEvent({ from: () => ({}) } as any, { paymentRequestId: "pr_x", eventType: "completed" }),
    ).resolves.toMatchObject({ released: false, error: "delete_not_available" });
    // A non-Error throw still yields a message rather than `error: undefined`.
    const stringThrowing = {
      from: () => ({
        delete: () => { throw "socket hung up"; },
      }),
    };
    await expect(
      releaseHitpayWebhookEvent(stringThrowing as any, { paymentRequestId: "pr_x", eventType: "completed" }),
    ).resolves.toMatchObject({ released: false, error: "socket hung up" });
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

type FakeJob = {
  id: string;
  order_id: string;
  kind: "merchant_email" | "buyer_receipt";
  recipient_user_id: string | null;
  attempts: number;
  lease_id: string;
};

type FakeOrder = {
  id: string;
  status: string;
  user_id: string | null;
  guest_email: string | null;
  guest_token: string | null;
  shipping_name: string | null;
  total_cents: number;
  currency: string;
  payment_mode: string | null;
  commerce_quote: { quote_hash: string; grand_total_cents: number; currency: string } | null;
};

type FakePayment = {
  id: string;
  provider: string;
  provider_ref: string | null;
  amount_cents: number;
  currency: string;
  status: string;
};

type FakeAttempt = {
  mode: string;
  state: string;
  provider_ref: string | null;
  payment_id: string | null;
  quote_hash: string;
};

type Filter = { kind: "eq" | "in" | "gt"; column: string; value: unknown };
type UpdateCall = {
  table: string;
  patch: Record<string, unknown>;
  filters: Filter[];
};
type ReadCall = { table: string; filters: Filter[]; limit?: number };

const state = vi.hoisted(() => ({
  jobs: [] as FakeJob[],
  orders: new Map<string, FakeOrder>(),
  payments: new Map<string, FakePayment[]>(),
  attempts: new Map<string, FakeAttempt>(),
  roles: new Map<string, Array<{ role: string }>>(),
  userEmails: new Map<string, string | null>(),
  saveResponses: new Map<string, { data: unknown; error: unknown }>(),
  updates: [] as UpdateCall[],
  reads: [] as ReadCall[],
  from: vi.fn(),
  rpc: vi.fn(),
  getUserById: vi.fn(),
  sendEmail: vi.fn(),
  guestReceipt: vi.fn(),
  memberReceipt: vi.fn(),
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: state.from,
    rpc: state.rpc,
    auth: { admin: { getUserById: state.getUserById } },
  },
}));

vi.mock("@/lib/email/send.server", () => ({
  sendTransactionalEmailServer: state.sendEmail,
}));

vi.mock("@/lib/guest-account.server", () => ({
  handleGuestOrderPaid: state.guestReceipt,
  sendMemberOrderReceipt: state.memberReceipt,
}));

import { dispatchStorePaidDeliveries } from "@/lib/store-paid-delivery.server";

function job(overrides: Partial<FakeJob> = {}): FakeJob {
  return {
    id: "job-1",
    order_id: "order-1",
    kind: "merchant_email",
    recipient_user_id: "admin-1",
    attempts: 1,
    lease_id: "lease-1",
    ...overrides,
  };
}

function order(overrides: Partial<FakeOrder> = {}): FakeOrder {
  return {
    id: "order-1",
    status: "paid",
    user_id: null,
    guest_email: null,
    guest_token: null,
    shipping_name: "Captain",
    total_cents: 7900,
    currency: "MYR",
    payment_mode: "sandbox",
    commerce_quote: { quote_hash: "quote-1", grand_total_cents: 7900, currency: "MYR" },
    ...overrides,
  };
}

function payment(overrides: Partial<FakePayment> = {}): FakePayment {
  return {
    id: "payment-1",
    provider: "hitpay",
    provider_ref: "hitpay-ref-1",
    amount_cents: 7900,
    currency: "MYR",
    status: "succeeded",
    ...overrides,
  };
}

function filterRows(filters: Filter[], rows: Array<Record<string, unknown>>) {
  return rows.filter((row) =>
    filters.every((filter) => {
      if (filter.kind === "eq") return row[filter.column] === filter.value;
      if (filter.kind === "in") return (filter.value as unknown[]).includes(row[filter.column]);
      return true;
    }),
  );
}

function makeBuilder(table: string) {
  const filters: Filter[] = [];
  let operation: "read" | "update" = "read";
  let patch: Record<string, unknown> = {};
  let requestedLimit: number | undefined;

  const builder: Record<string, any> = {
    select: () => builder,
    update: (nextPatch: Record<string, unknown>) => {
      operation = "update";
      patch = nextPatch;
      state.updates.push({ table, patch, filters });
      return builder;
    },
    eq: (column: string, value: unknown) => {
      filters.push({ kind: "eq", column, value });
      return builder;
    },
    in: (column: string, value: unknown[]) => {
      filters.push({ kind: "in", column, value });
      return builder;
    },
    gt: (column: string, value: unknown) => {
      filters.push({ kind: "gt", column, value });
      return builder;
    },
    limit: (value: number) => {
      requestedLimit = value;
      return Promise.resolve(resolveQuery(table, operation, patch, filters, requestedLimit));
    },
    maybeSingle: () =>
      Promise.resolve(resolveQuery(table, operation, patch, filters, requestedLimit)),
  };

  return builder;
}

function resolveQuery(
  table: string,
  operation: "read" | "update",
  patch: Record<string, unknown>,
  filters: Filter[],
  requestedLimit?: number,
) {
  if (operation === "update") {
    const id = filters.find((filter) => filter.column === "id")?.value;
    return state.saveResponses.get(String(id)) ?? { data: { id }, error: null };
  }

  state.reads.push({ table, filters: [...filters], ...(requestedLimit ? { limit: requestedLimit } : {}) });
  const id = filters.find((filter) => filter.column === "id")?.value;

  if (table === "orders") {
    return { data: state.orders.get(String(id)) ?? null, error: null };
  }
  if (table === "payments") {
    const orderId = filters.find((filter) => filter.column === "order_id")?.value;
    const rows = filterRows(
      filters.filter((filter) => filter.column !== "order_id"),
      state.payments.get(String(orderId)) ?? [],
    );
    return { data: requestedLimit ? rows.slice(0, requestedLimit) : rows, error: null };
  }
  if (table === "store_payment_attempts") {
    const orderId = filters.find((filter) => filter.column === "order_id")?.value;
    const attempt = state.attempts.get(String(orderId));
    return { data: attempt && filterRows(filters.filter((filter) => filter.column !== "order_id"), [attempt])[0] || null,
      error: null };
  }
  if (table === "user_roles") {
    const userId = filters.find((filter) => filter.column === "user_id")?.value;
    const rows = filterRows(
      filters.filter((filter) => filter.column !== "user_id"),
      state.roles.get(String(userId)) ?? [],
    );
    return { data: requestedLimit ? rows.slice(0, requestedLimit) : rows, error: null };
  }
  if (table === "store_paid_delivery_jobs") {
    return { data: null, error: null };
  }
  throw new Error(`unexpected table read: ${table}`);
}

function updateFor(jobId: string) {
  const update = state.updates.find((candidate) =>
    candidate.filters.some((filter) => filter.column === "id" && filter.value === jobId),
  );
  expect(update).toBeDefined();
  return update!;
}

function expectLeaseBound(update: UpdateCall, expected: FakeJob) {
  expect(update.table).toBe("store_paid_delivery_jobs");
  expect(update.filters).toEqual(
    expect.arrayContaining([
      { kind: "eq", column: "id", value: expected.id },
      { kind: "eq", column: "lease_id", value: expected.lease_id },
      { kind: "eq", column: "status", value: "sending" },
      expect.objectContaining({ kind: "gt", column: "lease_until" }),
    ]),
  );
}

beforeEach(() => {
  state.jobs.length = 0;
  state.orders.clear();
  state.payments.clear();
  state.attempts.clear();
  state.attempts.set("order-1", {
    mode: "sandbox", state: "ready", provider_ref: "hitpay-ref-1", payment_id: "payment-1", quote_hash: "quote-1",
  });
  state.roles.clear();
  state.userEmails.clear();
  state.saveResponses.clear();
  state.updates.length = 0;
  state.reads.length = 0;

  state.from.mockReset().mockImplementation((table: string) => makeBuilder(table));
  state.rpc.mockReset().mockImplementation(async (name: string) => {
    if (name !== "claim_store_paid_deliveries") throw new Error(`unexpected rpc: ${name}`);
    return { data: state.jobs, error: null };
  });
  state.getUserById.mockReset().mockImplementation(async (userId: string) => ({
    data: { user: { email: state.userEmails.get(userId) ?? null } },
    error: null,
  }));
  state.sendEmail.mockReset().mockResolvedValue({ sent: true, messageId: "email-1" });
  state.guestReceipt.mockReset().mockResolvedValue({
    receipt: { sent: true, messageId: "receipt-1" },
    welcome: { sent: true, messageId: "welcome-1" },
  });
  state.memberReceipt.mockReset().mockResolvedValue({ sent: true, messageId: "member-1" });
});

describe("store paid delivery worker", () => {
  it("accepts a merchant email for an exact paid payment and role with a stable key and secure link", async () => {
    const paidOrder = order();
    const paidPayment = payment();
    const merchantJob = job();
    state.jobs.push(merchantJob);
    state.orders.set(paidOrder.id, paidOrder);
    state.payments.set(paidOrder.id, [paidPayment]);
    state.roles.set("admin-1", [{ role: "admin" }]);
    state.userEmails.set("admin-1", "owner@example.com");

    expect(await dispatchStorePaidDeliveries()).toBe(1);
    expect(await dispatchStorePaidDeliveries()).toBe(1);

    expect(state.sendEmail).toHaveBeenCalledTimes(2);
    for (const [args] of state.sendEmail.mock.calls) {
      expect(args).toMatchObject({
        templateName: "event-notification",
        recipientEmail: "owner@example.com",
        idempotencyKey: "admin_store_sale:order-1:email:admin-1",
        templateData: {
          body: "MYR 79.00 order paid by Captain.",
          url: "https://ilwirsports.app/admin/orders/order-1",
        },
      });
      expect(args.templateData.title).toMatch(/^New sale/);
    }

    const paymentRead = state.reads.find((read) => read.table === "payments");
    expect(paymentRead?.filters).toEqual(
      expect.arrayContaining([
        { kind: "eq", column: "order_id", value: "order-1" },
        { kind: "in", column: "status", value: ["succeeded", "refunded"] },
      ]),
    );
    const roleRead = state.reads.find((read) => read.table === "user_roles");
    expect(roleRead?.filters).toEqual(
      expect.arrayContaining([
        { kind: "eq", column: "user_id", value: "admin-1" },
        { kind: "in", column: "role", value: ["admin", "super_admin"] },
      ]),
    );
    expectLeaseBound(updateFor("job-1"), merchantJob);
    expect(updateFor("job-1").patch).toEqual({ status: "accepted", last_error: null });
  });

  it.each([
    {
      label: "refund requested",
      paidOrder: order({ status: "refund_requested" }),
      paidPayment: payment(),
      title: "Paid order - refund requested",
      body: "MYR 79.00 order paid by Captain; refund requested.",
    },
    {
      label: "fully refunded",
      paidOrder: order({ status: "refunded" }),
      paidPayment: payment({ status: "refunded" }),
      title: "Order refunded",
      body: "MYR 79.00 paid order for Captain was refunded.",
    },
  ])(
    "delivers an already-paid job after the order is $label",
    async ({ paidOrder, paidPayment, title, body }) => {
      const merchantJob = job();
      state.jobs.push(merchantJob);
      state.orders.set(paidOrder.id, paidOrder);
      state.payments.set(paidOrder.id, [paidPayment]);
      state.roles.set("admin-1", [{ role: "admin" }]);
      state.userEmails.set("admin-1", "owner@example.com");

      expect(await dispatchStorePaidDeliveries()).toBe(1);

      expect(state.sendEmail).toHaveBeenCalledWith(expect.objectContaining({
        templateData: expect.objectContaining({ title, body }),
      }));
      expect(updateFor(merchantJob.id).patch).toEqual({ status: "accepted", last_error: null });
    },
  );

  it("delivers the original buyer receipt after a confirmed full refund", async () => {
    const buyerJob = job({ kind: "buyer_receipt", recipient_user_id: null });
    state.jobs.push(buyerJob);
    state.orders.set("order-1", order({
      status: "refunded", guest_email: "guest@example.com", guest_token: "guest-token",
    }));
    state.payments.set("order-1", [payment({ status: "refunded" })]);

    expect(await dispatchStorePaidDeliveries()).toBe(1);
    expect(state.guestReceipt).toHaveBeenCalledWith(expect.objectContaining({
      orderId: "order-1", guestEmail: "guest@example.com", totalCents: 7900, currency: "MYR",
    }));
    expect(updateFor(buyerJob.id).patch).toEqual({ status: "accepted", last_error: null });
  });

  it.each([
    { attempts: 2, expectedStatus: "queued" },
    { attempts: 5, expectedStatus: "failed" },
  ])("requeues transient email failure with bounded attempts ($attempts)", async ({ attempts, expectedStatus }) => {
    const merchantJob = job({ attempts });
    state.jobs.push(merchantJob);
    state.orders.set("order-1", order());
    state.payments.set("order-1", [payment()]);
    state.roles.set("admin-1", [{ role: "admin" }]);
    state.userEmails.set("admin-1", "owner@example.com");
    state.sendEmail.mockResolvedValue({ sent: false, reason: "provider_unavailable" });

    expect(await dispatchStorePaidDeliveries()).toBe(0);

    const update = updateFor("job-1");
    expectLeaseBound(update, merchantJob);
    expect(update.patch).toMatchObject({
      status: expectedStatus,
      last_error: "store_paid_email_send_failed",
    });
    expect(new Date(String(update.patch.next_attempt_at)).getTime()).toBeGreaterThan(Date.now());
  });

  it("suppresses a role-revoked merchant job without sending or leaking order data", async () => {
    const merchantJob = job();
    state.jobs.push(merchantJob);
    state.orders.set("order-1", order({ guest_email: "private@example.com" }));
    state.payments.set("order-1", [payment()]);
    state.roles.set("admin-1", []);
    state.userEmails.set("admin-1", "owner@example.com");

    expect(await dispatchStorePaidDeliveries()).toBe(0);

    expect(state.sendEmail).not.toHaveBeenCalled();
    const update = updateFor("job-1");
    expectLeaseBound(update, merchantJob);
    expect(update.patch).toEqual({ status: "suppressed", last_error: "recipient_role_changed" });
    expect(JSON.stringify(state.updates)).not.toContain("private@example.com");
  });

  it("accepts a buyer guest receipt only after both receipt and welcome outcomes succeed", async () => {
    const buyerJob = job({ kind: "buyer_receipt", recipient_user_id: null });
    state.jobs.push(buyerJob);
    state.orders.set("order-1", order({ guest_email: "guest@example.com", guest_token: "guest-token" }));
    state.payments.set("order-1", [payment()]);

    expect(await dispatchStorePaidDeliveries()).toBe(1);

    expect(state.guestReceipt).toHaveBeenCalledWith({
      orderId: "order-1",
      guestEmail: "guest@example.com",
      guestToken: "guest-token",
      shippingName: "Captain",
      totalCents: 7900,
      currency: "MYR",
    });
    expect(state.sendEmail).not.toHaveBeenCalled();
    expect(state.memberReceipt).not.toHaveBeenCalled();
    expect(updateFor("job-1").patch).toEqual({ status: "accepted", last_error: null });
  });

  it.each([
    {
      label: "receipt",
      error: "store_paid_email_send_failed",
      result: {
        receipt: { sent: false, reason: "receipt_send_failed" },
        welcome: { sent: true, messageId: "welcome-1" },
      },
    },
    {
      label: "welcome",
      error: "store_paid_guest_welcome_unavailable_after_receipt",
      result: {
        receipt: { sent: true, messageId: "receipt-1" },
        welcome: { sent: false, reason: "welcome_send_failed" },
      },
    },
  ])("requeues a buyer guest job when the $label outcome fails", async ({ result, error }) => {
    const buyerJob = job({ kind: "buyer_receipt", recipient_user_id: null });
    state.jobs.push(buyerJob);
    state.orders.set("order-1", order({ guest_email: "guest@example.com" }));
    state.payments.set("order-1", [payment()]);
    state.guestReceipt.mockResolvedValue(result);

    expect(await dispatchStorePaidDeliveries()).toBe(0);

    const update = updateFor("job-1");
    expectLeaseBound(update, buyerJob);
    expect(update.patch).toMatchObject({
      status: "queued",
      last_error: error,
    });
  });

  it("records a suppressed guest welcome without hiding the accepted receipt", async () => {
    state.jobs.push(job({ kind: "buyer_receipt", recipient_user_id: null }));
    state.orders.set("order-1", order({ guest_email: "guest@example.com" }));
    state.payments.set("order-1", [payment()]);
    state.guestReceipt.mockResolvedValue({
      receipt: { sent: true, messageId: "receipt-1" },
      welcome: { sent: false, reason: "suppressed" },
    });

    expect(await dispatchStorePaidDeliveries()).toBe(0);
    expect(updateFor("job-1").patch).toEqual({
      status: "suppressed",
      last_error: "guest_welcome_suppressed_after_receipt",
    });
  });

  it.each([
    {
      label: "unpaid order",
      order: order({ status: "pending" }),
      payment: payment({ status: "pending" }),
      error: "store_paid_order_unavailable",
    },
    {
      label: "failed payment",
      order: order(),
      payment: payment({ status: "failed" }),
      error: "store_paid_payment_not_captured",
    },
    {
      // D-276: a paid-status order whose ONLY payment row is still pending was
      // moved by a non-authoritative path (sandbox simulator) — never deliver.
      label: "pending payment",
      order: order(),
      payment: payment({ status: "pending" }),
      error: "store_paid_payment_not_captured",
    },
    {
      label: "pending_review payment",
      order: order(),
      payment: payment({ status: "pending_review" }),
      error: "store_paid_payment_not_captured",
    },
    {
      label: "amount mismatch",
      order: order(),
      payment: payment({ amount_cents: 1 }),
      error: "store_paid_payment_mismatch",
    },
    {
      label: "currency mismatch",
      order: order(),
      payment: payment({ currency: "SGD" }),
      error: "store_paid_payment_mismatch",
    },
  ])("never sends for an $label", async ({ order: paidOrder, payment: paidPayment, error }) => {
    const merchantJob = job();
    state.jobs.push(merchantJob);
    state.orders.set("order-1", paidOrder);
    state.payments.set("order-1", [paidPayment]);
    state.roles.set("admin-1", [{ role: "admin" }]);
    state.userEmails.set("admin-1", "owner@example.com");

    expect(await dispatchStorePaidDeliveries()).toBe(0);

    expect(state.sendEmail).not.toHaveBeenCalled();
    expect(state.guestReceipt).not.toHaveBeenCalled();
    expect(state.memberReceipt).not.toHaveBeenCalled();
    expect(updateFor("job-1").patch).toMatchObject({
      status: "queued",
      last_error: error,
    });
    expect(state.updates.every((update) => update.table === "store_paid_delivery_jobs")).toBe(true);
  });

  it.each([
    { label: "missing attempt", attempt: null, order: order() },
    { label: "different provider reference", attempt: {
      mode: "sandbox", state: "ready", provider_ref: "other-ref", payment_id: "payment-1", quote_hash: "quote-1",
    }, order: order() },
    { label: "different payment row", attempt: {
      mode: "sandbox", state: "ready", provider_ref: "hitpay-ref-1", payment_id: "other-payment", quote_hash: "quote-1",
    }, order: order() },
    { label: "different quote", attempt: {
      mode: "sandbox", state: "ready", provider_ref: "hitpay-ref-1", payment_id: "payment-1", quote_hash: "other-quote",
    }, order: order() },
    { label: "different mode", attempt: {
      mode: "sandbox", state: "ready", provider_ref: "hitpay-ref-1", payment_id: "payment-1", quote_hash: "quote-1",
    }, order: order({ payment_mode: "live" }) },
  ])("rejects a paid HitPay order with $label before email", async ({ attempt, order: paidOrder }) => {
    state.jobs.push(job());
    state.orders.set("order-1", paidOrder);
    state.payments.set("order-1", [payment()]);
    if (attempt) state.attempts.set("order-1", attempt);
    else state.attempts.delete("order-1");
    state.roles.set("admin-1", [{ role: "admin" }]);
    state.userEmails.set("admin-1", "owner@example.com");

    expect(await dispatchStorePaidDeliveries()).toBe(0);
    expect(state.sendEmail).not.toHaveBeenCalled();
    expect(updateFor("job-1").patch).toMatchObject({
      status: "queued", last_error: "store_paid_attempt_mismatch",
    });
  });

  it("rejects a HitPay order whose frozen quote no longer matches its amount", async () => {
    state.jobs.push(job());
    state.orders.set("order-1", order({ commerce_quote: {
      quote_hash: "quote-1", grand_total_cents: 1, currency: "MYR",
    } }));
    state.payments.set("order-1", [payment()]);
    state.roles.set("admin-1", [{ role: "admin" }]);
    state.userEmails.set("admin-1", "owner@example.com");

    expect(await dispatchStorePaidDeliveries()).toBe(0);
    expect(state.sendEmail).not.toHaveBeenCalled();
    expect(updateFor("job-1").patch).toMatchObject({ last_error: "store_paid_attempt_mismatch" });
  });

  it("keeps an approved DuitNow receipt independent of HitPay attempt rows", async () => {
    state.jobs.push(job());
    state.orders.set("order-1", order({ payment_mode: null, commerce_quote: null }));
    state.payments.set("order-1", [payment({ provider: "duitnow", provider_ref: "receipt/private/1" })]);
    state.attempts.delete("order-1");
    state.roles.set("admin-1", [{ role: "admin" }]);
    state.userEmails.set("admin-1", "owner@example.com");

    expect(await dispatchStorePaidDeliveries()).toBe(1);
    expect(state.sendEmail).toHaveBeenCalledWith(expect.objectContaining({
      templateData: expect.objectContaining({ title: "Order paid" }),
    }));
  });

  it("processes independent jobs with separate lease-bound saves", async () => {
    const merchantJob = job({ id: "job-merchant", lease_id: "lease-merchant" });
    const buyerJob = job({
      id: "job-buyer",
      kind: "buyer_receipt",
      recipient_user_id: null,
      lease_id: "lease-buyer",
    });
    state.jobs.push(merchantJob, buyerJob);
    state.orders.set("order-1", order({ user_id: "member-1" }));
    state.payments.set("order-1", [payment()]);
    state.roles.set("admin-1", [{ role: "admin" }]);
    state.userEmails.set("admin-1", "owner@example.com");
    state.sendEmail.mockResolvedValue({ sent: false, reason: "provider_unavailable" });

    expect(await dispatchStorePaidDeliveries()).toBe(1);

    const merchantUpdate = updateFor("job-merchant");
    const buyerUpdate = updateFor("job-buyer");
    expectLeaseBound(merchantUpdate, merchantJob);
    expectLeaseBound(buyerUpdate, buyerJob);
    expect(merchantUpdate.patch).toMatchObject({
      status: "queued",
      last_error: "store_paid_email_send_failed",
    });
    expect(buyerUpdate.patch).toEqual({ status: "accepted", last_error: null });
    expect(state.memberReceipt).toHaveBeenCalledWith({
      userId: "member-1",
      orderId: "order-1",
      shippingName: "Captain",
      totalCents: 7900,
      currency: "MYR",
    });
  });
});

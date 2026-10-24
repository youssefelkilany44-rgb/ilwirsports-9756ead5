import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Phase C fixes: MEM-01 (skipped != applied), MEM-03 (membership refund
 * revokes), MONEY-02 (paid-after-close records capture + admin notice),
 * MONEY-03 (declined attempt leaves order pending), MONEY-05 (body cap and
 * no unverified payload persistence).
 */

const ORDER_ID = "11111111-1111-4111-8111-111111111111";
const PAYMENT_ID = "22222222-2222-4222-8222-222222222222";
const PROVIDER_REF = "33333333-3333-4333-8333-333333333333";
const INTENT_ID = "44444444-4444-4444-8444-444444444444";
const USER_ID = "55555555-5555-4555-8555-555555555555";
const RB = "rb_canonical_1";

type Op = { table: string; op: string; patch?: Record<string, unknown>; row?: Record<string, unknown> };

const state = vi.hoisted(() => ({
  salt: "phase-c-test-salt",
  ops: [] as Op[],
  order: null as Record<string, unknown> | null,
  payment: null as Record<string, unknown> | null,
  intent: null as Record<string, unknown> | null,
  membership: null as Record<string, unknown> | null,
  rpcResult: { ok: true } as Record<string, unknown>,
  rpcCalls: [] as Array<{ fn: string; args: Record<string, unknown> }>,
  notifyAdmins: [] as Array<Record<string, unknown>>,
  notifyUsers: [] as Array<Record<string, unknown>>,
  receipts: [] as Array<Record<string, unknown>>,
  serverErrors: [] as Array<Record<string, unknown>>,
  cancelled: [] as string[],
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      let op = "select";
      let patch: Record<string, unknown> | undefined;
      const b: any = {
        select: () => b, eq: () => b, is: () => b, in: () => b, order: () => b, limit: () => b,
        update: (p: Record<string, unknown>) => {
          op = "update"; patch = p; state.ops.push({ table, op, patch: p }); return b;
        },
        insert: async (row: Record<string, unknown>) => {
          state.ops.push({ table, op: "insert", row }); return { error: null };
        },
        delete: () => { op = "delete"; state.ops.push({ table, op }); return b; },
        maybeSingle: async () => {
          if (table === "orders") {
            if (op === "update") return { data: state.order ? { ...state.order, ...patch, status: "paid" } : null, error: null };
            return { data: state.order, error: null };
          }
          if (table === "payments") {
            if (op === "update") return { data: state.payment ? { id: state.payment.id } : null, error: null };
            return { data: state.payment, error: null };
          }
          if (table === "memberships") {
            if (op === "update") return { data: state.membership, error: null };
            return { data: state.membership, error: null };
          }
          if (table === "membership_billing_intents" && op === "update") return { data: { id: INTENT_ID }, error: null };
          return { data: null, error: null };
        },
        then: (resolve: (v: unknown) => unknown, reject?: (r: unknown) => unknown) => {
          const data = table === "membership_billing_intents" ? (state.intent ? [state.intent] : [])
            : table === "store_paid_delivery_jobs" ? [] : null;
          return Promise.resolve({ data, error: null }).then(resolve, reject);
        },
      };
      return b;
    },
    rpc: async (fn: string, args: Record<string, unknown>) => {
      state.rpcCalls.push({ fn, args });
      return { data: state.rpcResult, error: null };
    },
  },
}));

vi.mock("@/lib/hitpay-mode", () => ({
  resolveHitpayMode: () => "sandbox",
  resolveWebhookSalts: () => [{ name: "HITPAY_SANDBOX_SALT", value: state.salt }],
  webhookDeliveryMode: () => "sandbox",
}));
// C2-05: the webhook and membership paths resolve through the runtime resolver. Same sandbox fixture and salt.
vi.mock("@/lib/hitpay-runtime.server", () => ({
  resolveHitpayCurrentMode: async () => ({ mode: "sandbox", modeSource: "env" }),
  resolveHitpayRuntime: async (opts?: { mode?: "sandbox" | "live" }) => ({
    mode: opts?.mode ?? "sandbox", apiKey: "test-only-not-a-key", salt: state.salt,
    modeSource: opts?.mode ? "record" : "env", credentialSource: "env",
  }),
  resolveWebhookSaltCandidates: async () => [{ name: "HITPAY_SANDBOX_SALT", value: state.salt }],
  resolveEventWebhookSaltCandidates: async () => [{ name: "HITPAY_SANDBOX_SALT", value: state.salt }],
  HitpayNotReadyError: class HitpayNotReadyError extends Error {},
  probeHitpayLiveKey: async () => ({ ok: true }),
  supabaseRuntimeDb: () => ({ rpc: async () => ({ data: null, error: null }) }),
}));
vi.mock("@/lib/entry-checkout.server", () => ({ ENTRY_TAG_LEAGUE: "league", parseEntryTag: () => null }));
vi.mock("@/lib/notify-admins.server", () => ({
  notifyAdmins: async (args: Record<string, unknown>) => {
    state.notifyAdmins.push(args); return { admins: 1, delivered: true, emailed: 1 };
  },
}));
vi.mock("@/lib/notify.server", () => ({
  notifyUsers: async (args: Record<string, unknown>) => { state.notifyUsers.push(args); return { ok: true }; },
}));
vi.mock("@/lib/membership-emails.server", () => ({
  sendMembershipReceipt: async (args: Record<string, unknown>) => { state.receipts.push(args); },
}));
vi.mock("@/lib/error-reporter.server", () => ({
  reportServerError: async (p: Record<string, unknown>) => { state.serverErrors.push(p); },
}));
vi.mock("@/lib/membership-billing.functions", () => ({
  hitpayCancelRecurring: async (id: string) => { state.cancelled.push(id); return true; },
}));
vi.mock("@/lib/store-events.server", () => ({ recordStoreEvent: async () => undefined }));

function sign(p: Record<string, string>) {
  const src = Object.keys(p).sort().map((k) => `${k}${p[k]}`).join("");
  return createHmac("sha256", state.salt).update(src).digest("hex");
}

async function invoke(input: Record<string, string>, opts: { signed?: boolean; rawOverride?: string } = {}) {
  const body = opts.rawOverride ?? JSON.stringify({ ...input, hmac: opts.signed === false ? "bad" : sign(input) });
  const { Route } = await import("@/routes/api.public.webhooks.hitpay");
  const handler = (Route.options as any).server.handlers.POST;
  const response: Response = await handler({
    request: new Request("http://localhost/api/public/webhooks/hitpay", {
      method: "POST", headers: { "content-type": "application/json" }, body,
    }),
  });
  return { response, body: await response.text() };
}

const updatesTo = (table: string) => state.ops.filter((o) => o.table === table && o.op === "update").map((o) => o.patch);
const webhookRows = () => state.ops.filter((o) => o.table === "webhook_events" && o.op === "insert").map((o) => o.row!);

beforeEach(() => {
  state.ops = [];
  state.order = { id: ORDER_ID, total_cents: 21263, currency: "MYR", status: "pending", payment_mode: "sandbox" };
  state.payment = { id: PAYMENT_ID, status: "pending", provider_ref: PROVIDER_REF, amount_cents: 21263, currency: "MYR" };
  state.intent = {
    id: INTENT_ID, user_id: USER_ID, tier: "pro", cycle: "monthly", amount_cents: 2900, currency: "MYR",
    status: "pending", provider_ref: RB, recurring_billing_id: RB, updated_at: new Date().toISOString(),
    // Every intent carries its environment (backfill + checkout stamp); a NULL
    // is now held as mode_unknown by the webhook.
    payment_mode: "sandbox",
  };
  state.membership = { status: "active", period_end: new Date(Date.now() + 86400_000).toISOString(), recurring_billing_id: RB };
  state.rpcResult = { ok: true };
  state.rpcCalls = [];
  state.notifyAdmins = [];
  state.notifyUsers = [];
  state.receipts = [];
  state.serverErrors = [];
  state.cancelled = [];
});

const memPaid = (over: Record<string, string> = {}) => ({
  status: "completed", amount: "29.00", currency: "MYR", reference: `mem_${INTENT_ID}`,
  recurring_billing_id: RB, payment_id: "charge_1", ...over,
});

describe("MEM-01: a skipped membership event is not an activation", () => {
  it("does not complete the intent, push 'active' or send a receipt when the RPC skips (superseded)", async () => {
    state.rpcResult = { ok: true, skipped: "superseded", canonical: "rb_old" };
    const { response, body } = await invoke(memPaid());
    expect(response.status).toBe(200);
    expect(body).toContain("not applied");
    expect(updatesTo("membership_billing_intents")).toEqual([]);
    expect(state.notifyUsers).toEqual([]);
    expect(state.receipts).toEqual([]);
    expect(state.serverErrors.some((e) => String(e.message).includes("skipped:superseded"))).toBe(true);
    expect(webhookRows().some((r) => String(r.error).startsWith("membership_not_applied"))).toBe(true);
  });

  it("NEGATIVE CONTROL: an applied event still completes the intent and notifies", async () => {
    const { response } = await invoke(memPaid());
    expect(response.status).toBe(200);
    expect(updatesTo("membership_billing_intents")).toEqual([expect.objectContaining({ status: "completed" })]);
    expect(state.notifyUsers).toHaveLength(1);
    expect(state.receipts).toHaveLength(1);
  });
});

describe("MEM-03: membership refunds", () => {
  it("a full refund expires the entitlement now and cancels the provider subscription", async () => {
    const before = Date.now();
    const { response } = await invoke(memPaid({ status: "refunded", refunded_amount: "29.00" }));
    expect(response.status).toBe(200);
    const revoke = updatesTo("memberships")[0]!;
    expect(revoke.status).toBe("expired");
    expect(Date.parse(String(revoke.period_end))).toBeGreaterThanOrEqual(before - 1000);
    expect(Date.parse(String(revoke.period_end))).toBeLessThanOrEqual(Date.now() + 1000);
    expect(state.cancelled).toEqual([RB]);
    expect(state.rpcCalls.filter((c) => c.fn === "apply_membership_event")).toEqual([]);
    expect(state.notifyUsers).toEqual([]);
  });

  it("a partial refund is held for reconciliation without revoking", async () => {
    const { response, body } = await invoke(memPaid({ status: "partially_refunded", refunded_amount: "5.00" }));
    expect(response.status).toBe(200);
    expect(body).toContain("reconciliation");
    expect(updatesTo("memberships")).toEqual([]);
    expect(state.cancelled).toEqual([]);
    expect(webhookRows().some((r) => String(r.error).startsWith("membership_partial_refund"))).toBe(true);
  });
});

const storePaid = (over: Record<string, string> = {}) => ({
  status: "completed", amount: "212.63", currency: "MYR", reference_number: ORDER_ID,
  payment_request_id: PROVIDER_REF, ...over,
});

describe("MONEY-02: paid after the reservation closed", () => {
  it("records the verified capture as succeeded and tells an admin, leaving the order closed", async () => {
    state.order!.status = "abandoned";
    const { response, body } = await invoke(storePaid());
    expect(response.status).toBe(200);
    expect(body).toContain("reconciliation");
    expect(updatesTo("payments")).toEqual([{ status: "succeeded" }]);
    expect(updatesTo("orders")).toEqual([]);
    expect(state.notifyAdmins).toEqual([expect.objectContaining({
      title: "Paid after reservation expired — refund or reinstate",
      dedupeKey: `admin_paid_after_close:${ORDER_ID}`,
    })]);
  });

  it("does not touch the ledger when the capture is not bound to the payment row", async () => {
    state.order!.status = "abandoned";
    state.payment!.provider_ref = "some-other-request";
    await invoke(storePaid());
    expect(updatesTo("payments")).toEqual([]);
    expect(state.notifyAdmins).toHaveLength(1);
  });
});

describe("MONEY-03: a declined attempt does not close the order", () => {
  it("records the payment failure but leaves the order pending", async () => {
    const { response } = await invoke(storePaid({ status: "failed" }));
    expect(response.status).toBe(200);
    expect(updatesTo("payments")).toEqual([{ status: "failed" }]);
    expect(updatesTo("orders")).toEqual([]);
  });

  it("NEGATIVE CONTROL: an expired payment request still closes the order", async () => {
    await invoke(storePaid({ status: "expired" }));
    expect(updatesTo("orders")).toEqual([{ status: "failed" }]);
  });
});

describe("MONEY-05: unauthenticated bodies", () => {
  it("refuses a body over 64 KB with 413 before any write", async () => {
    const { response } = await invoke({}, { rawOverride: JSON.stringify({ pad: "x".repeat(70 * 1024) }) });
    expect(response.status).toBe(413);
    expect(state.ops).toEqual([]);
  });

  it("stores only length + hash for an invalid signature", async () => {
    const { response } = await invoke(storePaid({ secret_probe: "attacker-bytes" }), { signed: false });
    expect(response.status).toBe(401);
    const row = webhookRows().find((r) => r.signature_valid === false)!;
    expect(JSON.stringify(row.payload)).not.toContain("attacker-bytes");
    expect(row.payload).toEqual({
      unverified_body_length: expect.any(Number),
      unverified_body_sha256: expect.stringMatching(/^[a-f0-9]{64}$/),
    });
  });
});

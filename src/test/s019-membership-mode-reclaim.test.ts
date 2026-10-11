/* eslint-disable @typescript-eslint/no-explicit-any -- Fluent Supabase + fetch mocks span heterogeneous shapes. */
/**
 * FR-019-13 / review P1-1 — a membership checkout intent is only ever reused
 * in the environment it was created in.
 *
 * stampIntentPaymentMode fills NULLs only, so a re-claimed intent created in
 * the other environment (or backfilled 'sandbox' before a cutover) kept its old
 * mode, and the `ready` branch handed back its stored checkout URL without
 * looking. The fix: compare the intent's stored mode with the current one; on
 * a mismatch retire that intent (provider-side in ITS environment, then
 * status 'abandoned') and claim a fresh one, whose HitPay calls use its own
 * recorded mode.
 *
 * The runtime stays SANDBOX throughout — the mismatching intent is stamped
 * 'live'. HitPay is never called (fetch is stubbed).
 *
 * createServerFn is replaced by a passthrough builder so the REAL handler runs
 * with an injected auth context (same pattern as 015-download-route.test.ts).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const USER = "11111111-1111-4111-8111-111111111111";
const EMAIL = "reclaim@test.dev";

const db = vi.hoisted(() => ({
  intents: new Map<string, Record<string, any>>(),
  claims: [] as any[],
  rpcCalls: [] as { name: string; args: any }[],
  intentUpdates: [] as { patch: any; filters: [string, string, unknown][] }[],
}));

function chain(table: string) {
  const st: { filters: [string, string, unknown][]; patch: any } = { filters: [], patch: null };
  const matches = (row: Record<string, any>) =>
    st.filters.every(([op, col, v]) =>
      op === "eq" ? row[col] === v : op === "neq" ? row[col] !== v : op === "is" ? (row[col] ?? null) === v : true,
    );
  const run = () => {
    if (table === "membership_tiers") {
      return { data: { price_monthly_cents: 2900, price_yearly_cents: 29000, currency: "MYR", active: true, hitpay_plan_monthly_id: null, hitpay_plan_yearly_id: null }, error: null };
    }
    if (table !== "membership_billing_intents") return { data: null, error: null };
    const rows = [...db.intents.values()].filter(matches);
    if (st.patch) {
      db.intentUpdates.push({ patch: st.patch, filters: [...st.filters] });
      for (const r of rows) Object.assign(r, st.patch);
    }
    return { data: rows[0] ? { ...rows[0] } : null, error: null };
  };
  const q: any = {
    select: () => q,
    order: () => q,
    limit: () => q,
    eq: (c: string, v: unknown) => (st.filters.push(["eq", c, v]), q),
    neq: (c: string, v: unknown) => (st.filters.push(["neq", c, v]), q),
    is: (c: string, v: unknown) => (st.filters.push(["is", c, v]), q),
    update: (patch: any) => ((st.patch = patch), q),
    maybeSingle: async () => run(),
    single: async () => run(),
    then: (res: any, rej: any) => Promise.resolve(run()).then(res, rej),
  };
  return q;
}

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (t: string) => chain(t),
    rpc: async (name: string, args: any) => {
      db.rpcCalls.push({ name, args });
      if (name === "claim_membership_checkout_slot") return { data: db.claims.shift() ?? { ok: false, reason: "no_more_claims" }, error: null };
      if (name === "resolve_provider_creation") {
        const row = db.intents.get(args._intent_id);
        if (row && args._outcome === "created") Object.assign(row, { provider_creation_state: "ready", recurring_billing_id: args._recurring_id, checkout_url: args._checkout_url });
        return { data: { ok: true, state: "ready" }, error: null };
      }
      return { data: { ok: true }, error: null };
    },
    auth: { admin: { getUserById: async () => ({ data: { user: { email: EMAIL } }, error: null }) } },
  },
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder: any = {
      middleware: () => builder,
      inputValidator: (v: (d: unknown) => unknown) => ((builder.validator = v), builder),
      handler: (h: (o: any) => unknown) => async (options?: { data?: unknown }) =>
        h({
          data: builder.validator ? builder.validator(options?.data) : options?.data,
          context: { userId: USER, claims: { email: EMAIL, sub: USER } },
        }),
    };
    return builder;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({ getRequest: () => null }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

const calls: { method: string; url: string; key: string }[] = [];

const ENV = ["HITPAY_MODE", "HITPAY_API_KEY", "HITPAY_SALT", "HITPAY_SANDBOX_API_KEY", "HITPAY_SANDBOX_SALT", "HITPAY_LIVE_API_KEY", "HITPAY_LIVE_SALT"];
const saved: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const k of ENV) { saved[k] = process.env[k]; delete process.env[k]; }
  process.env.HITPAY_MODE = "sandbox";
  process.env.HITPAY_SANDBOX_API_KEY = "sbx-key-not-a-secret";
  process.env.HITPAY_SANDBOX_SALT = "sbx-salt-not-a-secret";
  process.env.HITPAY_LIVE_API_KEY = "live-key-not-a-secret";
  process.env.HITPAY_LIVE_SALT = "live-salt-not-a-secret";
  db.intents = new Map();
  db.claims = [];
  db.rpcCalls = [];
  db.intentUpdates = [];
  calls.length = 0;
  vi.stubGlobal("fetch", async (input: any, init: any) => {
    const url = String(input);
    const method = String(init?.method ?? "GET").toUpperCase();
    calls.push({ method, url, key: String(init?.headers?.["X-BUSINESS-API-KEY"] ?? "") });
    if (method === "POST") {
      return new Response(JSON.stringify({ id: "rb_new", checkout_url: "https://sandbox.hit-pay.com/checkout/rb_new" }), { status: 200 });
    }
    if (method === "GET") return new Response(JSON.stringify({ data: [] }), { status: 200 });
    return new Response("{}", { status: 200 });
  });
});

afterEach(() => {
  for (const k of ENV) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  vi.unstubAllGlobals();
});

const intent = (id: string, over: Record<string, any>) => ({
  id, user_id: USER, tier: "pro", cycle: "monthly", amount_cents: 2900, currency: "MYR",
  provider_ref: null, recurring_billing_id: null, checkout_url: null, status: "pending",
  payment_mode: null, provider_creation_state: "in_progress", ...over,
});

async function checkout() {
  const { startMembershipCheckout } = await import("@/lib/membership-billing.functions");
  return (startMembershipCheckout as any)({ data: { tier: "pro", cycle: "monthly" } });
}

describe("P1-1 · a ready intent from the other environment is never reused", () => {
  it("retires a live-stamped ready intent in LIVE, abandons it, re-claims, and POSTs in sandbox", async () => {
    const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    db.intents.set(A, intent(A, {
      payment_mode: "live", provider_creation_state: "ready", recurring_billing_id: "rb_live_old",
      provider_ref: "rb_live_old", checkout_url: "https://hit-pay.com/checkout/rb_live_old",
    }));
    db.intents.set(B, intent(B, {}));
    db.claims.push(
      { ok: true, state: "ready", intent_id: A, checkout_url: "https://hit-pay.com/checkout/rb_live_old" },
      { ok: true, state: "create_provider", intent_id: B, lease_token: "tok_b" },
    );

    await checkout();

    // The old live subscription was cancelled in ITS environment, with ITS key.
    const del = calls.find((c) => c.method === "DELETE");
    expect(del?.url).toBe("https://api.hit-pay.com/v1/recurring-billing/rb_live_old");
    expect(del?.key).toBe("live-key-not-a-secret");
    expect(db.rpcCalls.some((c) => c.name === "retire_membership_provider_subscription" && c.args._recurring_id === "rb_live_old")).toBe(true);
    // ...and the intent was abandoned, then a fresh claim was made.
    expect(db.intents.get(A)!.status).toBe("abandoned");
    expect(db.rpcCalls.filter((c) => c.name === "claim_membership_checkout_slot")).toHaveLength(2);
    // The fresh intent was stamped with the current mode and POSTed there only.
    expect(db.intents.get(B)!.payment_mode).toBe("sandbox");
    const posts = calls.filter((c) => c.method === "POST");
    expect(posts).toHaveLength(1);
    expect(posts[0]!.url).toBe("https://api.sandbox.hit-pay.com/v1/recurring-billing");
    expect(posts[0]!.key).toBe("sbx-key-not-a-secret");
    expect(calls.some((c) => c.method === "POST" && c.url.startsWith("https://api.hit-pay.com"))).toBe(false);
  });

  it("NEGATIVE CONTROL: a ready intent in the current environment is reused with zero provider calls", async () => {
    const A = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    db.intents.set(A, intent(A, {
      payment_mode: "sandbox", provider_creation_state: "ready", recurring_billing_id: "rb_sbx",
      provider_ref: "rb_sbx", checkout_url: "https://sandbox.hit-pay.com/checkout/rb_sbx",
    }));
    db.claims.push({ ok: true, state: "ready", intent_id: A, checkout_url: "https://sandbox.hit-pay.com/checkout/rb_sbx" });

    await checkout();

    expect(calls).toHaveLength(0);
    expect(db.intents.get(A)!.status).toBe("pending");
    expect(db.rpcCalls.filter((c) => c.name === "claim_membership_checkout_slot")).toHaveLength(1);
  });

  it("a re-leased (recover) live intent with a live provider subscription is refused, never re-POSTed", async () => {
    const A = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    db.intents.set(A, intent(A, { payment_mode: "live" }));
    db.claims.push({ ok: true, state: "recover", intent_id: A, lease_token: "tok_stale" });
    vi.stubGlobal("fetch", async (input: any, init: any) => {
      const url = String(input);
      const method = String(init?.method ?? "GET").toUpperCase();
      calls.push({ method, url, key: String(init?.headers?.["X-BUSINESS-API-KEY"] ?? "") });
      return new Response(JSON.stringify({ data: [{ id: "rb_live_open", reference: `mem_${A}`, status: "active" }] }), { status: 200 });
    });

    await expect(checkout()).rejects.toThrow(/reconciliation required/);
    // Recovery asked the intent's OWN environment.
    expect(calls[0]!.url).toContain("https://api.hit-pay.com/v1/recurring-billing?reference=");
    expect(calls.some((c) => c.method === "POST")).toBe(false);
    expect(db.intents.get(A)!.status).toBe("pending");
  });
});

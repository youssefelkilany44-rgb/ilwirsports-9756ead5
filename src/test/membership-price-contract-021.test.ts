// 021 T048 / FR-044, FR-032 — the membership price contract. The price comes from the tier row, never a
// literal. A NULL HitPay plan ID is valid and uses the ad-hoc recurring path (amount + cycle, plan_id null).
//
// Fixture decision (owner-visible in tasks.md T048): the last-evidence prices are the 2026-10-16 read-only
// `membership_tiers` snapshot recorded in HANDOFF.md ("PHASE D5 LIVE 5-ROLE RUN"): plus 1200, pro 2900, elite 5900 cents,
// and every hitpay_plan_*_id NULL. That is evidence of a past read, not of today's catalogue. The yearly price was not in
// that read, so it is not asserted. Live HitPay is UNVERIFIED.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const BILLING = readFileSync(join(ROOT, "src/lib/membership-billing.functions.ts"), "utf8");

describe("021 T048 membership price contract (source pins)", () => {
  it("reads the tier price and currency from the tier row", () => {
    expect(BILLING).toContain('"price_monthly_cents, price_yearly_cents, currency, active, hitpay_plan_monthly_id, hitpay_plan_yearly_id"');
    expect(BILLING).toContain("tierRow.currency");
  });

  it("never hardcodes RM19.90 or its cent value", () => {
    expect(BILLING).not.toMatch(/\b19\.90\b/);
    expect(BILLING).not.toMatch(/\b1990\b/);
  });

  it("a NULL plan ID takes the ad-hoc path: plan_id is null and amount and cycle are sent", () => {
    expect(BILLING).toContain("payload.plan_id = null;");
    expect(BILLING).toContain("payload.amount = Number((amountCents / 100).toFixed(2));");
    expect(BILLING).toContain('payload.cycle = data.cycle === "yearly" ? "yearly" : "monthly";');
  });

  it("only a set plan ID is sent as plan_id, so the plan path and the ad-hoc path never mix", () => {
    expect(BILLING).toContain("if (planId) {");
    expect(BILLING).toContain("payload.plan_id = String(planId);");
  });
});

// The REAL startMembershipCheckout handler runs in-process. Supabase, fetch and auth are doubles, the same pattern
// as s019-membership-mode-reclaim.test.ts. The provider POST body is what this block asserts.
const USER = "11111111-1111-4111-8111-111111111111";
const EMAIL = "price-contract@test.dev";
const INTENT = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

const db = vi.hoisted(() => ({
  tiers: new Map<string, Record<string, any>>(),
  intents: new Map<string, Record<string, any>>(),
  claims: [] as any[],
  rpcCalls: [] as { name: string; args: any }[],
}));

function chain(table: string) {
  const st: { filters: [string, string, unknown][]; patch: any } = { filters: [], patch: null };
  const matches = (row: Record<string, any>) =>
    st.filters.every(([op, col, v]) =>
      op === "eq" ? row[col] === v : op === "neq" ? row[col] !== v : op === "is" ? (row[col] ?? null) === v : true,
    );
  const run = () => {
    if (table === "membership_tiers") {
      const row = [...db.tiers.values()].find(matches);
      return { data: row ? { ...row } : null, error: null };
    }
    if (table !== "membership_billing_intents") return { data: null, error: null };
    const rows = [...db.intents.values()].filter(matches);
    if (st.patch) for (const r of rows) Object.assign(r, st.patch);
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
      if (name === "resolve_provider_creation") return { data: { ok: true, state: "ready" }, error: null };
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

const ENV = ["HITPAY_MODE", "HITPAY_API_KEY", "HITPAY_SALT", "HITPAY_SANDBOX_API_KEY", "HITPAY_SANDBOX_SALT", "HITPAY_LIVE_API_KEY", "HITPAY_LIVE_SALT"];
const saved: Record<string, string | undefined> = {};
const calls: { method: string; url: string }[] = [];
const posts: Record<string, unknown>[] = [];

beforeEach(() => {
  for (const k of ENV) { saved[k] = process.env[k]; delete process.env[k]; }
  process.env.HITPAY_MODE = "sandbox";
  process.env.HITPAY_SANDBOX_API_KEY = "sbx-key-not-a-secret";
  process.env.HITPAY_SANDBOX_SALT = "sbx-salt-not-a-secret";
  db.tiers = new Map();
  db.intents = new Map();
  db.claims = [];
  db.rpcCalls = [];
  calls.length = 0;
  posts.length = 0;
  vi.stubGlobal("fetch", async (input: any, init: any) => {
    const method = String(init?.method ?? "GET").toUpperCase();
    calls.push({ method, url: String(input) });
    if (method === "POST") {
      posts.push(JSON.parse(String(init?.body ?? "{}")));
      return new Response(JSON.stringify({ id: "rb_price", checkout_url: "https://sandbox.hit-pay.com/checkout/rb_price" }), { status: 200 });
    }
    return new Response("{}", { status: 200 });
  });
});

afterEach(() => {
  for (const k of ENV) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  vi.unstubAllGlobals();
});

function seedTier(tier: string, priceMonthlyCents: number, planMonthlyId: string | null = null) {
  db.tiers.set(tier, {
    tier,
    price_monthly_cents: priceMonthlyCents,
    price_yearly_cents: null,
    currency: "MYR",
    active: true,
    hitpay_plan_monthly_id: planMonthlyId,
    hitpay_plan_yearly_id: null,
  });
}

function seedFreshClaim(tier: string) {
  db.intents.set(INTENT, {
    id: INTENT, user_id: USER, tier, cycle: "monthly", amount_cents: null, currency: "MYR",
    provider_ref: null, recurring_billing_id: null, checkout_url: null, status: "pending",
    payment_mode: null, provider_creation_state: "in_progress",
  });
  db.claims.push({ ok: true, state: "create_provider", intent_id: INTENT, lease_token: "tok_price" });
}

async function checkout(tier: "plus" | "pro" | "elite") {
  const { startMembershipCheckout } = await import("@/lib/membership-billing.functions");
  return (startMembershipCheckout as any)({ data: { tier, cycle: "monthly" } });
}

describe("021 T048 · last-evidence prices reach the provider as the ad-hoc amount", () => {
  it.each([
    ["plus", 1200, 12],
    ["pro", 2900, 29],
    ["elite", 5900, 59],
  ] as const)("%s at %i cents with no plan ID is POSTed as the ad-hoc path, amount %d", async (tier, cents, major) => {
    seedTier(tier, cents, null);
    seedFreshClaim(tier);

    await checkout(tier);

    expect(posts).toHaveLength(1);
    const body = posts[0]!;
    expect(body.plan_id).toBeNull();
    expect(body.amount).toBe(major);
    expect(body.cycle).toBe("monthly");
    expect(body.currency).toBe("MYR");
    expect(calls.filter((c) => c.method === "POST").map((c) => c.url)).toEqual([
      "https://api.sandbox.hit-pay.com/v1/recurring-billing",
    ]);
  });

  it("the amount follows the tier row, not a constant: a changed row is what the provider receives", async () => {
    seedTier("plus", 1750, null);
    seedFreshClaim("plus");

    await checkout("plus");

    expect(posts[0]!.amount).toBe(17.5);
  });

  it("NEGATIVE CONTROL: a set plan ID is sent as plan_id and never as an ad-hoc amount", async () => {
    seedTier("pro", 2900, "plan_test_pro_monthly");
    seedFreshClaim("pro");

    await checkout("pro");

    expect(posts).toHaveLength(1);
    expect(posts[0]!.plan_id).toBe("plan_test_pro_monthly");
    expect("amount" in posts[0]!).toBe(false);
  });
});

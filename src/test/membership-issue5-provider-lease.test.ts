import { describe, expect, it, vi, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import { execFileSync, execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createMiddleware } from "@tanstack/react-start";

/**
 * Wave 3.1 P0-3 — provider-creation lease: real server-boundary fetch counts.
 *
 * Calls the REAL `startMembershipCheckout` handler in-process (proven by the
 * spike: middleware + validator + handler all execute, POSTs fire) against a
 * REAL ephemeral Postgres running the REAL v2 migration file, with fetch
 * stubbed as a programmable fake HitPay that COUNTS provider POSTs.
 *
 * What is real: the handler, claim/resolve RPCs, advisory lock, CAS updates,
 * ledger writes, migration SQL. What is fake: HitPay HTTP (counted), auth
 * (injected identity), Supabase client (postgrest-shaped chain over psql).
 *
 * Success return VALUES do not propagate through TanStack direct-call in this
 * env (only throws do), so every money assertion below reads provider POST
 * counts + database state instead of response bodies. That is strictly
 * stronger: it proves server-state convergence, not just identical replies.
 *
 * Without docker the suite describes SKIP loudly — never fake-pass.
 */

const CONTAINER = `ilwir-mem-lease-${process.pid}`;
const PG_USER = "postgres";
const PG_DB = "postgres";
const PG_PASSWORD = "mem_lease_test_pw_1";
const TEST_USER = "11111111-1111-1111-1111-111111111111";
const TEST_EMAIL = "lease@test.dev";

const DOCKER_OK: boolean = (() => {
  try {
    execFileSync("docker", ["info"], { stdio: "pipe", timeout: 5000 });
    return true;
  } catch {
    return false;
  }
})();

if (!DOCKER_OK) {
  console.warn(
    "[mem-lease] SKIP: docker CLI/daemon unavailable — lease money tests skip, nothing asserts POST counts.",
  );
}

const esc = (s: unknown): string => String(s ?? "").replaceAll("'", "''");
const lit = (v: unknown): string => {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number") return String(v);
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  if (typeof v === "object") return `'${esc(JSON.stringify(v))}'`;
  return `'${esc(v)}'`;
};

function psqlExec(sql: string): string {
  return execFileSync(
    "docker",
    ["exec", CONTAINER, "psql", "-U", PG_USER, "-d", PG_DB, "-v", "ON_ERROR_STOP=1", "-c", sql],
    { stdio: "pipe" },
  ).toString("utf8");
}

function psqlQuery(sql: string): string {
  return execFileSync(
    "docker",
    ["exec", CONTAINER, "psql", "-U", PG_USER, "-d", PG_DB, "-tAc", sql],
    { stdio: "pipe" },
  )
    .toString("utf8")
    .trim();
}

const q1 = (sql: string): string => psqlQuery(sql).split("\n").filter(Boolean)[0] ?? "";
const count = (table: string, where = ""): number =>
  Number(q1(`SELECT count(*) FROM public.${table}${where ? ` WHERE ${where}` : ""};`));

/**
 * True-parallel claim racing. Spawns N genuinely concurrent `docker exec psql`
 * child processes, each on its OWN connection, all calling the lease RPC
 * against the same user. This models production (separate requests / separate
 * server processes) and is where the advisory lock + CAS actually contend.
 * Same-JS-loop Promise.all does not model that, and under this harness it also
 * trips a vitest dynamic-import mock quirk — so race the DB, not the event loop.
 */
function claimAsync(tier: string, amount: number): Promise<any> {
  const sql =
    `SELECT public.claim_membership_checkout_slot(` +
    `'${TEST_USER}'::uuid, '${tier}'::public.membership_tier, 'monthly', ` +
    `${amount}, 'MYR', NULL);`;
  return new Promise((resolve) => {
    const child = execFile(
      "docker",
      ["exec", CONTAINER, "psql", "-U", PG_USER, "-d", PG_DB, "-tAc", sql],
      { maxBuffer: 1024 * 1024 },
      (err, stdout) => {
        if (err) {
          resolve({ state: "error", error: String(err.message).slice(0, 200) });
          return;
        }
        const first = String(stdout).split("\n").filter(Boolean)[0] ?? "";
        try {
          resolve(first ? JSON.parse(first) : { state: "empty" });
        } catch {
          resolve({ state: "unparsed", raw: first.slice(0, 200) });
        }
      },
    );
    child.on("error", () => resolve({ state: "spawn_error" }));
  });
}

async function parallelClaims(n: number, tier: string, _cycle: string, amount: number): Promise<any[]> {
  const jobs: Promise<any>[] = [];
  for (let i = 0; i < n; i += 1) jobs.push(claimAsync(tier, amount));
  return Promise.all(jobs);
}

async function parallelClaimsMulti(
  specs: Array<{ tier: string; amount: number }>,
): Promise<any[]> {
  return Promise.all(specs.map((s) => claimAsync(s.tier, s.amount)));
}

/** Minimal postgrest-style chain backed by the ephemeral server. */
function chain(table: string) {
  const st: {
    _table: string;
    _filters: [string, unknown][];
    _patch: Record<string, unknown> | null;
    _limit: number | null;
  } = { _table: table, _filters: [], _patch: null, _limit: null };
  const b: any = {
    select: () => b,
    eq: (c: string, v: unknown) => {
      st._filters.push([c, v]);
      return b;
    },
    is: (c: string, v: unknown) => {
      st._filters.push([c, v]);
      return b;
    },
    order: () => b,
    limit: (n: number) => {
      st._limit = n;
      return b;
    },
    update: (patch: Record<string, unknown>) => {
      st._patch = patch;
      return b;
    },
    insert: async (row: any) => {
      const rows = Array.isArray(row) ? row : [row];
      try {
        for (const r of rows) {
          const cols = Object.keys(r);
          psqlExec(
            `INSERT INTO public.${st._table} (${cols.join(", ")}) VALUES (${cols.map((c) => lit((r as any)[c])).join(", ")});`,
          );
        }
        return { data: rows, error: null };
      } catch (err: any) {
        const text = [err?.stderr, err?.stdout, err?.message].filter(Boolean).map(String).join("\n");
        if (text.includes("23505")) return { error: { code: "23505", message: text.slice(0, 500) } };
        return { error: { code: "UNKNOWN", message: text.slice(0, 500) } };
      }
    },
    maybeSingle: async () => {
      if (st._patch) {
        const set = Object.entries(st._patch)
          .map(([c, v]) => `${c} = ${lit(v)}`)
          .join(", ");
        const where = st._filters.map(([c, v]) => (v === null ? `${c} IS NULL` : `${c} = ${lit(v)}`)).join(" AND ");
        const row = psqlQuery(
          `UPDATE public.${st._table} SET ${set}${where ? ` WHERE ${where}` : ""} RETURNING row_to_json(${st._table});`,
        );
        const first = row.split("\n").filter(Boolean)[0] ?? "";
        return { data: first ? JSON.parse(first) : null, error: null };
      }
      const where = st._filters.map(([c, v]) => (v === null ? `${c} IS NULL` : `${c} = ${lit(v)}`)).join(" AND ");
      const row = psqlQuery(
        `SELECT row_to_json(t) FROM public.${st._table} AS t${where ? ` WHERE ${where}` : ""}${st._limit ? ` LIMIT ${st._limit}` : ""};`,
      );
      const first = row.split("\n").filter(Boolean)[0] ?? "";
      return { data: first ? JSON.parse(first) : null, error: null };
    },
    then: (resolve: (val: any) => void) => {
      (async () => {
        if (st._patch) {
          const set = Object.entries(st._patch)
            .map(([c, v]) => `${c} = ${lit(v)}`)
            .join(", ");
          const where = st._filters.map(([c, v]) => (v === null ? `${c} IS NULL` : `${c} = ${lit(v)}`)).join(" AND ");
          psqlExec(`UPDATE public.${st._table} SET ${set}${where ? ` WHERE ${where}` : ""};`);
        }
        resolve({ data: null, error: null });
      })();
    },
  };
  return b;
}

function rpcCall(name: string, args: Record<string, unknown>): Promise<{ data: any; error: any }> {
  return (async () => {
    try {
      if (name === "claim_membership_checkout_slot") {
        const sql =
          `SELECT public.claim_membership_checkout_slot(` +
          `${lit(args._user_id)}::uuid, ` +
          `${lit(args._tier)}::public.membership_tier, ` +
          `${lit(args._cycle)}, ${Number(args._amount_cents)}, ${lit(args._currency)}, ${lit(args._switch_retired_id)});`;
        const out = psqlQuery(sql);
        const first = out.split("\n").filter(Boolean)[0] ?? "";
        return { data: first ? JSON.parse(first) : null, error: null };
      }
      if (name === "resolve_provider_creation") {
        const sql =
          `SELECT public.resolve_provider_creation(` +
          `${lit(args._intent_id)}::uuid, ${lit(args._lease_token)}, ${lit(args._outcome)}, ` +
          `${lit(args._recurring_id)}, ${lit(args._checkout_url)});`;
        const out = psqlQuery(sql);
        const first = out.split("\n").filter(Boolean)[0] ?? "";
        return { data: first ? JSON.parse(first) : null, error: null };
      }
      if (name === "retire_membership_provider_subscription") {
        // Harness-level fault injection for the ledger-failure path: simulate
        // the retire RPC failing AFTER the provider cancel succeeded.
        if (hp.retireBehavior === "fail-once" && !hp.retireThrown) {
          hp.retireThrown = true;
          return { data: { ok: false, reason: "simulated retire failure" }, error: null };
        }
        const sql =
          `SELECT public.retire_membership_provider_subscription(` +
          `${lit(args._user_id)}::uuid, ${lit(args._recurring_id)}, ${lit(args._note)});`;
        const out = psqlQuery(sql);
        const first = out.split("\n").filter(Boolean)[0] ?? "";
        return { data: first ? JSON.parse(first) : null, error: null };
      }
      return { data: null, error: { message: `unknown rpc ${name}` } };
    } catch (err: any) {
      const text = [err?.stderr, err?.stdout, err?.message].filter(Boolean).map(String).join("\n");
      return { data: null, error: { message: text.slice(0, 800) } };
    }
  })();
}

vi.mock("@/integrations/supabase/auth-middleware", () => ({
  // Direct-call in vitest runs the CLIENT middleware chain, so identity is
  // injected on both branches (same user both ways — no divergence).
  // Direct-call in vitest runs the CLIENT chain first, and only `sendContext`
  // crosses into the server pipeline (context stays client-local). Identity
  // goes in both so the handler sees it either way. Same user both ways.
  requireSupabaseAuth: createMiddleware({ type: "function" })
    .client(async ({ next }: any) =>
      next({
        context: { userId: TEST_USER, claims: { email: TEST_EMAIL, sub: TEST_USER } },
        sendContext: { userId: TEST_USER, claims: { email: TEST_EMAIL, sub: TEST_USER } },
      }),
    )
    .server(async ({ next }: any) =>
      next({ context: { userId: TEST_USER, claims: { email: TEST_EMAIL, sub: TEST_USER } } }),
    ),
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => chain(table),
    rpc: (name: string, args: Record<string, unknown>) => rpcCall(name, args),
    auth: {
      admin: {
        getUserById: async () => ({ data: { user: { email: TEST_EMAIL } }, error: null }),
      },
    },
  },
}));

/** Programmable fake HitPay: counts POSTs, keeps provider-side subscriptions. */
const hp = vi.hoisted(() => ({
  posts: [] as { url: string; body: any }[],
  deletes: [] as string[],
  subs: new Map<string, any>(),
  seq: 0,
  postBehavior: "ok" as "ok" | "throw-once" | "create-then-throw-once" | "500",
  thrown: false,
  deleteBehavior: "ok" as "ok" | "500",
  retireBehavior: "ok" as "ok" | "fail-once",
  retireThrown: false,
}));

function fakeSub(id: string, body: any) {
  return {
    id,
    reference: String(body?.reference ?? ""),
    status: "active",
    currency: String(body?.currency ?? "MYR"),
    amount: Number(body?.amount ?? 0),
    customer_email: String(body?.customer_email ?? ""),
    checkout_url: `https://sandbox.hit-pay.com/checkout/${id}`,
  };
}

function installFakeHitPay() {
  hp.posts = [];
  hp.deletes = [];
  hp.subs = new Map();
  hp.seq = 0;
  hp.postBehavior = "ok";
  hp.thrown = false;
  hp.deleteBehavior = "ok";
  hp.retireBehavior = "ok";
  hp.retireThrown = false;
  vi.stubGlobal(
    "fetch",
    async (url: any, init: any) => {
      const u = String(url);
      const method = String(init?.method ?? "GET").toUpperCase();
      if (u.includes("/v1/recurring-billing") && method === "POST") {
        const body = JSON.parse(String(init?.body ?? "{}"));
        hp.posts.push({ url: u, body });
        if (hp.postBehavior === "throw-once" && !hp.thrown) {
          hp.thrown = true;
          throw new Error("socket hang up (simulated response loss)");
        }
        if (hp.postBehavior === "create-then-throw-once" && !hp.thrown) {
          hp.thrown = true;
          hp.seq += 1;
          const id = `rb_test_${hp.seq}`;
          hp.subs.set(id, fakeSub(id, body));
          throw new Error("socket hang up (simulated: provider created, response lost)");
        }
        if (hp.postBehavior === "500") {
          return new Response(JSON.stringify({ message: "provider exploded" }), { status: 500 });
        }
        hp.seq += 1;
        const id = `rb_test_${hp.seq}`;
        const sub = fakeSub(id, body);
        hp.subs.set(id, sub);
        return new Response(JSON.stringify({ id, checkout_url: sub.checkout_url }), { status: 200 });
      }
      if (u.includes("/v1/recurring-billing?") && method === "GET") {
        const ref = new URL(u).searchParams.get("reference") ?? "";
        const matches = [...hp.subs.values()].filter((s) => s.reference === ref);
        return new Response(JSON.stringify({ data: matches }), { status: 200 });
      }
      const single = u.match(/\/v1\/recurring-billing\/([^/?]+)/);
      if (single && method === "GET") {
        const sub = hp.subs.get(single[1]);
        if (!sub) return new Response("not found", { status: 404 });
        return new Response(JSON.stringify(sub), { status: 200 });
      }
      if (single && method === "DELETE") {
        hp.deletes.push(single[1]);
        if (hp.deleteBehavior === "500") {
          // Provider refused the cancel: attempt recorded, subscription stays
          // live provider-side (no silent success).
          return new Response(JSON.stringify({ message: "provider cancel exploded" }), { status: 500 });
        }
        const sub = hp.subs.get(single[1]);
        if (sub) sub.status = "cancelled";
        return new Response(JSON.stringify({}), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    },
  );
}

const PARENT_DDL = `
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TYPE public.membership_tier AS ENUM ('free','plus','pro','elite');
CREATE TYPE public.membership_status AS ENUM ('active','past_due','cancelled');
CREATE TYPE public.membership_provider AS ENUM ('hitpay','manual');
-- NOTE (test-only deviations): auth.users FKs omitted (no auth schema in the
-- ephemeral server); RLS/policies omitted (the migration's own REVOKE/GRANT
-- and ledger RLS still execute for real). Lease logic never reads those.
CREATE TABLE public.membership_tiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tier public.membership_tier NOT NULL UNIQUE,
  price_monthly_cents integer NOT NULL DEFAULT 0,
  price_yearly_cents integer NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'MYR',
  active boolean NOT NULL DEFAULT true,
  hitpay_plan_monthly_id text,
  hitpay_plan_yearly_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  tier public.membership_tier NOT NULL,
  status public.membership_status NOT NULL DEFAULT 'active',
  period_start timestamptz NOT NULL DEFAULT now(),
  period_end timestamptz,
  provider public.membership_provider NOT NULL DEFAULT 'manual',
  provider_ref text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, tier)
);
CREATE TABLE public.membership_billing_intents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  tier public.membership_tier NOT NULL,
  cycle text NOT NULL CHECK (cycle IN ('monthly','yearly')),
  provider public.membership_provider NOT NULL DEFAULT 'hitpay',
  provider_ref text,
  amount_cents integer NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'MYR',
  status text NOT NULL DEFAULT 'pending'
    CHECK (status = ANY (ARRAY['pending','completed','failed','cancelled','abandoned'])),
  checkout_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.membership_billing_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider public.membership_provider NOT NULL DEFAULT 'hitpay',
  event_id text NOT NULL,
  event_type text,
  provider_ref text,
  user_id uuid,
  payload jsonb,
  processed_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX membership_billing_events_event_uq
  ON public.membership_billing_events (provider, event_id);
INSERT INTO public.membership_tiers (tier, price_monthly_cents, price_yearly_cents, currency, active)
VALUES ('plus', 1200, 12000, 'MYR', true),
       ('pro', 2900, 29000, 'MYR', true),
       ('elite', 5900, 59000, 'MYR', true);
`;

const describePg = DOCKER_OK ? describe : describe.skip;

describePg("Wave 3.1 P0-3: provider-creation lease (real handler + real PG + counted POSTs)", () => {
  const savedEnv = { ...process.env };

  beforeAll(
    () => {
      try {
        execFileSync("docker", ["rm", "-f", CONTAINER], { stdio: "pipe" });
      } catch {
        /* no stale container — fine */
      }
      execFileSync(
        "docker",
        ["run", "-d", "--name", CONTAINER, "-e", `POSTGRES_PASSWORD=${PG_PASSWORD}`, "postgres:16-alpine"],
        { stdio: "pipe" },
      );
      const deadline = Date.now() + 60_000;
      for (;;) {
        try {
          execFileSync("docker", ["exec", CONTAINER, "pg_isready", "-U", PG_USER], { stdio: "pipe" });
          const out = execFileSync(
            "docker",
            ["exec", CONTAINER, "psql", "-U", PG_USER, "-d", PG_DB, "-tAc", "SELECT 1;"],
            { stdio: "pipe" },
          )
            .toString()
            .trim();
          if (out === "1") break;
        } catch {
          if (Date.now() > deadline) throw new Error("ephemeral postgres never became ready");
        }
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
      }
      psqlExec(PARENT_DDL);
      // Apply the REAL v2 migration file — this also proves it executes.
      const migration = readFileSync(
        join(process.cwd(), "supabase", "migrations", "20260919120000_membership_canonical_recurring_binding.sql"),
        "utf8",
      );
      execFileSync(
        "docker",
        ["exec", "-i", CONTAINER, "psql", "-U", PG_USER, "-d", PG_DB, "-v", "ON_ERROR_STOP=1", "-f", "-"],
        { input: migration, stdio: "pipe" },
      );
      const retireMigration = readFileSync(
        join(
          process.cwd(),
          "supabase",
          "migrations",
          "20260920121500_membership_provider_subscriptions_service_role_grants.sql",
        ),
        "utf8",
      );
      execFileSync(
        "docker",
        ["exec", "-i", CONTAINER, "psql", "-U", PG_USER, "-d", PG_DB, "-v", "ON_ERROR_STOP=1", "-f", "-"],
        { input: retireMigration, stdio: "pipe" },
      );
    },
    180_000,
  );

  afterAll(
    () => {
      try {
        execFileSync("docker", ["rm", "-f", CONTAINER], { stdio: "pipe" });
      } catch {
        /* teardown best-effort */
      }
    },
    60_000,
  );

  beforeEach(() => {
    process.env.HITPAY_MODE = "sandbox";
    process.env.HITPAY_API_KEY = "lease_test_key";
    process.env.HITPAY_SALT = "lease_test_salt_12345678";
    installFakeHitPay();
    psqlExec(
      `DELETE FROM public.membership_provider_subscriptions; DELETE FROM public.membership_billing_events; DELETE FROM public.membership_billing_intents; DELETE FROM public.memberships;`,
    );
  });

  afterEach(() => {
    process.env.HITPAY_MODE = savedEnv.HITPAY_MODE;
    process.env.HITPAY_API_KEY = savedEnv.HITPAY_API_KEY;
    process.env.HITPAY_SALT = savedEnv.HITPAY_SALT;
    vi.unstubAllGlobals();
  });

  let cachedFn: any = null;
  async function checkout(tier: "plus" | "pro" | "elite", cycle: "monthly" | "yearly") {
    // Import ONCE: the fetcher invocations stay fully concurrent, but module
    // resolution happens exactly once (outside the burst).
    cachedFn ??= (await import("@/lib/membership-billing.functions")).startMembershipCheckout;
    return (cachedFn as any)({ data: { tier, cycle } });
  }

  // Warm the module (and its mocked deps) BEFORE any concurrent burst: five
  // simultaneous first-imports of the same module must not change which
  // client.server the handler's dynamic import resolves to.
  async function warmModule() {
    await import("@/lib/membership-billing.functions");
    const m: any = await import("@/integrations/supabase/client.server");
    console.log("WARM keys:", Object.keys(m), "from-type:", typeof m.supabaseAdmin?.from);
    if (typeof m.supabaseAdmin?.from !== "function") {
      throw new Error("client.server mock not applied (supabaseAdmin.from missing)");
    }
  }

  it(
    "TRUE PARALLEL DB: 5 simultaneous claims for same (user,tier,cycle) => exactly 1 lease, 4 funneled",
    async () => {
      // Production concurrency = separate requests on separate connections
      // (often separate server processes) hitting the SAME Postgres. Same-JS
      // Promise.all does not model that — and under this harness it also trips
      // a vitest dynamic-import mock quirk. So prove the money race where it
      // actually lives: N genuinely parallel psql connections all racing the
      // advisory lock. Exactly one must win the lease; everyone else funnels
      // to in_progress (never a second POST lane).
      const results = await parallelClaims(5, "pro", "monthly", 2900);
      const states = results.map((r) => r.state);
      const leaders = results.filter((r) => r.state === "create_provider");
      const followers = results.filter((r) => r.state === "in_progress");
      expect(leaders.length).toBe(1);
      expect(followers.length).toBe(4);
      expect(typeof leaders[0].lease_token).toBe("string");
      // Exactly one intent row exists and it is the leader's.
      expect(count("membership_billing_intents")).toBe(1);
      expect(q1(`SELECT provider_creation_state FROM public.membership_billing_intents;`)).toBe(
        "in_progress",
      );
      // A handler call now must NOT blind-POST: it sees the live lease and
      // funnels (bounded poll, then in_progress with no URL). Return values do
      // not propagate through TanStack direct-call in this env, so the money
      // assertion is provider POST count + DB state.
      await warmModule();
      await checkout("pro", "monthly");
      expect(hp.posts.length).toBe(0);
      expect(count("membership_billing_intents")).toBe(1);
      expect(q1(`SELECT provider_creation_state FROM public.membership_billing_intents;`)).toBe(
        "in_progress",
      );
    },
    180_000,
  );

  it(
    "TRUE PARALLEL DB: 3x PLUS + 3x PRO simultaneously => exactly 1 lease total (cross-tier guard), then converges",
    async () => {
      // Cross-tier is the Issue #5 duplicate door: concurrent PLUS + PRO both
      // see an empty ledger and POST twice. The cross-tier lane guard must
      // funnel all non-leader lanes regardless of tier. Six parallel
      // connections, two tiers: exactly ONE lease total.
      const results = await parallelClaimsMulti([
        { tier: "plus", amount: 1200 },
        { tier: "plus", amount: 1200 },
        { tier: "plus", amount: 1200 },
        { tier: "pro", amount: 2900 },
        { tier: "pro", amount: 2900 },
        { tier: "pro", amount: 2900 },
      ]);
      const leaders = results.filter((r) => r.state === "create_provider");
      const followers = results.filter((r) => r.state === "in_progress");
      expect(leaders.length).toBe(1);
      expect(followers.length).toBe(5);
      expect(count("membership_billing_intents")).toBe(1);
      const leaderTier = q1(
        `SELECT tier::text FROM public.membership_billing_intents WHERE provider_creation_state = 'in_progress';`,
      );
      // Resolve the leader as created so the other tier's lane releases.
      const leaderId = q1(`SELECT id::text FROM public.membership_billing_intents;`);
      const otherTier = leaderTier === "plus" ? "pro" : "plus";
      psqlExec(
        `UPDATE public.membership_billing_intents SET provider_creation_state = 'ready', status = 'completed', checkout_url = 'https://sandbox.hit-pay.com/checkout/resolved', recurring_billing_id = 'rb_leader' WHERE id = '${leaderId}';`,
      );
      // The other tier may now proceed — one POST for it, and the leader's
      // ready URL is reused without a second POST for the leader tier.
      // (Return values do not propagate through direct-call; assert POSTs +
      // DB state — the money truth.)
      await warmModule();
      await checkout(otherTier as "plus" | "pro", "monthly");
      expect(hp.posts.length).toBe(1);
      expect(count("membership_billing_intents")).toBe(2);
      // Leader tier reuses the ready URL: still only the 1 POST above.
      await checkout(leaderTier as "plus" | "pro", "monthly");
      expect(hp.posts.length).toBe(1);
      expect(count("membership_billing_intents")).toBe(2);
    },
    180_000,
  );

  it(
    "stale lease + zero provider matches => exactly 1 re-POST on the SAME intent (no sprawl)",
    async () => {
      psqlExec(
        `INSERT INTO public.membership_billing_intents
           (id, user_id, tier, cycle, provider, amount_cents, currency, status,
            provider_creation_state, provider_creation_token, provider_creation_started_at)
         VALUES ('33333333-3333-3333-3333-333333333333', '${TEST_USER}', 'pro', 'monthly',
           'hitpay', 2900, 'MYR', 'pending', 'in_progress', 'tok_stale_1',
           now() - interval '30 minutes');`,
      );
      await checkout("pro", "monthly");
      expect(hp.posts.length).toBe(1);
      expect(count("membership_billing_intents")).toBe(1);
      expect(q1(`SELECT provider_creation_state FROM public.membership_billing_intents;`)).toBe("ready");
      expect(
        q1(
          `SELECT intent_id::text FROM public.membership_provider_subscriptions WHERE status = 'active';`,
        ),
      ).toBe("33333333-3333-3333-3333-333333333333");
    },
    120_000,
  );

  it(
    "POST creates provider-side but the response is lost => adopted by reference, 0 additional POSTs",
    async () => {
      hp.postBehavior = "create-then-throw-once";
      await checkout("pro", "monthly");
      expect(hp.posts.length).toBe(1);
      expect(count("membership_billing_intents")).toBe(1);
      expect(count("membership_provider_subscriptions", "status = 'active'")).toBe(1);
      expect(
        q1(`SELECT notes FROM public.membership_provider_subscriptions WHERE status = 'active';`),
      ).toMatch(/adopted/);
      expect(q1(`SELECT provider_creation_state FROM public.membership_billing_intents;`)).toBe("ready");
    },
    120_000,
  );

  it(
    "sequential switch: live PLUS + canonical => PRO checkout cancels PLUS first (1 DELETE + 1 POST)",
    async () => {
      psqlExec(
        `INSERT INTO public.memberships (user_id, tier, status, period_end, provider, recurring_billing_id)
         VALUES ('${TEST_USER}', 'plus', 'active', now() + interval '30 days', 'hitpay', 'rb_plus_live');`,
      );
      psqlExec(
        `INSERT INTO public.membership_provider_subscriptions (user_id, tier, recurring_billing_id, status, notes)
         VALUES ('${TEST_USER}', 'plus', 'rb_plus_live', 'active', 'seeded live sibling');`,
      );
      hp.subs.set("rb_plus_live", {
        id: "rb_plus_live",
        reference: "mem_seed_plus",
        status: "active",
        currency: "MYR",
        amount: 12.0,
        customer_email: TEST_EMAIL,
        checkout_url: "https://sandbox.hit-pay.com/checkout/rb_plus_live",
      });
      await checkout("pro", "monthly");
      expect(hp.deletes).toEqual(["rb_plus_live"]);
      expect(hp.posts.length).toBe(1);
      expect(q1(`SELECT cancel_at_period_end FROM public.memberships WHERE tier = 'plus';`)).toBe("t");
      expect(
        q1(
          `SELECT status FROM public.membership_provider_subscriptions WHERE recurring_billing_id = 'rb_plus_live';`,
        ),
      ).toBe("cancelled");
      expect(count("membership_provider_subscriptions", "status = 'active'")).toBe(1);
      expect(
        q1(
          `SELECT tier::text FROM public.membership_provider_subscriptions WHERE status = 'active';`,
        ),
      ).toBe("pro");
    },
    120_000,
  );

  it(
    "switch with provider DELETE failure => checkout throws, 0 POSTs, sibling untouched (no half-retired intent)",
    async () => {
      psqlExec(
        `INSERT INTO public.memberships (user_id, tier, status, period_end, provider, recurring_billing_id)
         VALUES ('${TEST_USER}', 'plus', 'active', now() + interval '30 days', 'hitpay', 'rb_plus_live');`,
      );
      psqlExec(
        `INSERT INTO public.membership_provider_subscriptions (user_id, tier, recurring_billing_id, status, notes)
         VALUES ('${TEST_USER}', 'plus', 'rb_plus_live', 'active', 'seeded live sibling');`,
      );
      hp.subs.set("rb_plus_live", {
        id: "rb_plus_live",
        reference: "mem_seed_plus",
        status: "active",
        currency: "MYR",
        amount: 12.0,
        customer_email: TEST_EMAIL,
        checkout_url: "https://sandbox.hit-pay.com/checkout/rb_plus_live",
      });
      hp.deleteBehavior = "500";
      await expect(checkout("pro", "monthly")).rejects.toThrow(/retire your existing plus subscription/);
      // The DELETE was attempted (counted) but refused: nothing new was POSTed,
      // the sibling membership was NOT flipped, and its ledger row is still active.
      expect(hp.deletes).toEqual(["rb_plus_live"]);
      expect(hp.posts.length).toBe(0);
      expect(q1(`SELECT cancel_at_period_end FROM public.memberships WHERE tier = 'plus';`)).not.toBe("t");
      expect(
        q1(
          `SELECT status FROM public.membership_provider_subscriptions WHERE recurring_billing_id = 'rb_plus_live';`,
        ),
      ).toBe("active");
      expect(count("membership_provider_subscriptions", "status = 'active'")).toBe(1);
    },
    120_000,
  );

  it(
    "switch with ledger-retirement failure after provider cancel => reconciliation error, 0 POSTs, no new subscription",
    async () => {
      psqlExec(
        `INSERT INTO public.memberships (user_id, tier, status, period_end, provider, recurring_billing_id)
         VALUES ('${TEST_USER}', 'plus', 'active', now() + interval '30 days', 'hitpay', 'rb_plus_live');`,
      );
      psqlExec(
        `INSERT INTO public.membership_provider_subscriptions (user_id, tier, recurring_billing_id, status, notes)
         VALUES ('${TEST_USER}', 'plus', 'rb_plus_live', 'active', 'seeded live sibling');`,
      );
      hp.subs.set("rb_plus_live", {
        id: "rb_plus_live",
        reference: "mem_seed_plus",
        status: "active",
        currency: "MYR",
        amount: 12.0,
        customer_email: TEST_EMAIL,
        checkout_url: "https://sandbox.hit-pay.com/checkout/rb_plus_live",
      });
      hp.retireBehavior = "fail-once";
      await expect(checkout("pro", "monthly")).rejects.toThrow(/reconciliation required/);
      // Provider cancel DID happen (attempt counted, provider-side cancelled),
      // but the local ledger retire failed: no new subscription was created.
      expect(hp.deletes).toEqual(["rb_plus_live"]);
      expect(hp.posts.length).toBe(0);
      expect(
        q1(
          `SELECT status FROM public.membership_provider_subscriptions WHERE recurring_billing_id = 'rb_plus_live';`,
        ),
      ).toBe("active");
      expect(count("membership_provider_subscriptions", "status = 'active'")).toBe(1);
      expect(
        q1(`SELECT tier::text FROM public.membership_provider_subscriptions WHERE status = 'active';`),
      ).toBe("plus");
    },
    120_000,
  );

  it(
    "ready reuse: second sequential call POSTs nothing and keeps the single intent",
    async () => {
      await checkout("pro", "monthly");
      expect(hp.posts.length).toBe(1);
      const url1 = q1(`SELECT checkout_url FROM public.membership_billing_intents;`);
      expect(url1).toMatch(/^https:\/\/sandbox\.hit-pay\.com\/checkout\//);
      await checkout("pro", "monthly");
      expect(hp.posts.length).toBe(1);
      expect(count("membership_billing_intents")).toBe(1);
      expect(q1(`SELECT checkout_url FROM public.membership_billing_intents;`)).toBe(url1);
    },
    120_000,
  );

  it(
    ">1 live provider match => reconciliation refusal, 0 POSTs, 0 ledger rows",
    async () => {
      psqlExec(
        `INSERT INTO public.membership_billing_intents
           (id, user_id, tier, cycle, provider, amount_cents, currency, status,
            provider_creation_state, provider_creation_token, provider_creation_started_at)
         VALUES ('44444444-4444-4444-4444-444444444444', '${TEST_USER}', 'pro', 'monthly',
           'hitpay', 2900, 'MYR', 'pending', 'in_progress', 'tok_stale_2',
           now() - interval '30 minutes');`,
      );
      hp.subs.set("rb_dup_a", {
        id: "rb_dup_a", reference: "mem_44444444-4444-4444-4444-444444444444",
        status: "active", currency: "MYR", amount: 29.0,
        customer_email: TEST_EMAIL, checkout_url: "https://sandbox.hit-pay.com/checkout/rb_dup_a",
      });
      hp.subs.set("rb_dup_b", {
        id: "rb_dup_b", reference: "mem_44444444-4444-4444-4444-444444444444",
        status: "active", currency: "MYR", amount: 29.0,
        customer_email: TEST_EMAIL, checkout_url: "https://sandbox.hit-pay.com/checkout/rb_dup_b",
      });
      await expect(checkout("pro", "monthly")).rejects.toThrow(/reconciliation required/);
      expect(hp.posts.length).toBe(0);
      expect(count("membership_provider_subscriptions")).toBe(0);
    },
    120_000,
  );

  it(
    "negative control: provider 500 => checkout throws, intent failed, 0 ledger rows (no silent success)",
    async () => {
      hp.postBehavior = "500";
      // Handler surfaces the provider's own refusal text ("provider exploded")
      // verbatim — honest failure, no generic mask.
      await expect(checkout("pro", "monthly")).rejects.toThrow(/provider exploded/);
      expect(hp.posts.length).toBe(1);
      expect(count("membership_provider_subscriptions")).toBe(0);
      expect(q1(`SELECT provider_creation_state FROM public.membership_billing_intents;`)).toBe("failed");
    },
    120_000,
  );
});

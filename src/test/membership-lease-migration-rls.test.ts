import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { execFileSync, execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Wave 3.1 P0-4 — migration security posture against REAL Postgres.
 *
 * The lease RPCs are SECURITY DEFINER and service_role-only: they are the only
 * door that can create a provider subscription. If anon/authenticated could
 * call claim_membership_checkout_slot directly, a hostile client could mint an
 * empty lease and bypass the money boundary. This suite runs the migration on
 * a real ephemeral server and probes each grant as each role — not by reading
 * the SQL text, but by actually executing.
 *
 * Without docker the suite SKIPs loudly — never fake-pass.
 */

const CONTAINER = `ilwir-mem-rls-${process.pid}`;
const PG_USER = "postgres";
const PG_DB = "postgres";
const PG_PASSWORD = "mem_rls_test_pw_1";
const TEST_USER = "22222222-2222-2222-2222-222222222222";
const MIGRATION =
  "20260919120000_membership_canonical_recurring_binding.sql";
const RETIRE_MIGRATION =
  "20260920121500_membership_provider_subscriptions_service_role_grants.sql";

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
    "[mem-rls] SKIP: docker CLI/daemon unavailable — migration RLS tests skip, nothing asserts grants.",
  );
}

function psql(sql: string, args: string[] = []): string {
  return execFileSync(
    "docker",
    ["exec", CONTAINER, "psql", "-U", PG_USER, "-d", PG_DB, "-v", "ON_ERROR_STOP=1", ...args, "-c", sql],
    { stdio: "pipe" },
  ).toString("utf8");
}

function psqlT(sql: string): string {
  return execFileSync(
    "docker",
    ["exec", CONTAINER, "psql", "-U", PG_USER, "-d", PG_DB, "-tAc", sql],
    { stdio: "pipe" },
  )
    .toString("utf8")
    .trim();
}

/** Run one statement as a non-superuser role (RLS/grants really bite). */
function psqlAs(role: string, sql: string): { ok: boolean; text: string } {
  try {
    const out = execFileSync(
      "docker",
      [
        "exec", CONTAINER, "psql",
        "-U", PG_USER, "-d", PG_DB, "-v", "ON_ERROR_STOP=1",
        "-c", `SET ROLE ${role}; ${sql}`,
      ],
      { stdio: "pipe" },
    ).toString("utf8");
    return { ok: true, text: out };
  } catch (err: any) {
    return { ok: false, text: String(err?.stderr ?? err?.message ?? "").slice(0, 400) };
  }
}

const PARENT_DDL = `
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TYPE public.membership_tier AS ENUM ('free','plus','pro','elite');
CREATE TYPE public.membership_status AS ENUM ('active','past_due','cancelled');
CREATE TYPE public.membership_provider AS ENUM ('hitpay','manual');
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
  recurring_billing_id text,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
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
  recurring_billing_id text,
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
INSERT INTO public.membership_tiers (tier, price_monthly_cents, currency, active)
VALUES ('pro', 2900, 'MYR', true);
`;

const describePg = DOCKER_OK ? describe : describe.skip;

describePg("Wave 3.1 P0-4: lease migration security posture (real Postgres)", () => {
  beforeAll(
    () => {
      try {
        execFileSync("docker", ["rm", "-f", CONTAINER], { stdio: "pipe" });
      } catch {
        /* no stale container */
      }
      execFileSync(
        "docker",
        ["run", "-d", "--name", CONTAINER, "-e", `POSTGRES_PASSWORD=${PG_PASSWORD}`, "postgres:16-alpine"],
        { stdio: "pipe" },
      );
      const deadline = Date.now() + 60_000;
      for (;;) {
        try {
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
      psql(PARENT_DDL);
      // Production-like legacy pile-up: the real database can already have
      // multiple active paid tiers for one user. The migration must be able
      // to backfill those rows, demote extras to needs_review, and only THEN
      // create the active-per-user unique index.
      psql(`
        INSERT INTO public.memberships
          (user_id,tier,status,period_start,period_end,provider,provider_ref,recurring_billing_id)
        VALUES
          ('33333333-3333-3333-3333-333333333333','plus','active',now()-interval '1 day',now()+interval '30 days','hitpay','rb_legacy_plus','rb_legacy_plus'),
          ('33333333-3333-3333-3333-333333333333','pro','active',now()-interval '1 day',now()+interval '30 days','hitpay','rb_legacy_pro','rb_legacy_pro');
        INSERT INTO public.membership_billing_intents
          (user_id,tier,cycle,provider,provider_ref,recurring_billing_id,amount_cents,currency,status)
        VALUES
          ('33333333-3333-3333-3333-333333333333','plus','monthly','hitpay','rb_legacy_plus','rb_legacy_plus',1200,'MYR','completed'),
          ('33333333-3333-3333-3333-333333333333','pro','monthly','hitpay','rb_legacy_pro','rb_legacy_pro',2900,'MYR','completed');
      `);
      const migration = readFileSync(join(process.cwd(), "supabase", "migrations", MIGRATION), "utf8");
      execFileSync(
        "docker",
        ["exec", "-i", CONTAINER, "psql", "-U", PG_USER, "-d", PG_DB, "-v", "ON_ERROR_STOP=1", "-f", "-"],
        { input: migration, stdio: "pipe" },
      );
      const retireMigration = readFileSync(
        join(process.cwd(), "supabase", "migrations", RETIRE_MIGRATION),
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
        /* best-effort */
      }
    },
    60_000,
  );

  it("migration applied: lease tables + RPCs exist", () => {
    expect(psqlT(`SELECT to_regclass('public.membership_provider_subscriptions')::text;`)).toBe(
      "membership_provider_subscriptions",
    );
    expect(psqlT(`SELECT to_regclass('public.membership_billing_intents')::text;`)).toBe(
      "membership_billing_intents",
    );
    expect(
      psqlT(`SELECT count(*) FROM pg_proc WHERE proname = 'claim_membership_checkout_slot';`),
    ).toBe("1");
    expect(
      psqlT(`SELECT count(*) FROM pg_proc WHERE proname = 'resolve_provider_creation';`),
    ).toBe("1");
  });

  it("production-like multi-active legacy backfill converges before the unique index is enforced", () => {
    expect(
      psqlT(`SELECT count(*) FROM public.membership_provider_subscriptions
             WHERE user_id = '33333333-3333-3333-3333-333333333333' AND status = 'active';`),
    ).toBe("1");
    expect(
      psqlT(`SELECT count(*) FROM public.membership_provider_subscriptions
             WHERE user_id = '33333333-3333-3333-3333-333333333333' AND status = 'needs_review';`),
    ).toBe("1");
    expect(
      psqlT(`SELECT count(*) FROM pg_indexes
             WHERE schemaname='public'
               AND indexname='membership_provider_subscriptions_user_active_uq';`),
    ).toBe("1");
    // Scoped cleanup: the pile-up seed served its purpose. Remove ONLY the
    // seeded user's rows (child → parent FK order) so downstream tests keep
    // their zero-state global-count assertions.
    psql(`DELETE FROM public.membership_provider_subscriptions
          WHERE user_id = '33333333-3333-3333-3333-333333333333';
          DELETE FROM public.membership_billing_intents
          WHERE user_id = '33333333-3333-3333-3333-333333333333';
          DELETE FROM public.memberships
          WHERE user_id = '33333333-3333-3333-3333-333333333333';`);
  });

  it("claim RPC is SECURITY DEFINER with pinned search_path (no privilege escalation)", () => {
    const def = psqlT(
      `SELECT array_to_string(proconfig, ', ') FROM pg_proc WHERE proname = 'claim_membership_checkout_slot';`,
    );
    expect(def).toContain("search_path=public");
    const kind = psqlT(
      `SELECT prosecdef::text FROM pg_proc WHERE proname = 'claim_membership_checkout_slot';`,
    );
    expect(kind).toBe("true");
  });

  it("NEGATIVE CONTROL: anon cannot call the claim RPC (permission denied, no lease)", () => {
    const res = psqlAs(
      "anon",
      `SELECT public.claim_membership_checkout_slot('${TEST_USER}'::uuid, 'pro', 'monthly', 2900, 'MYR', NULL);`,
    );
    expect(res.ok).toBe(false);
    expect(res.text).toMatch(/permission denied|must not|not authorized/i);
    // And nothing was written.
    expect(psqlT(`SELECT count(*) FROM public.membership_billing_intents;`)).toBe("0");
  });

  it("NEGATIVE CONTROL: authenticated cannot call the claim RPC", () => {
    const res = psqlAs(
      "authenticated",
      `SELECT public.claim_membership_checkout_slot('${TEST_USER}'::uuid, 'pro', 'monthly', 2900, 'MYR', NULL);`,
    );
    expect(res.ok).toBe(false);
    expect(res.text).toMatch(/permission denied|must not|not authorized/i);
    expect(psqlT(`SELECT count(*) FROM public.membership_billing_intents;`)).toBe("0");
  });

  it("service_role CAN claim (exactly the one intended caller)", () => {
    const res = psqlAs(
      "service_role",
      `SELECT public.claim_membership_checkout_slot('${TEST_USER}'::uuid, 'pro', 'monthly', 2900, 'MYR', NULL);`,
    );
    expect(res.ok, `service_role claim failed: ${res.text}`).toBe(true);
    expect(psqlT(`SELECT count(*) FROM public.membership_billing_intents;`)).toBe("1");
    expect(psqlT(`SELECT provider_creation_state FROM public.membership_billing_intents;`)).toBe(
      "in_progress",
    );
  });

  it("provider ledger is RLS-protected and service_role-scoped", () => {
    expect(
      psqlT(
        `SELECT c.relrowsecurity::text FROM pg_class c WHERE c.relname = 'membership_provider_subscriptions';`,
      ),
    ).toBe("true");
    // anon/authenticated have no direct grant on the ledger — they cannot read
    // it, and they cannot write it. The only door is the SECURITY DEFINER RPC.
    const anonRes = psqlAs("anon", `SELECT count(*) FROM public.membership_provider_subscriptions;`);
    expect(anonRes.ok).toBe(false);
    const authRes = psqlAs(
      "authenticated",
      `SELECT count(*) FROM public.membership_provider_subscriptions;`,
    );
    expect(authRes.ok).toBe(false);
    // Least privilege: service_role is NOT granted raw table access either —
    // it reaches the ledger only through the lease RPCs (which run as the
    // owner). A stray GRANT here would be the escalation path.
    const svcRes = psqlAs("service_role", `SELECT count(*) FROM public.membership_provider_subscriptions;`);
    expect(svcRes.ok).toBe(false);
  });

  it("service_role retires an exact provider subscription through RPC without raw ledger grants", () => {
    psql(`
      INSERT INTO public.membership_provider_subscriptions
        (user_id,tier,recurring_billing_id,status,notes)
      VALUES
        ('22222222-2222-2222-2222-222222222222'::uuid,'pro','rb_retire_me','active','seed');
    `);
    const res = psqlAs(
      "service_role",
      `SELECT public.retire_membership_provider_subscription(
         '22222222-2222-2222-2222-222222222222'::uuid,
         'rb_retire_me',
         'provider cancel confirmed');`,
    );
    expect(res.ok, `service_role retire RPC failed: ${res.text}`).toBe(true);
    expect(
      psqlT(`SELECT status FROM public.membership_provider_subscriptions
              WHERE recurring_billing_id='rb_retire_me';`),
    ).toBe("cancelled");
    expect(
      psqlT(`SELECT notes FROM public.membership_provider_subscriptions
              WHERE recurring_billing_id='rb_retire_me';`),
    ).toContain("provider cancel confirmed");
    // Scoped cleanup: the retired seed row served its purpose. Remove it so
    // downstream tests keep their zero-state global-count assertions.
    psql(`DELETE FROM public.membership_provider_subscriptions
          WHERE recurring_billing_id='rb_retire_me';`);
  });

  it("duplicate retirement is idempotent (second call reports duplicate, row stays cancelled)", () => {
    psql(`
      INSERT INTO public.membership_provider_subscriptions
        (user_id,tier,recurring_billing_id,status,notes)
      VALUES
        ('22222222-2222-2222-2222-222222222222'::uuid,'pro','rb_retire_twice','active','seed');
    `);
    const first = psqlAs(
      "service_role",
      `SELECT public.retire_membership_provider_subscription(
         '22222222-2222-2222-2222-222222222222'::uuid,
         'rb_retire_twice',
         'first');`,
    );
    expect(first.ok, `first retire failed: ${first.text}`).toBe(true);
    expect(first.text).toContain("changed");
    const second = psqlAs(
      "service_role",
      `SELECT public.retire_membership_provider_subscription(
         '22222222-2222-2222-2222-222222222222'::uuid,
         'rb_retire_twice',
         'second');`,
    );
    expect(second.ok, `duplicate retire failed: ${second.text}`).toBe(true);
    expect(second.text).toContain("duplicate");
    expect(
      psqlT(`SELECT status FROM public.membership_provider_subscriptions
              WHERE recurring_billing_id='rb_retire_twice';`),
    ).toBe("cancelled");
    expect(
      psqlT(`SELECT count(*) FROM public.membership_provider_subscriptions
              WHERE recurring_billing_id='rb_retire_twice';`),
    ).toBe("1");
    psql(`DELETE FROM public.membership_provider_subscriptions
          WHERE recurring_billing_id='rb_retire_twice';`);
  });

  it("NEGATIVE CONTROL: retire RPC touches only the exact user's exact id (wrong identity => not_found, row untouched)", () => {
    psql(`
      INSERT INTO public.membership_provider_subscriptions
        (user_id,tier,recurring_billing_id,status,notes)
      VALUES
        ('22222222-2222-2222-2222-222222222222'::uuid,'pro','rb_retire_exact','active','seed');
    `);
    const wrongUser = psqlAs(
      "service_role",
      `SELECT public.retire_membership_provider_subscription(
         '99999999-9999-9999-9999-999999999999'::uuid,
         'rb_retire_exact',
         'wrong user');`,
    );
    expect(wrongUser.ok, `wrong-user retire call errored: ${wrongUser.text}`).toBe(true);
    expect(wrongUser.text).toContain("not_found");
    const wrongId = psqlAs(
      "service_role",
      `SELECT public.retire_membership_provider_subscription(
         '22222222-2222-2222-2222-222222222222'::uuid,
         'rb_no_such_id',
         'wrong id');`,
    );
    expect(wrongId.ok, `wrong-id retire call errored: ${wrongId.text}`).toBe(true);
    expect(wrongId.text).toContain("not_found");
    // The real row is untouched and still active.
    expect(
      psqlT(`SELECT status FROM public.membership_provider_subscriptions
              WHERE recurring_billing_id='rb_retire_exact';`),
    ).toBe("active");
    psql(`DELETE FROM public.membership_provider_subscriptions
          WHERE recurring_billing_id='rb_retire_exact';`);
  });

  it("resolve_provider_creation is service_role-only (token CAS cannot be forged by a client)", () => {
    const res = psqlAs(
      "authenticated",
      `SELECT public.resolve_provider_creation(
         (SELECT id FROM public.membership_billing_intents LIMIT 1)::uuid,
         'forged-token', 'created', 'rb_forged', 'https://x/checkout');`,
    );
    expect(res.ok).toBe(false);
    expect(psqlT(`SELECT count(*) FROM public.membership_provider_subscriptions;`)).toBe("0");
  });

  it(
    "PARALLEL money race at the DB: 8 simultaneous claims => exactly 1 lease (advisory lock)",
    async () => {
      // FK order: subscriptions reference intents — delete child first.
      psql(`DELETE FROM public.membership_provider_subscriptions; DELETE FROM public.membership_billing_intents;`);
      const sql =
        `SELECT public.claim_membership_checkout_slot('${TEST_USER}'::uuid, 'pro', 'monthly', 2900, 'MYR', NULL);`;
      const kids = [];
      for (let i = 0; i < 8; i += 1) {
        kids.push(
          new Promise<{ state: string }>((resolve) => {
            const child = execFile(
              "docker",
              ["exec", CONTAINER, "psql", "-U", PG_USER, "-d", PG_DB, "-tAc", sql],
              { maxBuffer: 1024 * 1024 },
              (err, stdout) => {
                if (err) return resolve({ state: "error" });
                const first = String(stdout).split("\n").filter(Boolean)[0] ?? "";
                try {
                  resolve({ state: first ? (JSON.parse(first).state ?? "?") : "empty" });
                } catch {
                  resolve({ state: "unparsed" });
                }
              },
            );
            child.on("error", () => resolve({ state: "spawn_error" }));
          }),
        );
      }
      const out = await Promise.all(kids);
      const leaders = out.filter((o) => o.state === "create_provider");
      const followers = out.filter((o) => o.state === "in_progress");
      expect(leaders.length).toBe(1);
      expect(followers.length).toBe(7);
      expect(psqlT(`SELECT count(*) FROM public.membership_billing_intents;`)).toBe("1");
    },
    180_000,
  );
});

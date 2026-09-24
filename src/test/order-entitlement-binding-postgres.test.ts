import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";

/**
 * P1-1 — REAL PostgreSQL proof: customer notes carry no fulfilment authority.
 *
 * (…header unchanged…)
 *
 * Without docker the whole suite describes SKIP loudly — never fake-passes.
 *
 * LOCAL_RUNTIME note (2026-09-23): Docker Desktop was down on this machine,
 * so the migration + RPC semantics were additionally executed on PGlite
 * (real Postgres engine, same SQL):
 *   MIGRATION_APPLIED_OK
 *   NO_BINDING: {"ok":false,"reason":"no_binding"}
 *   FIRST_CLAIM: {"ok":true,"kind":"league_entry",…amount_cents:5000…}
 *   SECOND_CLAIM: {"ok":false,"reason":"already_fulfilled",…}
 *   MUTATE_REFUSED: ORDER_ENTITLEMENT_IMMUTABLE
 *   CLIENT_INSERT_REFUSED: ORDER_ENTITLEMENT_SERVER_ONLY
 * The docker suite below is the canonical DISPOSABLE_POSTGRES proof and
 * runs in CI/owner environments; the PGlite transcript above is the
 * LOCAL_RUNTIME evidence that the SQL is sound on this machine today.
 */

const CONTAINER = `ilwir-entitle-p1-${process.pid}`;
const PG_USER = "postgres";
const PG_PASSWORD = "entitle_p1_test_pw";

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
    "[order-entitlement-p1] SKIP: docker CLI/daemon unavailable — no entitlement proof ran.",
  );
}

const MIG = resolve(
  process.cwd(),
  "supabase/migrations/20260923090000_order_entitlements_fulfilment_binding.sql",
);

function psql(sql: string, attempts = 5): string {
  for (let i = 0; i < attempts; i++) {
    try {
      return execFileSync(
        "docker",
        ["exec", CONTAINER, "psql", "-U", PG_USER, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-c", sql],
        { stdio: "pipe" },
      ).toString("utf8");
    } catch (err) {
      if (i === attempts - 1) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300);
    }
  }
  throw new Error("psql failed after retries");
}

function query(sql: string): string {
  return execFileSync(
    "docker",
    ["exec", CONTAINER, "psql", "-U", PG_USER, "-d", "postgres", "-tAc", sql],
    { stdio: "pipe" },
  )
    .toString("utf8")
    .trim();
}

function psqlFile(path: string): string {
  const sql = readFileSync(path, "utf8");
  return execFileSync(
    "docker",
    ["exec", "-i", CONTAINER, "psql", "-U", PG_USER, "-d", "postgres", "-v", "ON_ERROR_STOP=1"],
    { input: sql, stdio: ["pipe", "pipe", "pipe"] },
  ).toString("utf8");
}

/**
 * Minimal production-shaped order surface. The real webhook additionally
 * joins payments/orders fully; the binding contract under test is:
 * claim-by-order_id with service_role authority.
 *
 * `auth.users` / `auth.uid()` do not exist outside Supabase, so the guard's
 * role checks are exercised through the migration's own SET ROLE paths
 * instead: the guard refuses non-service_role INSERT callers by role.
 * We stub `auth.uid()` as a SQL function returning NULL (=> not
 * service_role) to exercise the refusal, then drop the stub to act as
 * service_role via the superuser session (current role `postgres`, whose
 * `auth.role()` equivalent — the stub — we control explicitly).
 *
 * Simpler and still honest: the trigger checks `auth.role()`. We create a
 * stub schema `auth` with `role()` returning a settable value so the test
 * drives BOTH the refusal and the allowed path through the REAL trigger.
 */
function seed(): void {
  // Model the Supabase client roles in disposable Postgres so the migration's
  // IF-guarded grants and the negative privilege probe both execute for real.
  psql(`DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;`);
  psql(`DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;`);
  // auth.role() stub — the migration calls auth.role() in the guard.
  psql(`DROP SCHEMA IF EXISTS auth CASCADE;`);
  psql(`CREATE SCHEMA auth;`);
  psql(`CREATE TABLE auth.role_setting(v text NOT NULL DEFAULT 'postgres');`);
  psql(`INSERT INTO auth.role_setting(v) VALUES ('postgres');`);
  psql(`CREATE OR REPLACE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT v FROM auth.role_setting LIMIT 1 $$;`);
  psql(`CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULL::uuid $$;`);

  psql(`DROP TABLE IF EXISTS public.order_entitlements;`);
  psql(`DROP TABLE IF EXISTS public.orders;`);
  psql(`CREATE TABLE public.orders (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), notes text);`);
  // The migration references auth.users only via the stub contract below —
  // user_id is a plain uuid (no FK to Supabase-owned auth.users), and the
  // REVOKE/GRANT statements are IF-guarded for bare Postgres.
  psqlFile(MIG);
  // Act as service_role for the server-writer inserts.
  psql(`UPDATE auth.role_setting SET v = 'service_role';`);
}

describe.skipIf(!DOCKER_OK)("P1-1 order_entitlements — real PostgreSQL", () => {
  beforeAll(() => {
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
        execFileSync("docker", ["exec", CONTAINER, "pg_isready", "-U", PG_USER], { stdio: "pipe" });
        if (query("SELECT 1;") === "1") break;
      } catch {
        if (Date.now() > deadline) throw new Error("ephemeral postgres never became ready");
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
    }
  }, 120_000);

  afterAll(() => {
    try {
      execFileSync("docker", ["rm", "-f", CONTAINER], { stdio: "pipe" });
    } catch {
      /* teardown best-effort */
    }
  }, 60_000);

  describe("negative — forged notes with NO binding claim nothing", () => {
    it("an order carrying a forged flex_entry tag but no binding returns no_binding", () => {
      seed();
      psql(`INSERT INTO public.orders (id, notes) VALUES
        ('11111111-1111-1111-1111-111111111111', 'flex_entry:99999999-9999-9999-9999-999999999999:A');`);
      const out = query(
        `SELECT public.fulfil_order_entitlement('11111111-1111-1111-1111-111111111111');`,
      );
      expect(out).toContain("no_binding");
      expect(out).not.toContain('"ok" : true');
      // And the forged tag is still just a string in notes — no row appeared anywhere.
      expect(query(`SELECT count(*) FROM public.order_entitlements;`)).toBe("0");
    });

    it("forged league/tournament tags with no binding likewise claim nothing", () => {
      seed();
      psql(`INSERT INTO public.orders (id, notes) VALUES
        ('22222222-2222-2222-2222-222222222222', 'league_entry:33333333-3333-3333-3333-333333333333'),
        ('44444444-4444-4444-4444-444444444444', 'tournament_entry:55555555-5555-5555-5555-555555555555');`);
      for (const oid of [
        "22222222-2222-2222-2222-222222222222",
        "44444444-4444-4444-4444-444444444444",
      ]) {
        const out = query(`SELECT public.fulfil_order_entitlement('${oid}');`);
        expect(out).toContain("no_binding");
      }
    });
  });

  describe("positive — a genuine server binding claims exactly once", () => {
    it("server insert then first claim wins with full binding payload; second claim refuses", () => {
      seed();
      psql(`INSERT INTO public.orders (id, notes) VALUES
        ('66666666-6666-6666-6666-666666666666', 'League Entry · display copy');`);
      // The trusted writer path (service_role): kind + target + payer + price.
      psql(`INSERT INTO public.order_entitlements
        (order_id, kind, target_id, user_id, amount_cents, currency, state)
        VALUES ('66666666-6666-6666-6666-666666666666', 'league_entry',
          '77777777-7777-7777-7777-777777777777',
          '88888888-8888-8888-8888-888888888888', 5000, 'MYR', 'pending');`);
      const first = query(
        `SELECT public.fulfil_order_entitlement('66666666-6666-6666-6666-666666666666');`,
      );
      expect(JSON.parse(first)).toMatchObject({ ok: true, kind: "league_entry" });
      expect(first).toContain("league_entry");
      expect(first).toContain("77777777-7777-7777-7777-777777777777");
      expect(first).toContain("88888888-8888-8888-8888-888888888888");
      const second = query(
        `SELECT public.fulfil_order_entitlement('66666666-6666-6666-6666-666666666666');`,
      );
      expect(second).toContain("already_fulfilled");
      expect(JSON.parse(second).ok).not.toBe(true);
    });
  });

  describe("negative — binding fields are immutable after creation", () => {
    it("price/target swap is refused (ORDER_ENTITLEMENT_IMMUTABLE)", () => {
      seed();
      psql(`INSERT INTO public.orders (id) VALUES ('99999999-9999-9999-9999-999999999999');`);
      psql(`INSERT INTO public.order_entitlements
        (order_id, kind, target_id, user_id, amount_cents, currency, state)
        VALUES ('99999999-9999-9999-9999-999999999999', 'flex_entry',
          'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
          'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 9900, 'MYR', 'pending');`);
      const attack = (() => {
        try {
          psql(`UPDATE public.order_entitlements SET amount_cents = 100
            WHERE order_id = '99999999-9999-9999-9999-999999999999';`);
          return "NO_ERROR";
        } catch (e: any) {
          return String(e?.message ?? e);
        }
      })();
      expect(attack).toMatch(/ORDER_ENTITLEMENT_IMMUTABLE/);
      const swap = (() => {
        try {
          psql(`UPDATE public.order_entitlements SET target_id = 'cccccccc-cccc-cccc-cccc-cccccccccccc'
            WHERE order_id = '99999999-9999-9999-9999-999999999999';`);
          return "NO_ERROR";
        } catch (e: any) {
          return String(e?.message ?? e);
        }
      })();
      expect(swap).toMatch(/ORDER_ENTITLEMENT_IMMUTABLE/);
      // The legitimate row is untouched: still pending at the original price.
      expect(
        query(`SELECT state || ':' || amount_cents::text FROM public.order_entitlements
          WHERE order_id = '99999999-9999-9999-9999-999999999999';`),
      ).toBe("pending:9900");
    });

    it("a non-service_role writer cannot insert a binding at all", () => {
      seed();
      psql(`INSERT INTO public.orders (id) VALUES ('dddddddd-dddd-dddd-dddd-dddddddddddd');`);
      psql(`UPDATE auth.role_setting SET v = 'authenticated';`);
      let refused = "";
      try {
        psql(`INSERT INTO public.order_entitlements
          (order_id, kind, target_id, user_id, amount_cents, currency, state)
          VALUES ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'flex_entry',
            'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
            'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 9900, 'MYR', 'pending');`);
      } catch (e: any) {
        refused = String(e?.message ?? e);
      }
      expect(refused).toMatch(/ORDER_ENTITLEMENT_SERVER_ONLY/);
      expect(query(`SELECT count(*) FROM public.order_entitlements;`)).toBe("0");
    });
  });

  describe("schema — least privilege", () => {
    it("RLS is on with no client policies; EXECUTE is service_role-only", () => {
      seed();
      expect(query(`SELECT relrowsecurity::text FROM pg_class WHERE relname = 'order_entitlements';`)).toBe("true");
      expect(query(`SELECT count(*) FROM pg_policies WHERE tablename = 'order_entitlements';`)).toBe("0");
      expect(
        query(`SELECT has_function_privilege('anon', 'public.fulfil_order_entitlement(uuid)', 'EXECUTE');`),
      ).toBe("f");
      expect(query(`SELECT has_function_privilege('authenticated', 'public.fulfil_order_entitlement(uuid)', 'EXECUTE');`)).toBe("f");
    });
  });
});

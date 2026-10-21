/**
 * 022 / lane SEC / T040 — RPC exposure, executed against PGlite.
 *
 * What is REAL: the shipped `has_role` body from
 * supabase/migrations/20261022092000_rpc_exposure_d10.sql, the real `app_role`
 * members, and the real `user_roles` shape.
 *
 * What is STUBBED: `auth.uid()` is a stand-in that reads a session setting, and
 * the AOV/GWP functions are created as trivial bodies so the revoke statements
 * have something to act on. Privileges are asserted from the shipped statements
 * because PGlite has no anon/authenticated roles.
 *
 * Evidence class: LOCAL_TESTED (PGlite). Not LIVE_DB_PROVEN.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const root = join(__dirname, "..", "..");
const MIGRATION = "supabase/migrations/20261022092000_rpc_exposure_d10.sql";
const sql = readFileSync(join(root, MIGRATION), "utf8");

function extractFunction(source: string, name: string): string {
  const m = source.match(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\b[\\s\\S]*?\\$\\$;`));
  if (!m) throw new Error(`function ${name} not found in ${MIGRATION}`);
  return m[0];
}

const PLAIN = "11111111-1111-4111-8111-111111111111";
const ADMIN = "22222222-2222-4222-8222-222222222222";
const TARGET = "33333333-3333-4333-8333-333333333333";

let db: PGlite;

async function asUser(id: string | null) {
  await db.query(`SELECT set_config('test.uid', $1, false)`, [id ?? ""]);
}

async function hasRole(userId: string, role: string) {
  const { rows } = await db.query<{ result: boolean }>(
    `SELECT public.has_role($1::uuid, $2::public.app_role) AS result`,
    [userId, role],
  );
  return rows[0].result;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
      LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('test.uid', true), '')::uuid $$;

    CREATE TYPE public.app_role AS ENUM ('admin','moderator','user','super_admin','store_manager');
    CREATE TABLE public.user_roles (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL,
      role public.app_role NOT NULL
    );
    CREATE TABLE public.orders (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), total_cents int);
    CREATE OR REPLACE FUNCTION public.store_recent_aov_cents(_days integer DEFAULT 60)
      RETURNS integer LANGUAGE sql STABLE AS $$ SELECT 1 $$;
    CREATE OR REPLACE FUNCTION public.store_suggested_gwp_threshold_cents(_days integer DEFAULT 60)
      RETURNS integer LANGUAGE sql STABLE AS $$ SELECT 1 $$;
  `);
  await db.exec(extractFunction(sql, "has_role"));
});

beforeEach(async () => {
  await db.exec(`DELETE FROM public.user_roles;`);
  await db.exec(`INSERT INTO public.user_roles (user_id, role) VALUES
    ('${PLAIN}', 'user'), ('${ADMIN}', 'admin'), ('${TARGET}', 'admin')`);
  await asUser(PLAIN);
});

describe("has_role is not a role oracle", () => {
  it("always answers for the caller themselves", async () => {
    expect(await hasRole(PLAIN, "user")).toBe(true);
    expect(await hasRole(PLAIN, "admin")).toBe(false);
  });

  it("refuses to confirm another user's role for a plain user", async () => {
    expect(await hasRole(TARGET, "admin")).toBe(false);
    // ...and does not leak the negative either: an unknown id answers the same way.
    expect(await hasRole("44444444-4444-4444-8444-444444444444", "admin")).toBe(false);
  });

  it("still answers about another user when the caller is staff", async () => {
    await asUser(ADMIN);
    expect(await hasRole(TARGET, "admin")).toBe(true);
    expect(await hasRole(PLAIN, "admin")).toBe(false);
  });

  it("trusts service_role (auth.uid() is null)", async () => {
    await asUser(null);
    expect(await hasRole(TARGET, "admin")).toBe(true);
  });

  it("keeps the super_admin -> admin superset rule", async () => {
    await db.exec(`DELETE FROM public.user_roles WHERE user_id = '${TARGET}';
      INSERT INTO public.user_roles (user_id, role) VALUES ('${TARGET}', 'super_admin')`);
    await asUser(ADMIN);
    expect(await hasRole(TARGET, "admin")).toBe(true);
    expect(await hasRole(TARGET, "super_admin")).toBe(true);
  });

  it("treats any non-user role as staff, so new roles need no edit here", async () => {
    await db.exec(`DELETE FROM public.user_roles WHERE user_id = '${PLAIN}';
      INSERT INTO public.user_roles (user_id, role) VALUES ('${PLAIN}', 'store_manager')`);
    await asUser(PLAIN);
    expect(await hasRole(TARGET, "admin")).toBe(true);
  });
});

describe("revenue statistics are not callable by clients", () => {
  it("revokes the AOV and GWP functions from PUBLIC, anon and authenticated", () => {
    for (const fn of ["store_recent_aov_cents", "store_suggested_gwp_threshold_cents"]) {
      const pattern = new RegExp(
        `REVOKE ALL ON FUNCTION public\\.${fn}\\(integer\\) FROM PUBLIC, anon, authenticated`,
      );
      expect(sql, `${fn} must be revoked from clients`).toMatch(pattern);
      expect(sql, `${fn} must stay callable by service_role`).toMatch(
        new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${fn}\\(integer\\) TO service_role`),
      );
    }
  });

  it("guards each revoke with to_regprocedure so it cannot fail on an older database", () => {
    expect(sql).toMatch(/to_regprocedure\('public\.store_recent_aov_cents\(integer\)'\) IS NOT NULL/);
    expect(sql).toMatch(/to_regprocedure\('public\.store_suggested_gwp_threshold_cents\(integer\)'\) IS NOT NULL/);
  });
});

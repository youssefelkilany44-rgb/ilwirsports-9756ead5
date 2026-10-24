/**
 * Phase C.2 · C2-05 — HitPay admin settings, executed against PGlite.
 *
 * REAL: supabase/migrations/20261024100000_hitpay_admin_settings.sql, run exactly as written.
 *
 * STUBBED (documented so the evidence class stays honest):
 *  - vault.secrets / vault.decrypted_secrets / vault.create_secret / vault.update_secret
 *    (Supabase Vault is installed live; PGlite has no vault extension).
 *  - auth.uid() reads the test.uid setting; has_role() is true only when test.role = 'admin'.
 *  - admin_audit_log and app_role carry the live column set and enum labels.
 *
 * Evidence class: LOCAL_TESTED (PGlite). Not LIVE_DB_PROVEN. The migration is NOT applied live.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const root = join(__dirname, "..", "..");
const MIGRATION = "supabase/migrations/20261024100000_hitpay_admin_settings.sql";

// Fake credentials, built by concatenation so no key-shaped literal sits in source.
const SANDBOX_KEY = ["sk", "test", "0123456789abcdef"].join("_");
const SANDBOX_SALT = ["salt", "test", "ZxCvBn1234567890"].join("_");
const LIVE_KEY = ["sk", "live", "7f3a9c2e1b5d8f04"].join("_");
const LIVE_SALT = ["salt", "live", "Qw8rT2yU6iO1pA3s"].join("_");
const ALL_SECRETS = [SANDBOX_KEY, SANDBOX_SALT, LIVE_KEY, LIVE_SALT];

const ACTOR = "00000000-0000-4000-8000-0000000000a1";
const MEMBER = "00000000-0000-4000-8000-0000000000b2";

const STUBS = `
CREATE SCHEMA IF NOT EXISTS vault;
CREATE TABLE IF NOT EXISTS vault.secrets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text UNIQUE,
  description text NOT NULL DEFAULT '',
  secret text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE VIEW vault.decrypted_secrets AS
  SELECT id, name, description, secret AS decrypted_secret, created_at, updated_at FROM vault.secrets;
CREATE OR REPLACE FUNCTION vault.create_secret(new_secret text, new_name text DEFAULT NULL, new_description text DEFAULT '')
RETURNS uuid LANGUAGE sql AS $$
  INSERT INTO vault.secrets (name, description, secret) VALUES (new_name, new_description, new_secret) RETURNING id
$$;
CREATE OR REPLACE FUNCTION vault.update_secret(secret_id uuid, new_secret text DEFAULT NULL, new_name text DEFAULT NULL, new_description text DEFAULT NULL)
RETURNS void LANGUAGE sql AS $$
  UPDATE vault.secrets SET secret = COALESCE(new_secret, secret), name = COALESCE(new_name, name),
    description = COALESCE(new_description, description), updated_at = now() WHERE id = secret_id
$$;
CREATE SCHEMA IF NOT EXISTS auth;
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('test.uid', true), '')::uuid
$$;
DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE service_role NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE public.app_role AS ENUM ('admin', 'super_admin', 'moderator', 'store_manager', 'user');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean
LANGUAGE sql STABLE AS $$ SELECT coalesce(current_setting('test.role', true), '') = 'admin' $$;
CREATE TABLE IF NOT EXISTS public.admin_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL,
  actor_email text,
  action text NOT NULL,
  resource_type text NOT NULL,
  resource_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT USAGE ON SCHEMA vault TO service_role;
GRANT SELECT ON public.admin_audit_log TO authenticated;
`;

let db: PGlite;

async function q<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const res = await db.query<T>(text, params);
  return res.rows;
}

async function setSession(opts: { uid?: string; role?: "admin" | "" }) {
  await db.query("SELECT set_config('test.uid', $1, false)", [opts.uid ?? ""]);
  await db.query("SELECT set_config('test.role', $1, false)", [opts.role ?? ""]);
}

async function expectRejects(promise: Promise<unknown>, pattern: RegExp) {
  let message = "";
  try {
    await promise;
  } catch (err) {
    message = err instanceof Error ? err.message : String(err);
  }
  expect(message).toMatch(pattern);
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUBS);
});

afterAll(async () => {
  await db.close();
});

describe("C2-05 · migration applies as written", () => {
  it("applies the migration and re-applies it without error (idempotent)", async () => {
    const sqlText = readFileSync(join(root, MIGRATION), "utf8");
    await db.exec(sqlText);
    await db.exec(sqlText);
    const tables = await q<{ relname: string; relrowsecurity: boolean }>(
      `SELECT relname, relrowsecurity FROM pg_class
         WHERE relnamespace = 'public'::regnamespace AND relname IN ('hitpay_settings', 'hitpay_secret_meta')
         ORDER BY relname`,
    );
    expect(tables).toEqual([
      { relname: "hitpay_secret_meta", relrowsecurity: true },
      { relname: "hitpay_settings", relrowsecurity: true },
    ]);
  });
});

describe("C2-05 · keys live only in Vault, never in a table or audit row", () => {
  it("stores the sandbox key in Vault and keeps only its last four characters in meta", async () => {
    await db.query("SELECT public.hitpay_admin_set_secret('sandbox_api_key', $1, $2)", [SANDBOX_KEY, ACTOR]);
    const vault = await q<{ secret: string }>(
      "SELECT secret FROM vault.secrets WHERE name = 'hitpay_sandbox_api_key'",
    );
    expect(vault).toEqual([{ secret: SANDBOX_KEY }]);
    const meta = await q<{ slot: string; last4: string | null; set_by: string }>(
      "SELECT slot, last4, set_by::text AS set_by FROM public.hitpay_secret_meta WHERE slot = 'sandbox_api_key'",
    );
    expect(meta).toEqual([{ slot: "sandbox_api_key", last4: SANDBOX_KEY.slice(-4), set_by: ACTOR }]);
  });

  it("stores a salt with no last-four fragment (a salt is a signing secret)", async () => {
    await db.query("SELECT public.hitpay_admin_set_secret('sandbox_salt', $1, $2)", [SANDBOX_SALT, ACTOR]);
    const meta = await q<{ last4: string | null }>(
      "SELECT last4 FROM public.hitpay_secret_meta WHERE slot = 'sandbox_salt'",
    );
    expect(meta).toEqual([{ last4: null }]);
  });

  it("no key or salt text appears in any settings, meta or audit row", async () => {
    await db.query("SELECT public.hitpay_admin_set_secret('live_api_key', $1, $2)", [LIVE_KEY, ACTOR]);
    await db.query("SELECT public.hitpay_admin_set_secret('live_salt', $1, $2)", [LIVE_SALT, ACTOR]);
    await db.query("SELECT public.hitpay_admin_set_mode('sandbox', $1, NULL)", [ACTOR]);
    const dump = await q<{ row: string }>(
      `SELECT to_jsonb(m)::text AS row FROM public.hitpay_secret_meta m
       UNION ALL SELECT to_jsonb(s)::text FROM public.hitpay_settings s
       UNION ALL SELECT to_jsonb(a)::text FROM public.admin_audit_log a`,
    );
    const everything = dump.map((r) => r.row).join("\n");
    expect(everything.length).toBeGreaterThan(0);
    for (const secret of ALL_SECRETS) {
      expect(everything).not.toContain(secret);
    }
  });

  it("refuses an unknown slot, a short value, and a value containing whitespace", async () => {
    await expectRejects(
      db.query("SELECT public.hitpay_admin_set_secret('webhook_salt', $1, $2)", [SANDBOX_SALT, ACTOR]),
      /HITPAY_SLOT_INVALID/,
    );
    await expectRejects(
      db.query("SELECT public.hitpay_admin_set_secret('sandbox_api_key', 'short', $1)", [ACTOR]),
      /HITPAY_SECRET_INVALID/,
    );
    await expectRejects(
      db.query("SELECT public.hitpay_admin_set_secret('sandbox_api_key', 'has space in it 1234', $1)", [ACTOR]),
      /HITPAY_SECRET_INVALID/,
    );
  });

  it("refuses a write with no actor", async () => {
    await expectRejects(
      db.query("SELECT public.hitpay_admin_set_secret('sandbox_api_key', $1, NULL)", [SANDBOX_KEY]),
      /HITPAY_ACTOR_REQUIRED/,
    );
  });

  it("updates an existing Vault secret in place instead of creating a second one", async () => {
    const rotated = `${SANDBOX_KEY}_rotated`;
    await db.query("SELECT public.hitpay_admin_set_secret('sandbox_api_key', $1, $2)", [rotated, ACTOR]);
    const rows = await q<{ n: number; secret: string }>(
      "SELECT count(*)::int AS n, max(secret) AS secret FROM vault.secrets WHERE name = 'hitpay_sandbox_api_key'",
    );
    expect(rows).toEqual([{ n: 1, secret: rotated }]);
    const meta = await q<{ last4: string }>(
      "SELECT last4 FROM public.hitpay_secret_meta WHERE slot = 'sandbox_api_key'",
    );
    expect(meta).toEqual([{ last4: rotated.slice(-4) }]);
  });
});

describe("C2-05 · runtime credential read (service role only)", () => {
  it("returns a key and salt pair only when BOTH exist for the mode", async () => {
    await db.query("DELETE FROM vault.secrets WHERE name IN ('hitpay_live_api_key', 'hitpay_live_salt')");
    await db.query("DELETE FROM public.hitpay_secret_meta WHERE slot IN ('live_api_key', 'live_salt')");
    await db.query("SELECT public.hitpay_admin_set_secret('live_api_key', $1, $2)", [LIVE_KEY, ACTOR]);
    const onlyKey = await q<{ creds: unknown }>("SELECT public.hitpay_runtime_credentials('live') AS creds");
    expect(onlyKey).toEqual([{ creds: null }]);

    await db.query("SELECT public.hitpay_admin_set_secret('live_salt', $1, $2)", [LIVE_SALT, ACTOR]);
    const pair = await q<{ creds: { api_key: string; salt: string } }>(
      "SELECT public.hitpay_runtime_credentials('live') AS creds",
    );
    expect(pair).toEqual([{ creds: { api_key: LIVE_KEY, salt: LIVE_SALT } }]);
  });

  it("returns null for an unknown mode", async () => {
    const rows = await q<{ creds: unknown }>("SELECT public.hitpay_runtime_credentials('staging') AS creds");
    expect(rows).toEqual([{ creds: null }]);
  });
});

describe("C2-05 · mode switch is gated in the database as well as in the server", () => {
  it("refuses LIVE when the caller did not pass a passing connectivity check", async () => {
    await expectRejects(
      db.query("SELECT public.hitpay_admin_set_mode('live', $1, NULL)", [ACTOR]),
      /HITPAY_LIVE_CHECK_REQUIRED/,
    );
    await expectRejects(
      db.query("SELECT public.hitpay_admin_set_mode('live', $1, 'failed')", [ACTOR]),
      /HITPAY_LIVE_CHECK_REQUIRED/,
    );
  });

  it("refuses LIVE when either live credential is missing from Vault", async () => {
    await db.query("DELETE FROM vault.secrets WHERE name = 'hitpay_live_salt'");
    await db.query("DELETE FROM public.hitpay_secret_meta WHERE slot = 'live_salt'");
    await expectRejects(
      db.query("SELECT public.hitpay_admin_set_mode('live', $1, 'ok')", [ACTOR]),
      /HITPAY_LIVE_KEYS_MISSING/,
    );
    await db.query("SELECT public.hitpay_admin_set_secret('live_salt', $1, $2)", [LIVE_SALT, ACTOR]);
  });

  it("accepts LIVE with both keys and a passing check, and writes one audit row with from/to", async () => {
    await db.query("SELECT public.hitpay_admin_set_mode('sandbox', $1, NULL)", [ACTOR]);
    const before = await q<{ n: number }>(
      "SELECT count(*)::int AS n FROM public.admin_audit_log WHERE action = 'hitpay.mode_changed'",
    );
    const result = await q<{ r: { mode: string; previous: string } }>(
      "SELECT public.hitpay_admin_set_mode('live', $1, 'ok') AS r",
      [ACTOR],
    );
    expect(result).toEqual([{ r: { mode: "live", previous: "sandbox" } }]);
    const mode = await q<{ mode: string }>("SELECT mode FROM public.hitpay_settings WHERE id = 1");
    expect(mode).toEqual([{ mode: "live" }]);
    const after = await q<{ n: number; metadata: { from: string; to: string; live_check: string } }>(
      `SELECT count(*)::int AS n, max(metadata::text)::jsonb AS metadata FROM public.admin_audit_log
         WHERE action = 'hitpay.mode_changed' AND metadata->>'to' = 'live'`,
    );
    expect(after[0].n).toBe(1);
    expect(after[0].metadata).toMatchObject({ from: "sandbox", to: "live", live_check: "ok" });
    const total = await q<{ n: number }>(
      "SELECT count(*)::int AS n FROM public.admin_audit_log WHERE action = 'hitpay.mode_changed'",
    );
    expect(total[0].n).toBe(before[0].n + 1);
  });

  it("switching back to sandbox needs no keys and no check", async () => {
    const result = await q<{ r: { mode: string; previous: string } }>(
      "SELECT public.hitpay_admin_set_mode('sandbox', $1, NULL) AS r",
      [ACTOR],
    );
    expect(result).toEqual([{ r: { mode: "sandbox", previous: "live" } }]);
  });

  it("refuses an unknown mode and a missing actor", async () => {
    await expectRejects(
      db.query("SELECT public.hitpay_admin_set_mode('staging', $1, NULL)", [ACTOR]),
      /HITPAY_MODE_INVALID/,
    );
    await expectRejects(
      db.query("SELECT public.hitpay_admin_set_mode('sandbox', NULL, NULL)"),
      /HITPAY_ACTOR_REQUIRED/,
    );
  });
});

describe("C2-05 · admin view and privileges", () => {
  it("admin view reports slot presence and never a secret value", async () => {
    const view = await q<{ v: unknown }>("SELECT public.hitpay_admin_settings_view() AS v");
    const text = JSON.stringify(view);
    expect(text).toContain("sandbox_api_key");
    expect(text).toContain("live_salt");
    for (const secret of ALL_SECRETS) {
      expect(text).not.toContain(secret);
    }
  });

  it("only service_role may execute the secret, credential, mode and view functions", async () => {
    const fns = [
      "public.hitpay_admin_set_secret(text, text, uuid)",
      "public.hitpay_runtime_credentials(text)",
      "public.hitpay_admin_set_mode(text, uuid, text)",
      "public.hitpay_admin_settings_view()",
      "public.hitpay_runtime_mode()",
    ];
    for (const fn of fns) {
      const rows = await q<{ anon: boolean; authenticated: boolean; service: boolean }>(
        `SELECT has_function_privilege('anon', $1, 'EXECUTE') AS anon,
                has_function_privilege('authenticated', $1, 'EXECUTE') AS authenticated,
                has_function_privilege('service_role', $1, 'EXECUTE') AS service`,
        [fn],
      );
      expect(rows[0], fn).toEqual({ anon: false, authenticated: false, service: true });
    }
  });

  it("a signed-in member reads no settings row; anon cannot read the table at all", async () => {
    await setSession({ uid: MEMBER, role: "" });
    await db.query("SET ROLE authenticated");
    const memberRows = await q<{ n: number }>("SELECT count(*)::int AS n FROM public.hitpay_settings");
    expect(memberRows).toEqual([{ n: 0 }]);
    await db.query("RESET ROLE");

    await db.query("SET ROLE anon");
    await expectRejects(db.query("SELECT mode FROM public.hitpay_settings"), /permission denied/);
    await db.query("RESET ROLE");
    await setSession({ uid: "", role: "" });
  });

  it("an admin session can read the settings row through RLS", async () => {
    await setSession({ uid: ACTOR, role: "admin" });
    await db.query("SET ROLE authenticated");
    const rows = await q<{ mode: string }>("SELECT mode FROM public.hitpay_settings");
    expect(rows).toEqual([{ mode: "sandbox" }]);
    await db.query("RESET ROLE");
    await setSession({ uid: "", role: "" });
  });
});

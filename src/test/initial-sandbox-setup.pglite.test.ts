// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Local PostgreSQL WASM fixture. Vault encryption is stubbed, not claimed.
const admin = "11111111-1111-4111-8111-111111111111",
  member = "22222222-2222-4222-8222-222222222222",
  superAdmin = "33333333-3333-4333-8333-333333333333";
const key = "fixture-sandbox-key",
  salt = "fixture-sandbox-salt",
  standby = "fixture-sandbox-standby";
let db: PGlite;
const q = async <T = Record<string, unknown>>(s: string, params: unknown[] = []) =>
  (await db.query<T>(s, params)).rows;
const status = async (actor = admin) =>
  (
    await q<{ ok: boolean }>("SELECT public.admin_initial_sandbox_setup_status_v1($1) AS ok", [
      actor,
    ])
  )[0].ok;
const save = (actor = admin, k = key, s = salt, ss: string | null = standby) =>
  q("SELECT public.admin_initial_sandbox_setup_v1($1,$2,$3,$4)", [actor, k, s, ss]);
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE SCHEMA vault;
    CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;
    CREATE ROLE sandbox_exec NOLOGIN; CREATE ROLE authenticator NOLOGIN;
    CREATE TABLE public.user_roles(user_id uuid NOT NULL,role text NOT NULL);
    CREATE TABLE public.hitpay_settings(id integer PRIMARY KEY,mode text NOT NULL,hitpay_enabled boolean NOT NULL DEFAULT true,updated_at timestamptz NOT NULL DEFAULT now());
    CREATE TABLE public.hitpay_secret_meta(slot text PRIMARY KEY,last4 text,set_at timestamptz,set_by uuid);
    CREATE TABLE public.admin_audit_log(actor_id uuid,action text,resource_type text,resource_id text,metadata jsonb);
    CREATE TABLE vault.secrets(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text UNIQUE,secret text NOT NULL,description text);
    CREATE FUNCTION vault.create_secret(v text,n text DEFAULT NULL,d text DEFAULT NULL) RETURNS uuid LANGUAGE sql AS $$ INSERT INTO vault.secrets(name,secret,description) VALUES(n,v,d) RETURNING id $$;
    INSERT INTO public.user_roles VALUES ('${admin}','admin'),('${member}','user'),('${superAdmin}','super_admin');
    INSERT INTO public.hitpay_settings(id,mode) VALUES(1,'sandbox');
    INSERT INTO vault.secrets(name,secret) VALUES('hitpay_live_api_key','fixture-preserved-live'),('hitpay_live_salt','fixture-preserved-live-salt');
    INSERT INTO public.hitpay_secret_meta VALUES('live_api_key','live',now(),'${admin}'),('live_salt','salt',now(),'${admin}');
  `);
  await db.exec(
    readFileSync(
      resolve(process.cwd(), "supabase/migrations/20261127112000_initial_sandbox_setup.sql"),
      "utf8",
    ),
  );
});
afterAll(async () => {
  await db?.close();
});
beforeEach(async () => {
  await db.exec(
    "RESET ROLE; DROP FUNCTION IF EXISTS public.hitpay_config_revision_v1(); DELETE FROM vault.secrets WHERE name LIKE 'hitpay_sandbox_%'; DELETE FROM public.hitpay_secret_meta WHERE slot LIKE 'sandbox_%'; DELETE FROM public.admin_audit_log; UPDATE public.hitpay_settings SET mode='sandbox';",
  );
});
describe("initial sandbox setup PostgreSQL function contract", () => {
  it("isolates EXECUTE to service_role, with DB-level administrator authorization", async () => {
    const rows = await q<{ role: string; can_read: boolean; can_write: boolean }>(
      `SELECT r.rolname AS role,has_function_privilege(r.oid,'public.admin_initial_sandbox_setup_status_v1(uuid)','EXECUTE') AS can_read,has_function_privilege(r.oid,'public.admin_initial_sandbox_setup_v1(uuid,text,text,text)','EXECUTE') AS can_write FROM pg_roles r WHERE r.rolname IN ('anon','authenticated','service_role','sandbox_exec','authenticator')`,
    );
    expect(rows).toHaveLength(5);
    expect(
      rows.every(
        (r) =>
          r.can_read === (r.role === "service_role") && r.can_write === (r.role === "service_role"),
      ),
    ).toBe(true);
    await db.exec("SET ROLE service_role");
    expect(await status()).toBe(true);
    expect(await status(superAdmin)).toBe(true);
    await expect(status(member)).rejects.toThrow("PAYMENT_ADMIN_REQUIRED");
    await expect(save(member)).rejects.toThrow("PAYMENT_ADMIN_REQUIRED");
    await db.exec("RESET ROLE");
  });
  it("requires both missing credentials; rejects live mode, partial metadata and installed authority", async () => {
    await expect(save(admin, key, "short")).rejects.toThrow("SANDBOX_INITIAL_SETUP_INVALID");
    await expect(save(admin, key, key)).rejects.toThrow("SANDBOX_INITIAL_SETUP_INVALID");
    await db.exec("UPDATE public.hitpay_settings SET mode='live'");
    expect(await status()).toBe(false);
    await expect(save()).rejects.toThrow("SANDBOX_INITIAL_SETUP_UNAVAILABLE");
    await db.exec(
      "UPDATE public.hitpay_settings SET mode='sandbox'; INSERT INTO public.hitpay_secret_meta(slot,last4) VALUES('sandbox_salt','fake')",
    );
    expect(await status()).toBe(false);
    await db.exec(
      "DELETE FROM public.hitpay_secret_meta WHERE slot='sandbox_salt'; CREATE FUNCTION public.hitpay_config_revision_v1() RETURNS text LANGUAGE sql AS $$ SELECT 'fixture'::text $$",
    );
    expect(await status()).toBe(false);
    expect(
      await q("SELECT count(*)::int AS n FROM vault.secrets WHERE name LIKE 'hitpay_sandbox_%'"),
    ).toEqual([{ n: 0 }]);
  });
  it("writes once atomically, audits slot names only and preserves Live, mode and rail state", async () => {
    const before = await q("SELECT * FROM public.hitpay_settings");
    expect(await status()).toBe(true);
    await db.exec("SET ROLE service_role");
    await save();
    expect(await status()).toBe(false);
    await expect(
      save(admin, "fixture-replacement-key", "fixture-replacement-salt"),
    ).rejects.toThrow("SANDBOX_INITIAL_SETUP_UNAVAILABLE");
    await db.exec("RESET ROLE");
    expect(await q("SELECT * FROM public.hitpay_settings")).toEqual(before);
    expect(
      await q("SELECT count(*)::int AS n FROM vault.secrets WHERE name LIKE 'hitpay_sandbox_%'"),
    ).toEqual([{ n: 3 }]);
    expect(await q("SELECT secret FROM vault.secrets WHERE name='hitpay_live_api_key'")).toEqual([
      { secret: "fixture-preserved-live" },
    ]);
    const audit = await q<{ metadata: unknown; action: string }>(
      "SELECT action,metadata FROM public.admin_audit_log",
    );
    expect(audit).toEqual([
      {
        action: "payment.sandbox_initial_setup",
        metadata: {
          slots: ["sandbox_api_key", "sandbox_salt", "sandbox_standby_salt"],
          mode: "sandbox",
          activation: false,
        },
      },
    ]);
  });
  it("rolls back all slots if a later Vault write fails", async () => {
    await db.exec(
      "CREATE FUNCTION vault.reject_fixture_salt() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.name='hitpay_sandbox_salt' THEN RAISE EXCEPTION 'FIXTURE_FAILURE'; END IF; RETURN NEW; END $$; CREATE TRIGGER reject_fixture_salt BEFORE INSERT ON vault.secrets FOR EACH ROW EXECUTE FUNCTION vault.reject_fixture_salt()",
    );
    try {
      await expect(save()).rejects.toThrow("SANDBOX_INITIAL_SETUP_SAVE_REFUSED");
      expect(
        await q("SELECT count(*)::int AS n FROM vault.secrets WHERE name LIKE 'hitpay_sandbox_%'"),
      ).toEqual([{ n: 0 }]);
      expect(
        await q(
          "SELECT count(*)::int AS n FROM public.hitpay_secret_meta WHERE slot LIKE 'sandbox_%'",
        ),
      ).toEqual([{ n: 0 }]);
      expect(await q("SELECT count(*)::int AS n FROM public.admin_audit_log")).toEqual([{ n: 0 }]);
    } finally {
      await db.exec(
        "DROP TRIGGER reject_fixture_salt ON vault.secrets; DROP FUNCTION vault.reject_fixture_salt()",
      );
    }
  });
  it("R87 keeps one-time onboarding available after revision installation, but not after v2 authority or any prior save", async () => {
    await db.exec(readFileSync(resolve(process.cwd(), "supabase/migrations/20261127154000_sandbox_setup_revision_compatibility.sql"),"utf8"));
    await db.exec("CREATE FUNCTION public.hitpay_config_revision_v1() RETURNS text LANGUAGE sql AS $$ SELECT 'fixture'::text $$");
    expect(await status()).toBe(true);
    await db.exec("CREATE FUNCTION public.admin_payment_readiness_v2() RETURNS jsonb LANGUAGE sql AS $$ SELECT '{}'::jsonb $$");
    expect(await status()).toBe(false);
    await expect(save()).rejects.toThrow("SANDBOX_INITIAL_SETUP_UNAVAILABLE");
    await db.exec("DROP FUNCTION public.admin_payment_readiness_v2()");
    await db.exec("SET ROLE service_role");
    await expect(save(member)).rejects.toThrow("PAYMENT_ADMIN_REQUIRED");
    await save();
    expect(await status()).toBe(false);
    await expect(save()).rejects.toThrow("SANDBOX_INITIAL_SETUP_UNAVAILABLE");
    await db.exec("RESET ROLE");
    expect(await q("SELECT count(*)::int AS n FROM vault.secrets WHERE name LIKE 'hitpay_sandbox_%'")).toEqual([{n:3}]);
    expect(await q("SELECT mode,hitpay_enabled FROM public.hitpay_settings")).toEqual([{mode:"sandbox",hitpay_enabled:true}]);
    expect(await q("SELECT count(*)::int AS n FROM vault.secrets WHERE name LIKE 'hitpay_live_%'")).toEqual([{n:2}]);
  });

});

// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const migration = readFileSync(join(process.cwd(), "supabase/migrations/20261128110000_public_payment_authority_projection_v2.sql"), "utf8");
const domains = {
  store: { hitpay: true, whatsapp: true, duitnow: true },
  memberships: { hitpay: true, whatsapp: false, duitnow: false },
  boosts: { hitpay: true, whatsapp: false, duitnow: false },
  flex_league: { hitpay: true, whatsapp: true, duitnow: true },
  team_league: { hitpay: true, whatsapp: true, duitnow: true },
};
const revision = "a".repeat(32);
function authority(accepting: boolean, ready: boolean) {
  return {
    authority_version: "payment-authority-v2",
    revision,
    mode: "sandbox",
    accepting_new_payments: accepting,
    enabled: { hitpay: true, whatsapp: true, duitnow: true },
    ready: { hitpay: ready, whatsapp: ready, duitnow: ready },
    domain_rules: domains,
    hitpay_evidence: null,
  };
}

let db: PGlite;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TABLE public.public_payment_methods (
      id smallint PRIMARY KEY, hitpay_enabled boolean, whatsapp_enabled boolean, duitnow_enabled boolean,
      hitpay_ready boolean, whatsapp_ready boolean, duitnow_ready boolean,
      whatsapp_number text, duitnow_qr_image_url text, duitnow_account_name text,
      duitnow_account_number text, domain_rules jsonb, updated_at timestamptz
    );
    CREATE TABLE public.test_authority (id integer PRIMARY KEY, value jsonb);
    CREATE FUNCTION public.admin_payment_readiness_v2() RETURNS jsonb
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
      AS 'SELECT value FROM public.test_authority WHERE id=1';
    REVOKE ALL ON FUNCTION public.admin_payment_readiness_v2() FROM PUBLIC,anon,authenticated,service_role;
    GRANT EXECUTE ON FUNCTION public.admin_payment_readiness_v2() TO service_role;
  `);
  await db.query("INSERT INTO public.test_authority VALUES (1, $1::jsonb)", [JSON.stringify(authority(false,false))]);
  await db.query(`INSERT INTO public.public_payment_methods VALUES
    (1, true, true, true, true, true, true, '+60123456789',
     'https://example.invalid/qr', 'Merchant', '1234567890123456',
     $1::jsonb, now())`, [JSON.stringify(domains)]);
  await db.exec(migration);
});
afterAll(async () => { await db?.close(); });

const updateAuthority = async (payload: unknown) => {
  await db.query("UPDATE public.test_authority SET value=$1::jsonb WHERE id=1", [JSON.stringify(payload)]);
};
const read = async () =>
  (await db.query<{data: any}>("SELECT public.get_public_payment_methods() AS data")).rows[0].data;

describe.sequential("R97 verified public payment contract", () => {
  it("allows anonymous safe read while refusing direct admin readiness", async () => {
    await db.exec("SET ROLE anon");
    try {
      const r = await read();
      expect(r).toMatchObject({
        authority_version:"payment-authority-v2", accepting_new_payments:false,
        hitpay_enabled:true,whatsapp_enabled:true,duitnow_enabled:true,
        hitpay_ready:false,whatsapp_ready:false,duitnow_ready:false,
      });
      expect(r.domain_rules.memberships).toEqual(domains.memberships);
      expect(r.whatsapp_number).toBeNull();
      expect(r.duitnow_qr_image_url).toBeNull();
      expect(r.duitnow_account_number).toBeNull();
      expect(JSON.stringify(r)).not.toContain("1234567890123456");
      expect((await db.query<{allowed:boolean}>(
        "SELECT has_function_privilege('anon','public.admin_payment_readiness_v2()','EXECUTE') AS allowed"
      )).rows[0].allowed).toBe(false);
    } finally { await db.exec("RESET ROLE"); }
  });

  it("prevents legacy projection flags from enabling paid checkout during the safety hold", async () => {
    const r=await read();
    expect(r.hitpay_enabled).toBe(true);
    expect(r.hitpay_ready).toBe(false);
    expect(r.whatsapp_ready).toBe(false);
    expect(r.duitnow_ready).toBe(false);
    expect(r.accepting_new_payments).toBe(false);
  });

  it("fails closed when the private authority is missing or malformed", async () => {
    await updateAuthority({ accepting_new_payments: true });
    expect(await read()).toBeNull();
    await updateAuthority(null);
    expect(await read()).toBeNull();
    await updateAuthority(authority(false,false));
  });

  it("rejects projection and authority disagreement without combining revisions", async () => {
    const changed = authority(false,false);
    changed.enabled.whatsapp = false;
    await updateAuthority(changed);
    expect(await read()).toBeNull();
    await updateAuthority(authority(false,false));
  });

  it("exposes only masked public settlement metadata in a synthetic later approved state", async () => {
    await updateAuthority(authority(true,true));
    const r=await read();
    expect(r.accepting_new_payments).toBe(true);
    expect(r.hitpay_ready).toBe(true);
    expect(r.whatsapp_ready).toBe(true);
    expect(r.duitnow_ready).toBe(true);
    expect(r.whatsapp_number).toBe("+60123456789");
    expect(r.duitnow_account_number).toBe("****");
    expect(JSON.stringify(r)).not.toContain("1234567890123456");
    await updateAuthority(authority(false,false));
  });

  it("remains fail closed when projection readiness lags a later authorized state", async () => {
    await db.exec("UPDATE public.public_payment_methods SET whatsapp_ready=false WHERE id=1");
    await updateAuthority(authority(true,true));
    expect(await read()).toBeNull();
    await updateAuthority(authority(false,false));
    await db.exec("UPDATE public.public_payment_methods SET whatsapp_ready=true WHERE id=1");
  });
});

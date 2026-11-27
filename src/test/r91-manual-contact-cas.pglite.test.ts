/** @vitest-environment node */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
const actor = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const revision = "a".repeat(32);
const candidate = readFileSync("docs/agentic/omnicommerce/r89-vault-control-review.sql", "utf8");
function extract(name: string) {
  const begin = candidate.indexOf("CREATE FUNCTION public." + name + "(");
  if (begin < 0) throw new Error("Missing revision-bound manual rail mutation: " + name);
  const end = candidate.indexOf("END $$;", begin);
  if (end < 0) throw new Error("Incomplete manual rail mutation");
  return candidate.slice(begin, end + 7);
}
let db: PGlite;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(
    "CREATE TABLE public.fixture_state(revision text,whatsapp_number text);" +
      "CREATE TABLE public.hitpay_settings(id integer PRIMARY KEY);" +
      "INSERT INTO public.hitpay_settings VALUES(1);" +
      "CREATE FUNCTION public._payment_authority_lock_v2() RETURNS void LANGUAGE sql AS $$ SELECT $$;" +
      "CREATE FUNCTION public._payment_admin_v2(a uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT a='" +
      actor +
      "'::uuid $$;" +
      "CREATE FUNCTION public.hitpay_config_revision_v1() RETURNS text LANGUAGE sql AS $$ SELECT revision FROM public.fixture_state $$;" +
      'CREATE FUNCTION public.admin_payment_configuration_authority_v2() RETURNS jsonb LANGUAGE sql AS $$ SELECT \'{"control_plane_version":"vault-control-v1","accepting_new_payments":false}\'::jsonb $$;' +
      "CREATE FUNCTION public.admin_update_whatsapp_duitnow(p_actor uuid,p_whatsapp_number text,p_duitnow_account_name text,p_duitnow_account_number text,p_duitnow_qr_image_url text)" +
      " RETURNS jsonb LANGUAGE plpgsql AS $$ BEGIN UPDATE public.fixture_state SET whatsapp_number=p_whatsapp_number, revision=repeat('b',32); RETURN '{\"ok\":true}'::jsonb; END $$;",
  );
  await db.exec(extract("admin_update_whatsapp_duitnow_v2"));
});
afterAll(async () => {
  await db?.close();
});
beforeEach(async () => {
  await db.exec(
    "DELETE FROM public.fixture_state; INSERT INTO public.fixture_state VALUES('" +
      revision +
      "', '+60123456789')",
  );
});
const save = (expectedRevision = revision, who = actor) =>
  db.query("SELECT public.admin_update_whatsapp_duitnow_v2($1,$2,$3,$4,$5,$6) AS receipt", [
    who,
    expectedRevision,
    "+60179999999",
    "Merchant",
    null,
    "verified-url",
  ]);
describe("R91 payment contact write versioning", () => {
  it("rejects stale client drafts without touching payment destinations", async () => {
    await expect(save("c".repeat(32))).rejects.toThrow(/PAYMENT_CONFIG_STALE/);
    expect((await db.query("SELECT whatsapp_number FROM public.fixture_state")).rows).toEqual([
      { whatsapp_number: "+60123456789" },
    ]);
  });
  it("saves with matching revision and returns a verified receipt", async () => {
    const result = await save();
    expect(result.rows).toEqual([{ receipt: { ok: true } }]);
    expect((await db.query("SELECT whatsapp_number FROM public.fixture_state")).rows).toEqual([
      { whatsapp_number: "+60179999999" },
    ]);
  });
  it("refuses a non-admin before any writes", async () => {
    await expect(save(revision, other)).rejects.toThrow(/PAYMENT_ADMIN_REQUIRED/);
    expect((await db.query("SELECT whatsapp_number FROM public.fixture_state")).rows).toEqual([
      { whatsapp_number: "+60123456789" },
    ]);
  });
});

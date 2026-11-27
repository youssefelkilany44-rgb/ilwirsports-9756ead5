// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll,beforeAll,beforeEach,describe,it,expect } from "vitest";
const actor="11111111-1111-4111-8111-111111111111", other="22222222-2222-4222-8222-222222222222";
let db:PGlite;
const revision="a".repeat(32);
const sql=readFileSync("docs/agentic/omnicommerce/r89-vault-control-review.sql","utf8");
const extract=(name:string)=>{const start=sql.indexOf("CREATE FUNCTION public."+name+"(");if(start<0)throw Error("Missing atomic database writer");const end=sql.indexOf("END $$;",start);if(end<0)throw Error("Missing writer terminator");return sql.slice(start,end+7);};
beforeAll(async()=>{
 db=new PGlite();
 await db.exec(`
 CREATE TABLE public.fixture_slots(slot text primary key,value text not null);
 CREATE TABLE public.fixture_state(rev text,mode text);
 CREATE TABLE public.fixture_audit(slot text);
 CREATE ROLE service_role NOLOGIN;
 CREATE ROLE anon NOLOGIN;
 CREATE ROLE authenticated NOLOGIN;
 CREATE FUNCTION public._payment_authority_lock_v2() RETURNS void LANGUAGE sql AS $$ SELECT $$;
 CREATE FUNCTION public._payment_admin_v2(a uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT a='${actor}'::uuid $$;
 CREATE FUNCTION public.hitpay_config_revision_v1() RETURNS text LANGUAGE sql AS $$ SELECT rev FROM public.fixture_state $$;
 CREATE FUNCTION public.admin_payment_configuration_authority_v2() RETURNS jsonb LANGUAGE sql AS $$ SELECT jsonb_build_object('control_plane_version','vault-control-v1','accepting_new_payments',false) FROM public.fixture_state WHERE mode='sandbox' $$;
 CREATE FUNCTION public.hitpay_admin_set_secret(p_slot text,p_value text,p_actor uuid) RETURNS jsonb LANGUAGE plpgsql AS $$ BEGIN
 IF p_value='fixture-fail-later' THEN RAISE EXCEPTION 'fixture simulated write failure'; END IF;
 INSERT INTO public.fixture_slots VALUES(p_slot,p_value) ON CONFLICT(slot) DO UPDATE SET value=EXCLUDED.value;
 INSERT INTO public.fixture_audit VALUES(p_slot);
 UPDATE public.fixture_state SET rev=repeat('b',32);
 RETURN jsonb_build_object('slot',p_slot,'last4',right(p_value,4));
 END $$;
 `);
 await db.exec(extract("admin_save_hitpay_credentials_v2"));
});
afterAll(async()=>{await db?.close()});
beforeEach(async()=>{await db.exec(`DELETE FROM public.fixture_slots; DELETE FROM public.fixture_audit; DELETE FROM public.fixture_state; INSERT INTO public.fixture_state VALUES('${revision}','sandbox'); INSERT INTO public.fixture_slots VALUES('sandbox_api_key','fixture-old-key'),('sandbox_salt','fixture-old-salt'),('live_api_key','fixture-live-key');`)});
const save=(values:object,a=actor,r=revision,mode="sandbox")=>db.query("SELECT public.admin_save_hitpay_credentials_v2($1,$2,$3,$4::jsonb) AS receipt",[a,r,mode,JSON.stringify(values)]);
const slots=()=>db.query("SELECT slot,value FROM public.fixture_slots ORDER BY slot");
describe("R90 actual atomic SQL wrapper with synthetic slot writer",()=>{
 it("saves requested pair together and leaves other environment unchanged",async()=>{
  const result=await save({api_key:"fixture-new-key",salt:"fixture-new-salt"});
  expect(result.rows).toEqual([{receipt:{ok:true,slots:["sandbox_api_key","sandbox_salt"]}}]);
  expect((await slots()).rows).toEqual([{slot:"live_api_key",value:"fixture-live-key"},{slot:"sandbox_api_key",value:"fixture-new-key"},{slot:"sandbox_salt",value:"fixture-new-salt"}]);
 });
 it("rolls back first slot and audit if a later slot fails",async()=>{
  const before=(await slots()).rows;
  await expect(save({api_key:"fixture-new-key",salt:"fixture-fail-later"})).rejects.toThrow();
  expect((await slots()).rows).toEqual(before);
  expect((await db.query("SELECT * FROM public.fixture_audit")).rows).toEqual([]);
 });
 it("rejects non-admin, stale revision, duplicate, unknown and invalid inputs without writing",async()=>{
  const before=(await slots()).rows;
  for(const run of [()=>save({api_key:"fixture-new-key"},other),()=>save({api_key:"fixture-new-key"},actor,"c".repeat(32)),()=>save({api_key:"fixture-new-key",salt:"fixture-new-key"}),()=>save({unknown:"fixture-new-key"}),()=>save({api_key:"fixture-new-key",salt:"bad salt"}),()=>save({})])await expect(run()).rejects.toThrow();
  expect((await slots()).rows).toEqual(before);
 });
});

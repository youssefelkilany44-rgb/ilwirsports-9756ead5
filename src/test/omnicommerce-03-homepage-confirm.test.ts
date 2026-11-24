// @vitest-environment node
import { describe,it,expect,beforeAll,afterAll } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
const db=new PGlite();
const actor="03000000-0000-4000-8000-000000000001";
const outsider="03000000-0000-4000-8000-000000000002";
const section="03000000-0000-4000-8000-000000000003";
const old="2026-01-01T00:00:00Z";
const key="theme-section:"+"a".repeat(64);
beforeAll(async()=>{
 await db.exec(`
 CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
 CREATE TYPE public.app_role AS ENUM('admin','super_admin','store_manager');
 CREATE TYPE public.store_section_kind AS ENUM('hero_banner','rich_text','countdown');
 CREATE TYPE public.store_entity_status AS ENUM('draft','published','scheduled','archived');
 CREATE FUNCTION public.has_role(uuid,public.app_role) RETURNS boolean LANGUAGE SQL AS 'SELECT $1 = ''${actor}''::uuid AND $2 = ''admin''::public.app_role';
 CREATE TABLE public.store_homepage_sections(id uuid PRIMARY KEY,kind public.store_section_kind NOT NULL,title text,payload jsonb NOT NULL,sort integer NOT NULL,status public.store_entity_status NOT NULL,publish_at timestamptz,updated_at timestamptz NOT NULL);
 CREATE TABLE public.store_audit_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),actor uuid,action text,entity text,entity_id uuid,before jsonb,after jsonb,idempotency_key text UNIQUE);
 INSERT INTO public.store_homepage_sections VALUES ('${section}','hero_banner','Old','{"headline":"Old"}',10,'published',NULL,'${old}');
 `);
 await db.exec(readFileSync("supabase/migrations/20261124190000_omnicommerce_homepage_confirm.sql","utf8"));
},30000);
afterAll(()=>db.close());
async function confirm(who:string,expected:string,patch:object,receipt:string){
 const {rows}=await db.query<{result:any}>("SELECT public.confirm_store_homepage_section_edit($1,$2,$3,$4,$5) AS result",[who,section,expected,JSON.stringify(patch),receipt]);
 return rows[0].result;
}
describe("atomic homepage draft confirmation",()=>{
 it("denies public execution and unauthorized staff, and refuses publish",async()=>{
  const {rows}=await db.query<{allowed:boolean}>("SELECT has_function_privilege('authenticated','public.confirm_store_homepage_section_edit(uuid,uuid,timestamptz,jsonb,text)','EXECUTE') AS allowed");
  expect(rows[0].allowed).toBe(false);
  await expect(confirm(outsider,old,{title:"Not allowed"},key)).rejects.toThrow("theme_forbidden");
  await expect(confirm(actor,old,{status:"published"},key)).rejects.toThrow("theme_invalid_patch");
 });
 it("stages published working row, preserves untouched fields, returns receipt and exact replay",async()=>{
  const patch={title:"New",sort:5};
  const first=await confirm(actor,old,patch,key);
  expect(first).toMatchObject({changed:true,replayed:false,section:{title:"New",sort:5,status:"draft",payload:{headline:"Old"}}});
  const again=await confirm(actor,old,patch,key);
  expect(again).toMatchObject({changed:false,replayed:true,audit_id:first.audit_id,section:first.section});
  const {rows}=await db.query<{n:number}>("SELECT count(*)::integer AS n FROM public.store_audit_log WHERE idempotency_key=$1",[key]);
  expect(rows[0].n).toBe(1);
  await expect(confirm(actor,old,{title:"Different"},key)).rejects.toThrow("theme_idempotency_conflict");
  await expect(confirm(actor,old,{title:"Stale"},"theme-section:"+"b".repeat(64))).rejects.toThrow("theme_stale_preview");
 });
});

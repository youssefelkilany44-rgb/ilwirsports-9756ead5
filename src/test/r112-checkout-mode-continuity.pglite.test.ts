// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, afterAll, describe, expect, it } from "vitest";
const read=(name:string)=>readFileSync("supabase/migrations/"+name,"utf8").replace(/\r\n/g,"\n");
const receiptSource=read("20261128130000_spec038_checkout_creation_receipts.sql");
const journeySource=read("20261128150000_spec028_checkout_journey.sql");
const beginSource=read("20261128140000_spec028_sandbox_store_isolation.sql");
const manualSource=read("20261128161000_spec028_store_manual_mode_parity.sql");
const guardSource=read("20260930100000_guest_order_link_guard.sql");
const migration=read("20261128195000_spec028_checkout_mode_continuity.sql");
function definition(source:string,name:string){
 const start=source.search(new RegExp("CREATE (?:OR REPLACE )?FUNCTION public\\."+name+"\\(","i"));
 if(start<0)throw Error(name);
 const part=source.slice(start);
 const delim=part.match(/AS\s+(\$[a-z_]*\$)/i)?.[1];
 if(!delim)throw Error(name+" delimiter");
 const first=part.indexOf(delim),end=part.indexOf(delim,first+delim.length);
 if(end<0)throw Error(name+" body");
 return part.slice(0,end+delim.length)+";";
}
const token="22222222-2222-4222-8222-222222222222",other="33333333-3333-4333-8333-333333333333",actor="44444444-4444-4444-8444-444444444444";
const q="a".repeat(64),secret="b".repeat(64),requestHash="c".repeat(64);
const product="77777777-7777-4777-8777-777777777777",variant="88888888-8888-4888-8888-888888888888";
const oid=(i:number)=>"11111111-1111-4111-8111-"+String(i).padStart(12,"0");
const req=(i:number)=>"55555555-5555-4555-8555-"+String(i).padStart(12,"0");
let db:PGlite;
beforeAll(async()=>{
 db=new PGlite();
 await db.exec(`
 CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE ROLE sandbox_exec;
 CREATE SCHEMA auth;CREATE SCHEMA storage;
 CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS 'SELECT current_setting(''request.jwt.claim.role'',true)';
 SET request.jwt.claim.role='service_role';
 CREATE TYPE public.order_status AS ENUM ('pending','pending_review','paid','packed','shipped','delivered','refund_requested','refunded','abandoned','cancelled','failed');
 CREATE TYPE public.payment_provider AS ENUM ('hitpay','whatsapp','duitnow');
 CREATE TABLE public.orders(id uuid PRIMARY KEY,user_id uuid,guest_email text,guest_token uuid,guest_expires_at timestamptz,payment_mode text,status public.order_status DEFAULT 'pending',
 currency text,total_cents int,subtotal_cents int,shipping_cents int,shipping_name text,shipping_phone text,shipping_address text,shipping_city text,shipping_postcode text,shipping_country text,notes text,
 member_tier_snapshot text,member_discount_pct int,member_discount_cents int,gwp_offer_id uuid,commerce_quote jsonb,discount_code_id uuid,bundle_discount_cents int,signup_discount_cents int,signup_discount_pct int,volume_discount_cents int,reward_percent int,reward_amount_cents int,reward_free_shipping boolean,reward_code text,reservation_expires_at timestamptz,reservation_released boolean DEFAULT false);
 CREATE TABLE public.order_items(id uuid PRIMARY KEY,order_id uuid,variant_id uuid,quantity int,line_key text,customer_input_snapshot jsonb,unit_price_cents int,product_title text,variant_label text,package_snapshot jsonb);
 CREATE TABLE public.store_checkout_creation_receipts(request_id uuid PRIMARY KEY,actor_id uuid,guest_secret_hash text,request_hash text,quote_hash text,order_id uuid,checkout_evidence_hash text,committed_total_cents bigint,committed_currency text,committed_payment_mode text,original_guest_token_hash text,original_guest_expires_at timestamptz,created_at timestamptz DEFAULT now());
 CREATE TABLE public.store_checkout_resume_requests_v1(request_id uuid,order_id uuid,body_text text,expires_at timestamptz);
 CREATE TABLE public.payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,order_id uuid,provider public.payment_provider,provider_ref text,amount_cents int,currency text,status text);
 CREATE TABLE public.store_payment_attempts(order_id uuid,mode text,quote_hash text,state text DEFAULT 'creating',attempt_token uuid DEFAULT gen_random_uuid(),payment_id uuid,provider_ref text,url text);
 CREATE TABLE public.order_entitlements(order_id uuid);
 CREATE TABLE public.store_manual_payment_evidence_v1(order_id uuid,payment_id uuid,mode text,rail text,quote_hash text,provider_ref text,approved_at timestamptz);
 CREATE TABLE public.store_sandbox_simulations_v1(order_id uuid PRIMARY KEY);
 CREATE FUNCTION public.is_store_sandbox_simulation_v1(uuid) RETURNS boolean LANGUAGE sql STABLE AS 'SELECT EXISTS(SELECT 1 FROM public.store_sandbox_simulations_v1 WHERE order_id=$1)';
 CREATE TABLE public.products(id uuid,payment_rails jsonb,delivery_method text,payment_policy text);
 CREATE TABLE public.product_variants(id uuid,product_id uuid);
 CREATE TABLE public.hitpay_settings(id int PRIMARY KEY);INSERT INTO public.hitpay_settings VALUES(1);
 CREATE TABLE public.store_manual_mode_parity_v1(id int,enabled boolean);INSERT INTO public.store_manual_mode_parity_v1 VALUES(1,true);
 CREATE TABLE public.store_audit_log(actor uuid,action text,entity text,entity_id uuid,before jsonb,after jsonb);
 CREATE TABLE storage.objects(bucket_id text,name text,metadata jsonb);
 CREATE TABLE public.test_authority(value jsonb);INSERT INTO public.test_authority VALUES('{"mode":"live","accepting_new_payments":true,"accepting_domains":["store"],"ready":{"hitpay":true,"duitnow":true,"whatsapp":true},"domain_rules":{"store":{"hitpay":true,"duitnow":true,"whatsapp":true}}}');
 CREATE FUNCTION public.admin_payment_readiness_v2() RETURNS jsonb LANGUAGE sql STABLE AS 'SELECT value FROM public.test_authority';
 `);
 for(const [source,name] of [[receiptSource,"store_checkout_evidence_hash_v1"],[receiptSource,"recover_store_checkout_creation_v1"],[journeySource,"recover_store_checkout_journey_v1"],[guardSource,"guard_commerce_quote"],[beginSource,"begin_store_payment_attempt"],[manualSource,"claim_store_manual_payment_v1"]])await db.exec(definition(source,name));
 await db.query("INSERT INTO public.products VALUES($1,$2::jsonb,'digital','all')",[product,JSON.stringify({hitpay:true,duitnow:true,whatsapp:true})]);
 await db.query("INSERT INTO public.product_variants VALUES($1,$2)",[variant,product]);
 await db.exec("CREATE TRIGGER quote_guard BEFORE UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.guard_commerce_quote()");
 await db.exec("BEGIN;"+migration+"COMMIT;");
 await db.exec(read("20261128210500_spec028_checkout_mode_helper_service_acl.sql"));
},30000);
afterAll(async()=>{await db?.close()});
async function fixture(i:number,mode="sandbox",member=false){
 const id=oid(i);
 await db.query("INSERT INTO public.orders(id,user_id,guest_token,guest_email,guest_expires_at,payment_mode,currency,total_cents,commerce_quote,reservation_expires_at) VALUES($1,$2,$3,'fixture@example.invalid',now()+interval '30 minutes',$4,'MYR',6650,$5::jsonb,now()+interval '20 minutes')",[id,member?actor:null,member?null:token,mode,JSON.stringify({quote_hash:q,grand_total_cents:6650,currency:"MYR",lines:[{product_id:product,variant_id:variant,unit_price_cents:3500,delivery_method:"digital"}]})]);
 await db.query("INSERT INTO public.order_items VALUES(gen_random_uuid(),$1,gen_random_uuid(),2,'',NULL,3500,'Fixture',NULL,NULL)",[id]);
 await db.query("INSERT INTO public.store_checkout_creation_receipts(request_id,actor_id,guest_secret_hash,request_hash,quote_hash,order_id,checkout_evidence_hash,committed_total_cents,committed_currency,committed_payment_mode,original_guest_token_hash,original_guest_expires_at) VALUES($1,$2,$3,$4,$5,$6,public.store_checkout_evidence_hash_v1($6),6650,'MYR',$7,CASE WHEN $2::uuid IS NULL THEN encode(sha256(convert_to($8::text,'UTF8')),'hex') ELSE NULL END,now()+interval '30 minutes')",[req(i),member?actor:null,member?null:secret,requestHash,q,id,mode,token]);
 return id;
}
async function sync(id:string,member=false){return (await db.query<{data:any}>("SELECT public.sync_store_checkout_live_mode_v1($1,$2,$3) data",[id,member?actor:null,member?null:token])).rows[0].data;}
describe("R112 native PostgreSQL checkout continuity",()=>{
 it.each([false,true])("moves an unstarted order to live once; original proof and exact replay remain valid (member=%s)",async(member)=>{
  const n=member?2:1,id=await fixture(n,"sandbox",member);
  const params=[req(n),member?actor:null,member?null:secret,null,q];
  const before=(await db.query<{data:any}>("SELECT public.recover_store_checkout_creation_v1($1,$2,$3,$4,$5) data",params)).rows[0].data;
  expect(await sync(id,member)).toEqual({order_id:id,payment_mode:"live",payment_revision:1});
  expect(await sync(id,member)).toEqual({order_id:id,payment_mode:"live",payment_revision:1});
  expect((await db.query<{data:any}>("SELECT public.recover_store_checkout_creation_v1($1,$2,$3,$4,$5) data",params)).rows[0].data).toEqual(before);
  params[3]=requestHash;
  const replay=(await db.query<{data:any}>("SELECT public.recover_store_checkout_creation_v1($1,$2,$3,$4,$5) data",params)).rows[0].data;
  expect(replay.order.payment_mode).toBe("live");expect(replay.evidence_hash).toBe(before.evidence_hash);expect(replay.order.total_cents).toBe(6650);
  expect((await db.query("SELECT * FROM public.payments WHERE order_id=$1",[id])).rows).toHaveLength(0);
  expect((await db.query("SELECT * FROM public.store_payment_attempts WHERE order_id=$1",[id])).rows).toHaveLength(0);
 });
 it("never moves an existing receipt upload, simulated payment, payment row or attempted provider request",async()=>{
  for(const [n,sql] of [[3,"SELECT public.register_store_checkout_upload_v1($1,NULL,$2,'sandbox',0,$1::uuid::text||'/'||$1::uuid::text||'-123.jpg')"],[4,"INSERT INTO public.store_sandbox_simulations_v1 VALUES($1)"],[5,"INSERT INTO public.payments(order_id) VALUES($1)"],[6,"INSERT INTO public.store_payment_attempts(order_id) VALUES($1)"]] as const){
   const id=await fixture(n);await db.query(sql,n===3?[id,token]:[id]);
   expect((await sync(id)).payment_mode).toBe("sandbox");
  }
 });
 it("rejects wrong guest scope and stale or unbound actions after rebind",async()=>{
  const id=await fixture(7);
  await expect(db.query("SELECT public.sync_store_checkout_live_mode_v1($1,NULL,$2)",[id,other])).rejects.toThrow("order_not_found");
  await sync(id);
  await expect(db.query("SELECT public.begin_store_payment_attempt($1,'live',$2)",[id,q])).rejects.toThrow("checkout_payment_binding_changed");
  await expect(db.query("SELECT public.begin_store_payment_attempt_v2($1,'sandbox',$2,0)",[id,q])).rejects.toThrow("checkout_payment_binding_changed");
  await expect(db.query("SELECT public.claim_store_manual_payment_v1($1,NULL,$2,'whatsapp',NULL,$3,true)",[id,token,q])).rejects.toThrow("checkout_payment_binding_changed");
  await expect(db.query("SELECT public.claim_store_manual_payment_v2($1,NULL,$2,'duitnow',$1::uuid::text||'/'||$1::uuid::text||'-123.jpg',$3,true,'live',1)",[id,token,q])).rejects.toThrow("receipt_upload_binding_changed");
 });
 it("keeps live obligations live when the control plane switches back to sandbox",async()=>{
  const id=await fixture(8,"live");
  await db.exec("UPDATE public.test_authority SET value=jsonb_set(value,'{mode}','\"sandbox\"')");
  expect((await sync(id)).payment_mode).toBe("live");
  await db.exec("UPDATE public.test_authority SET value=jsonb_set(value,'{mode}','\"live\"')");
 });
 it("permits an explicit current-binding provider preparation but never duplicates it",async()=>{
  const id=await fixture(9);await sync(id);
  const first=(await db.query<{data:any}>("SELECT public.begin_store_payment_attempt_v2($1,'live',$2,1) data",[id,q])).rows[0].data;
  expect(first.claimed).toBe(true);expect(first.mode).toBe("live");
  const again=(await db.query<{data:any}>("SELECT public.begin_store_payment_attempt_v2($1,'live',$2,1) data",[id,q])).rows[0].data;
  expect(again.claimed).toBe(false);expect(again.attempt_token).toBe(first.attempt_token);
  expect((await db.query("SELECT * FROM public.payments WHERE order_id=$1",[id])).rows).toHaveLength(0);
 });
 it.each(["whatsapp","duitnow"])("records an explicit bound %s claim once in the isolated database",async(rail)=>{
  const id=await fixture(rail==="whatsapp"?10:11);await sync(id);
  const path=rail==="duitnow"?id+"/"+id+"-123.jpg":null;
  if(path){await db.query("SELECT public.register_store_checkout_upload_v1($1,NULL,$2,'live',1,$3)",[id,token,path]);await db.query("INSERT INTO storage.objects VALUES('manual-payments',$1,$2::jsonb)",[path,JSON.stringify({size:100})]);}
  const call=()=>db.query<{data:any}>("SELECT public.claim_store_manual_payment_v2($1,NULL,$2,$3,$4,$5,true,'live',1) data",[id,token,rail,path,q]);
  const first=(await call()).rows[0].data,again=(await call()).rows[0].data;
  expect(first.created).toBe(true);expect(again.created).toBe(false);expect(first.payment_id).toBe(again.payment_id);
  expect((await db.query("SELECT * FROM public.payments WHERE order_id=$1",[id])).rows).toHaveLength(1);
 });
 it("does not expose the binding RPC or tables to shoppers",async()=>{
  const acl=(await db.query<{a:boolean,b:boolean,c:boolean,d:boolean}>("SELECT has_function_privilege('anon','public.sync_store_checkout_live_mode_v1(uuid,uuid,uuid)','EXECUTE') a,has_function_privilege('authenticated','public.claim_store_manual_payment_v2(uuid,uuid,uuid,text,text,text,boolean,text,integer)','EXECUTE') b,has_table_privilege('authenticated','public.store_checkout_live_rebindings_v1','SELECT') c,has_function_privilege('service_role','public.sync_store_checkout_live_mode_v1(uuid,uuid,uuid)','EXECUTE') d")).rows[0];
  expect(acl).toEqual({a:false,b:false,c:false,d:true});
 });
 it.each(["sandbox","live"])("R120 effective service role can update fulfillment without changing %s mode or price",async(mode)=>{
  const id=await fixture(mode==="sandbox"?120:121,mode);
  await db.query("UPDATE public.orders SET status='paid' WHERE id=$1",[id]);
  await db.exec("GRANT USAGE ON SCHEMA auth TO service_role; GRANT SELECT, UPDATE ON public.orders TO service_role; SET ROLE service_role");
  try {
   const result=await db.query("UPDATE public.orders SET status='packed' WHERE id=$1 RETURNING status,payment_mode,total_cents",[id]);
   expect(result.rows).toEqual([{status:"packed",payment_mode:mode,total_cents:6650}]);
   await expect(db.query("UPDATE public.orders SET total_cents=1 WHERE id=$1",[id])).rejects.toThrow("COMMERCE_QUOTE_IMMUTABLE");
   await expect(db.query("UPDATE public.orders SET payment_mode=$2 WHERE id=$1",[id,mode==="sandbox"?"live":"sandbox"])).rejects.toThrow("COMMERCE_QUOTE_IMMUTABLE");
  } finally { await db.exec("RESET ROLE"); }
 });
 it("R120 effective service role has the helper privilege but shoppers and sandbox_exec do not",async()=>{
  const result=await db.query("SELECT has_function_privilege('service_role','public.store_checkout_mode_matches_v1(uuid,text,text)','EXECUTE') service,has_function_privilege('anon','public.store_checkout_mode_matches_v1(uuid,text,text)','EXECUTE') anon,has_function_privilege('authenticated','public.store_checkout_mode_matches_v1(uuid,text,text)','EXECUTE') shopper,has_function_privilege('sandbox_exec','public.store_checkout_mode_matches_v1(uuid,text,text)','EXECUTE') sandbox_exec");
  expect(result.rows).toEqual([{service:true,anon:false,shopper:false,sandbox_exec:false}]);
 });
});

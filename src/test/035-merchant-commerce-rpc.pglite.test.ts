import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
const migration=readFileSync(join(process.cwd(),"supabase/migrations/20261108170000_mcp_merchant_price_shipping_transaction.sql"),"utf8");
const replayMigration=readFileSync(join(process.cwd(),"supabase/migrations/20261124180000_omnicommerce_merchant_replay_payload.sql"),"utf8");
const lockMigration=readFileSync(join(process.cwd(),"supabase/migrations/20261124181000_omnicommerce_merchant_replay_lock.sql"),"utf8");
const ME="11111111-1111-4111-8111-111111111111";
const OTHER="22222222-2222-4222-8222-222222222222";
const PRODUCT="fcab8016-5601-4470-92fe-851983087dfb";
const PKGS=[
 {code:"signal-jersey",old:7900,next:3500,id:"b7c1737c-de21-4f24-8617-069adac2a002"},
 {code:"match-kit",old:11900,next:7500,id:"c0e1ad23-6a81-45a0-b1d2-4e27758caa3c"},
 {code:"complete-player-system",old:14900,next:11000,id:"dccf943e-de77-49bf-bcaa-c437113cc345"},
];
let db:PGlite;
let expected:any;
let rates:any[];
const prices=Object.fromEntries(PKGS.map(p=>[p.code,p.next]));
const key=(s:string)=>s.repeat(64);
const schema=[
 "CREATE ROLE anon;",
 "CREATE ROLE authenticated;",
 "CREATE ROLE service_role BYPASSRLS;",
 "CREATE TYPE public.app_role AS ENUM ('admin','super_admin','store_manager','player');",
 "CREATE TABLE public.user_roles(user_id uuid NOT NULL, role public.app_role NOT NULL);",
 "CREATE FUNCTION public.has_role(u uuid,r public.app_role) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=u AND role=r) $$;",
 "CREATE TABLE public.products(id uuid PRIMARY KEY,price_cents integer,is_active boolean,status text,requires_package boolean,updated_at timestamptz default now());",
 "CREATE TABLE public.product_packages(id uuid PRIMARY KEY,product_id uuid NOT NULL,code text NOT NULL,price_cents integer NOT NULL);",
 "CREATE TABLE public.product_variants(id uuid PRIMARY KEY,product_id uuid NOT NULL,package_id uuid,price_cents integer NOT NULL,stock integer NOT NULL DEFAULT 0);",
 "CREATE TABLE public.shipping_rates(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),region text NOT NULL UNIQUE,label text,currency text NOT NULL,rate_cents integer NOT NULL,free_above_cents integer);",
 "CREATE TABLE public.store_audit_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),actor uuid,action text NOT NULL,entity text NOT NULL,entity_id uuid,before jsonb,after jsonb,idempotency_key text UNIQUE,created_at timestamptz DEFAULT now());",
 "GRANT USAGE ON SCHEMA public TO anon,authenticated,service_role;",
 "GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO service_role;",
 "GRANT EXECUTE ON FUNCTION public.has_role(uuid,public.app_role) TO service_role;",
].join("\n");
async function seed(){
 await db.exec("RESET ROLE");
 await db.exec("TRUNCATE public.store_audit_log,public.user_roles,public.products,public.product_variants,public.product_packages,public.shipping_rates");
 await db.query("INSERT INTO public.user_roles(user_id,role) VALUES ($1,'admin')",[ME]);
 await db.query("INSERT INTO public.products(id,price_cents,is_active,status,requires_package) VALUES ($1,7900,true,'published',true)",[PRODUCT]);
 const variants:Record<string,number>={};
 for(let i=0;i<30;i++){
   const pkg=PKGS[Math.floor(i/10)];
   const id="00000000-0000-4000-8000-"+(i+1).toString(16).padStart(12,"0");
   variants[id]=pkg.next;
   await db.query("INSERT INTO public.product_variants(id,product_id,package_id,price_cents,stock) VALUES ($1,$2,$3,$4,0)",[id,PRODUCT,pkg.id,pkg.next]);
 }
 for(const p of PKGS)await db.query("INSERT INTO public.product_packages(id,product_id,code,price_cents) VALUES ($1,$2,$3,$4)",[p.id,PRODUCT,p.code,p.old]);
 expected={product_price:7900,packages:Object.fromEntries(PKGS.map(p=>[p.code,p.old])),variants};
 const regionData=[
   ["MY","Malaysia",1000,25000],["SG","Singapore",2200,null],["BN","Brunei",2800,null],
   ["TH","Thailand",3500,null],["ID","Indonesia",3800,null],["INTL","International",5000,null],
 ];
 for(let i=0;i<regionData.length;i++){
   const [region,label,amount,free]=regionData[i];
   const id="99999999-9999-4999-8999-"+(i+1).toString(16).padStart(12,"0");
   await db.query("INSERT INTO public.shipping_rates(id,region,label,currency,rate_cents,free_above_cents) VALUES ($1,$2,$3,'MYR',$4,$5)",[id,region,label,amount,free]);
 }
 const r=await db.query("SELECT id,region,label,currency,rate_cents,free_above_cents FROM public.shipping_rates ORDER BY region,id");
 rates=r.rows;
}
const price=(actor=ME,current=expected,next=prices,k=key("a"))=>db.query<{value:any}>(
 "SELECT public.mcp_confirm_merch_kit_prices($1::uuid,$2::uuid,$3::jsonb,$4::jsonb,$5::text) AS value",
 [actor,PRODUCT,JSON.stringify(current),JSON.stringify(next),k]);
const ship=(actor=ME,current=rates,k=key("b"),region="MY",amount=0,threshold:number|null=null)=>db.query<{value:any}>(
 "SELECT public.mcp_confirm_shipping_rate($1::uuid,$2::jsonb,$3::text,$4::integer,$5::integer,$6::text) AS value",
 [actor,JSON.stringify(current),region,amount,threshold,k]);

beforeAll(async()=>{db=new PGlite();await db.exec(schema);await db.exec(migration);await db.exec(replayMigration);await db.exec(lockMigration);},120000);
beforeEach(seed);
describe("merchant MCP: PostgreSQL price and MY shipping transaction",()=>{
 it("reconciles base/package/variant prices atomically; replay is idempotent",async()=>{
   const first=await price();
   expect(first.rows[0].value).toMatchObject({changed:true,updated_variants:30,new_base_price_cents:3500});
   const product=await db.query<{price_cents:number}>("SELECT price_cents FROM public.products WHERE id=$1",[PRODUCT]);
   expect(product.rows[0].price_cents).toBe(3500);
   const pkgs=await db.query<{code:string;price_cents:number}>("SELECT code,price_cents FROM public.product_packages ORDER BY code");
   for(const p of PKGS)expect(pkgs.rows.find(x=>x.code===p.code)?.price_cents).toBe(p.next);
   const variants=await db.query<{price_cents:number;n:number}>("SELECT price_cents,COUNT(*)::int AS n FROM public.product_variants GROUP BY price_cents ORDER BY price_cents");
   expect(variants.rows).toEqual([{price_cents:3500,n:10},{price_cents:7500,n:10},{price_cents:11000,n:10}]);
   expect((await price()).rows[0].value).toMatchObject({changed:false,already_applied:true});
   const audit=await db.query<{n:number}>("SELECT COUNT(*)::int AS n FROM public.store_audit_log");
   expect(audit.rows[0].n).toBe(1);
 });
 it("rejects a reused kit key with a changed target or original snapshot",async()=>{
   await price();
   await expect(price(ME,expected,{...prices,"match-kit":7600})).rejects.toThrow(/MERCHANT_IDEMPOTENCY_CONFLICT/);
   await expect(price(ME,{...expected,product_price:7800})).rejects.toThrow(/MERCHANT_IDEMPOTENCY_CONFLICT/);
   expect((await db.query<{n:number}>("SELECT count(*)::int AS n FROM public.store_audit_log")).rows[0].n).toBe(1);
 });
 it("rejects a reused shipping key with different region, rate, threshold or snapshot",async()=>{
   await ship();
   await expect(ship(ME,rates,key("b"),"SG",0,null)).rejects.toThrow(/MERCHANT_IDEMPOTENCY_CONFLICT/);
   await expect(ship(ME,rates,key("b"),"MY",500,null)).rejects.toThrow(/MERCHANT_IDEMPOTENCY_CONFLICT/);
   await expect(ship(ME,rates,key("b"),"MY",0,1000)).rejects.toThrow(/MERCHANT_IDEMPOTENCY_CONFLICT/);
   await expect(ship(ME,[],key("b"))).rejects.toThrow(/MERCHANT_IDEMPOTENCY_CONFLICT/);
   expect((await db.query<{n:number}>("SELECT count(*)::int AS n FROM public.store_audit_log")).rows[0].n).toBe(1);
 });
 it("rejects stale prices, untrusted actor and bad price maps",async()=>{
   await expect(price(ME,{...expected,packages:{...expected.packages,"match-kit":9900}})).rejects.toThrow(/MERCHANT_STALE_PACKAGE_PRICE/);
   await expect(price(OTHER)).rejects.toThrow(/MERCHANT_STAFF_REQUIRED/);
   await expect(price(ME,expected,{"signal-jersey":1})).rejects.toThrow(/MERCHANT_EXACTLY_THREE_PRICES_REQUIRED/);
   expect((await db.query<{n:number}>("SELECT COUNT(*)::int AS n FROM public.store_audit_log")).rows[0].n).toBe(0);
 });
 it("makes MY delivery free but preserves foreign shipping rates and history",async()=>{
   const first=(await ship()).rows[0].value;
   expect(first).toMatchObject({changed:true,updated_rate:{region:"MY",rate_cents:0,free_above_cents:null}});
   const got=await db.query<{region:string;rate_cents:number;free_above_cents:number|null}>(
     "SELECT region,rate_cents,free_above_cents FROM public.shipping_rates ORDER BY region");
   expect(got.rows).toHaveLength(6);
   expect(got.rows.find(x=>x.region==="MY")).toEqual({region:"MY",rate_cents:0,free_above_cents:null});
   expect(got.rows.find(x=>x.region==="SG")?.rate_cents).toBe(2200);
   expect(got.rows.find(x=>x.region==="ID")?.rate_cents).toBe(3800);
   expect((await ship()).rows[0].value).toMatchObject({changed:false,already_applied:true});
 });
 it("can independently change Singapore to RM20 without altering other regions",async()=>{
   const first=(await ship(ME,rates,key("c"),"SG",2000)).rows[0].value;
   expect(first.updated_rate).toMatchObject({region:"SG",rate_cents:2000});
   const got=await db.query<{region:string;rate_cents:number}>(
     "SELECT region,rate_cents FROM public.shipping_rates ORDER BY region");
   expect(got.rows.find(x=>x.region==="MY")?.rate_cents).toBe(1000);
   expect(got.rows.find(x=>x.region==="SG")?.rate_cents).toBe(2000);
   expect(got.rows.find(x=>x.region==="INTL")?.rate_cents).toBe(5000);
 });
 it("refuses stale policy without any partial update",async()=>{
   const changed=rates.map(r=>({...r}));changed[0].rate_cents=999;
   await expect(ship(ME,changed)).rejects.toThrow(/MERCHANT_STALE_SHIPPING_POLICY/);
   expect((await db.query<{n:number}>("SELECT COUNT(*)::int AS n FROM public.shipping_rates")).rows[0].n).toBe(6);
 });
 it("only service_role can execute the mutation functions",async()=>{
   await db.exec("SET ROLE authenticated");
   try{
     await expect(price()).rejects.toThrow(/permission denied/i);
     await expect(ship()).rejects.toThrow(/permission denied/i);
   }finally{await db.exec("RESET ROLE");}
 });
});

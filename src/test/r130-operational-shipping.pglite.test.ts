import {PGlite} from "@electric-sql/pglite";
import {beforeAll,afterAll,describe,it,expect} from "vitest";
import {readFileSync} from "node:fs";
const u="10000000-0000-4000-8000-000000000001",other="10000000-0000-4000-8000-000000000002";
const order="20000000-0000-4000-8000-000000000001",digital="20000000-0000-4000-8000-000000000002",legacy="20000000-0000-4000-8000-000000000003",mixed="20000000-0000-4000-8000-000000000004",closed="20000000-0000-4000-8000-000000000005";
const variant="30000000-0000-4000-8000-000000000001",rate="40000000-0000-4000-8000-000000000001",wrongRate="40000000-0000-4000-8000-000000000002";
const op="50000000-0000-4000-8000-000000000001",clear="50000000-0000-4000-8000-000000000002";
let db:PGlite;
const quote=(kind:string)=>JSON.stringify({quote_hash:"a".repeat(64),shipping_region:"MY",lines:[{variant_id:variant,product_kind:kind}],payable_shipping_cents:0});
async function write(actor:string,oid:string,rateId:string|null,expected:string|null,operation=crypto.randomUUID()){
 return (await db.query<{result:unknown}>("select assign_order_operational_shipping_v1($1,$2,$3,$4,$5) result",[actor,oid,rateId,expected,operation])).rows[0].result;
}
async function service(){await db.exec("RESET ROLE; SET ROLE service_role; SET request.jwt.claim.role='service_role';")}
describe("operational shipping authority",()=>{
 beforeAll(async()=>{
  db=new PGlite();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA auth;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$SELECT current_setting('request.jwt.claim.role',true)$$;
CREATE TYPE app_role AS ENUM('admin','super_admin','store_manager','moderator');
CREATE TABLE user_roles(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,role app_role);
CREATE FUNCTION has_role(a uuid,r app_role) RETURNS boolean LANGUAGE sql AS $$SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=a AND role=r)$$;
CREATE TABLE orders(id uuid PRIMARY KEY,status text,refund_of_order_id uuid,commerce_quote jsonb,shipping_rate_id uuid,shipping_cents int,total_cents int,currency text);
CREATE TABLE order_items(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid REFERENCES orders,variant_id uuid);
CREATE TABLE order_entitlements(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid REFERENCES orders);
CREATE TABLE shipping_rates(id uuid PRIMARY KEY,region text,currency text,label text,rate_cents int);
CREATE TABLE store_audit_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),actor uuid,action text,entity text,entity_id uuid,before jsonb,after jsonb,idempotency_key text UNIQUE);
GRANT USAGE ON SCHEMA public,auth TO service_role,authenticated,anon;
GRANT SELECT,UPDATE ON orders TO service_role;
`);
  await db.query("INSERT INTO user_roles(user_id,role) VALUES($1,'store_manager'),($2,'moderator')",[u,other]);
  for(const [id,status,q] of [[order,"paid",quote("physical")],[digital,"paid",quote("digital_download")],[legacy,"paid",null],[mixed,"paid",quote("physical")],[closed,"shipped",quote("physical")]]){
   await db.query("insert into orders(id,status,commerce_quote,shipping_cents,total_cents,currency) values($1,$2,$3,0,3500,'MYR')",[id,status,q]);
   await db.query("insert into order_items(order_id,variant_id) values($1,$2)",[id,variant]);
  }
  await db.query("insert into order_entitlements(order_id) values($1)",[mixed]);
  await db.query("insert into shipping_rates values($1,'MY','MYR','Malaysia delivery',1200),($2,'SG','MYR','Singapore delivery',3000)",[rate,wrongRate]);
  await db.exec(readFileSync("supabase/migrations/20261128220500_spec038_operational_shipping_authority.sql","utf8"));
 },60000);
 afterAll(async()=>{await db?.close()});
 it("denies browser calls and direct writes; prevents legacy monetary rewrite",async()=>{
  await db.exec("set role authenticated;set request.jwt.claim.role='authenticated'");
  await expect(write(u,order,rate,null)).rejects.toThrow(/permission denied/i);
  await expect(db.exec("select * from store_order_shipping_assignments_v1")).rejects.toThrow(/permission denied/i);
  await service();
  await expect(write(other,order,rate,null)).rejects.toThrow("ORDER_SHIPPING_FORBIDDEN");
  await expect(db.exec("delete from store_order_shipping_assignments_v1")).rejects.toThrow(/permission denied/i);
  await expect(db.query("update orders set shipping_rate_id=$1,total_cents=4700,shipping_cents=1200 where id=$2",[rate,legacy])).rejects.toThrow("CHECKOUT_SHIPPING_REFERENCE_IMMUTABLE");
  await expect(db.query("update orders set shipping_rate_id=null,total_cents=4700 where id=$1",[legacy])).rejects.toThrow("CHECKOUT_SHIPPING_REFERENCE_IMMUTABLE");
 });
 it("requires all-physical immutable quote and compatible shipping region",async()=>{
  await service();
  for(const oid of [digital,legacy,mixed,closed])await expect(write(u,oid,rate,null)).rejects.toThrow("ORDER_SHIPPING_SCOPE_UNVERIFIED");
  await expect(write(u,order,wrongRate,null)).rejects.toThrow("ORDER_SHIPPING_RATE_INCOMPATIBLE");
 });
 it("appends exact audited assignments, rejects stale/reused operations, never touches checkout money",async()=>{
  await service();
  const one=await write(u,order,rate,null,op);
  expect(one).toMatchObject({id:op,order_id:order,rate_id:rate,rate_label:"Malaysia delivery",revision:1,replayed:false});
  expect(await write(u,order,rate,null,op)).toMatchObject({id:op,revision:1,replayed:true});
  await expect(write(u,order,null,null,op)).rejects.toThrow("ORDER_SHIPPING_OPERATION_CONFLICT");
  await expect(write(u,order,null,null)).rejects.toThrow("ORDER_SHIPPING_STALE");
  expect(await write(u,order,null,op,clear)).toMatchObject({id:clear,rate_id:null,revision:2,replayed:false});
  expect(await write(u,order,rate,null,op)).toMatchObject({id:op,revision:1,replayed:true});
  await db.exec("reset role");
  expect((await db.query("select shipping_rate_id,shipping_cents,total_cents,currency,commerce_quote from orders where id=$1",[order])).rows[0]).toEqual({shipping_rate_id:null,shipping_cents:0,total_cents:3500,currency:"MYR",commerce_quote:JSON.parse(quote("physical"))});
  expect((await db.query("select revision,rate_id from store_order_shipping_assignments_v1 where order_id=$1 order by revision",[order])).rows).toEqual([{revision:1,rate_id:rate},{revision:2,rate_id:null}]);
  expect((await db.query("select action,after from store_audit_log order by after->>'revision'")).rows).toEqual([{action:"store.order_operational_shipping_changed",after:{assignment_id:op,rate_id:rate,revision:1,checkout_money_unchanged:true}},{action:"store.order_operational_shipping_changed",after:{assignment_id:clear,rate_id:null,revision:2,checkout_money_unchanged:true}}]);
 });
 it("rolls back a new assignment when audit write fails",async()=>{
  const broken=crypto.randomUUID();
  await db.exec("reset role; alter table store_audit_log add constraint test_audit_fail check(action<>'store.order_operational_shipping_changed') not valid");
  await service();
  await expect(write(u,order,rate,clear,broken)).rejects.toThrow();
  await db.exec("reset role");
  expect((await db.query("select id from store_order_shipping_assignments_v1 where id=$1",[broken])).rows).toEqual([]);
 });
});

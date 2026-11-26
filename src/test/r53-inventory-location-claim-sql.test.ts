// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { freeClaimSummarySchema } from "@/lib/store/free-claim-report";
const actor="11111111-1111-4111-8111-111111111111", outsider="99999999-9999-4999-8999-999999999999";
const variant="22222222-2222-4222-8222-222222222222", product="33333333-3333-4333-8333-333333333333";
let db:PGlite;
async function rpc(name:string, args:unknown[]) {
  const placeholders=args.map((_,i)=>"$"+(i+1)).join(",");
  return (await db.query<{result:any}>("select public."+name+"("+placeholders+") as result",args)).rows[0].result;
}
beforeAll(async()=>{
 db=new PGlite();
 await db.exec(`
 CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
 CREATE SCHEMA auth;
 CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.role',true),'') $$;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 CREATE TYPE public.app_role AS ENUM ('admin','super_admin','store_manager','user');
 CREATE TABLE public.user_roles(id uuid primary key default gen_random_uuid(),user_id uuid NOT NULL,role app_role NOT NULL);
 CREATE FUNCTION public.has_role(p uuid,r app_role) RETURNS boolean LANGUAGE sql AS $$ SELECT CASE WHEN p='${outsider}'::uuid THEN NULL ELSE EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p AND role=r) END $$;
 INSERT INTO public.user_roles(user_id,role) VALUES ('${actor}','store_manager');
 CREATE TABLE public.products(id uuid PRIMARY KEY,product_kind text,inventory_policy text);
 CREATE TABLE public.product_variants(id uuid PRIMARY KEY,product_id uuid REFERENCES products(id),stock integer NOT NULL,reserved integer NOT NULL);
 INSERT INTO products VALUES ('${product}','physical','finite');
 INSERT INTO product_variants VALUES ('${variant}','${product}',10,3);
 CREATE TABLE public.store_audit_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),actor uuid,action text NOT NULL,entity text NOT NULL,entity_id uuid,before jsonb,after jsonb,idempotency_key text UNIQUE,created_at timestamptz NOT NULL DEFAULT now());
 CREATE TABLE orders(id uuid PRIMARY KEY,status text,payment_mode text,total_cents int,user_id uuid);
 CREATE TABLE order_notes(id uuid PRIMARY KEY,order_id uuid REFERENCES orders(id),author_id uuid,author_name text,body text,is_internal boolean,created_at timestamptz DEFAULT now());
 ALTER TABLE order_notes ENABLE ROW LEVEL SECURITY;
 GRANT SELECT ON orders TO authenticated;
 GRANT USAGE ON SCHEMA auth TO authenticated;
 GRANT SELECT,INSERT,UPDATE,DELETE ON order_notes TO authenticated,service_role;
 CREATE POLICY "order notes admin all" ON order_notes TO authenticated USING (true);
 CREATE TABLE free_claims(id uuid PRIMARY KEY,user_id uuid,email_hash text,order_id uuid REFERENCES orders(id));
 CREATE TABLE order_items(order_id uuid REFERENCES orders(id));
 CREATE TABLE order_entitlements(order_id uuid REFERENCES orders(id));
 CREATE TABLE product_entitlements(id uuid PRIMARY KEY,status text,free_claim_id uuid,order_id uuid);
 CREATE TABLE product_download_events(entitlement_id uuid,allowed boolean);
 `);
 for(const file of ["20261124182000_omnicommerce_inventory_adjustment_v1.sql","20261124223800_omnicommerce_free_claim_report.sql","20261127100000_omnicommerce_stock_location_directory.sql","20261127100100_omnicommerce_order_note_authority.sql"]){
  await db.exec(readFileSync("supabase/migrations/"+file,"utf8"));
 }
 await db.exec("set request.jwt.claim.role='service_role'");
},30000);
afterAll(async()=>{await db?.close()});
describe("R53 pending SQL on disposable PGlite fixtures (not native rehearsal)",()=>{
 it("staff-only inventory adjustment, exact replay and reservation floor",async()=>{
   await expect(rpc("store_inventory_adjustment_snapshot_v1",[outsider,variant])).rejects.toThrow("INVENTORY_FORBIDDEN");
   const s=await rpc("store_inventory_adjustment_snapshot_v1",[actor,variant]);
   expect(s).toMatchObject({stock:10,reserved:3,available:7});
   const args=[actor,variant,product,s.version,10,3,12,"received","a".repeat(64)];
   const first=await rpc("store_confirm_inventory_adjustment_v1",args);
   expect(first).toMatchObject({changed:true,already_applied:false,after:{stock:12,reserved:3}});
   expect(await rpc("store_confirm_inventory_adjustment_v1",args)).toMatchObject({audit_id:first.audit_id,already_applied:true});
   await expect(rpc("store_confirm_inventory_adjustment_v1",[...args.slice(0,6),13,"received",args[8]])).rejects.toThrow("INVENTORY_IDEMPOTENCY_CONFLICT");
   await expect(rpc("store_confirm_inventory_adjustment_v1",[actor,variant,product,s.version,10,3,11,"received","b".repeat(64)])).rejects.toThrow("INVENTORY_STALE_PREVIEW");
   expect((await db.query("select stock,reserved from product_variants")).rows).toEqual([{stock:12,reserved:3}]);
   expect((await db.query("select id from store_audit_log")).rows).toHaveLength(1);
   await db.exec("set role authenticated");
   try { await expect(rpc("store_inventory_adjustment_snapshot_v1",[actor,variant])).rejects.toThrow(/permission denied/i); } finally { await db.exec("reset role") }
 });
 it("stock directory receipts are immutable and replay exact, no stock side effects",async()=>{
   await expect(rpc("store_list_stock_locations_v1",[outsider,false,null,20])).rejects.toThrow("STOCK_LOCATION_FORBIDDEN");
   await expect(rpc("store_stock_location_snapshot_v1",[outsider,null,"main"])).rejects.toThrow("STOCK_LOCATION_FORBIDDEN");
   const request={operation:"create",code:"main",name:"Main stock room",expected:null};
   const a=await rpc("store_confirm_stock_location_v1",[actor,JSON.stringify(request),"c".repeat(64)]);
   const b=await rpc("store_confirm_stock_location_v1",[actor,JSON.stringify(request),"c".repeat(64)]);
   expect(b.receipt).toEqual(a.receipt);
   expect(await rpc("store_recover_stock_location_receipt_v1",[actor,JSON.stringify(request),"c".repeat(64)])).toMatchObject({already_applied:true,changed:false,receipt:a.receipt});
   expect(await rpc("store_recover_stock_location_receipt_v1",[actor,JSON.stringify(request),"d".repeat(64)])).toBeNull();
   await expect(rpc("store_recover_stock_location_receipt_v1",[outsider,JSON.stringify(request),"c".repeat(64)])).rejects.toThrow("STOCK_LOCATION_FORBIDDEN");
   await expect(rpc("store_recover_stock_location_receipt_v1",[actor,JSON.stringify({...request,name:"Different"}),"c".repeat(64)])).rejects.toThrow("STOCK_LOCATION_IDEMPOTENCY_CONFLICT");
   expect(await rpc("store_list_stock_locations_v1",[actor,false,null,20])).toMatchObject({complete:true,coverage:"location_directory_only",items:[{code:"main",name:"Main stock room",version:"1",is_active:true}]});
   await expect(rpc("store_confirm_stock_location_v1",[actor,JSON.stringify({...request,name:"Different"}),"c".repeat(64)])).rejects.toThrow("STOCK_LOCATION_IDEMPOTENCY_CONFLICT");
   expect((await db.query("select stock,reserved from product_variants")).rows).toEqual([{stock:12,reserved:3}]);
 });
 it("free claim ledger separates genuine free orders, review, and identity counts",async()=>{
   await db.exec(`
     INSERT INTO orders(id,status,payment_mode,total_cents) VALUES ('00000000-0000-4000-8000-000000000011','delivered','free',0),('00000000-0000-4000-8000-000000000012','paid','free',0),('00000000-0000-4000-8000-000000000013','paid','card',200);
     INSERT INTO order_items SELECT id FROM orders;
     INSERT INTO free_claims VALUES
      ('00000000-0000-4000-8000-000000000021','${actor}','account-hash','00000000-0000-4000-8000-000000000011'),
      ('00000000-0000-4000-8000-000000000022',NULL,'guest-hash','00000000-0000-4000-8000-000000000012'),
      ('00000000-0000-4000-8000-000000000023',NULL,'review-hash','00000000-0000-4000-8000-000000000013');
     INSERT INTO product_entitlements VALUES ('00000000-0000-4000-8000-000000000031','active','00000000-0000-4000-8000-000000000021','00000000-0000-4000-8000-000000000011');
     INSERT INTO product_download_events VALUES ('00000000-0000-4000-8000-000000000031',true),('00000000-0000-4000-8000-000000000031',false);
   `);
   const r=freeClaimSummarySchema.parse(await rpc("admin_free_claim_summary_v1",[actor]));
   expect(r).toMatchObject({committed_claim_records:3,verified_free_claims:2,verified_free_orders:2,review_claim_records:1,distinct_account_holders:1,distinct_guest_hashes:1,accepted_claim_orders:2,delivered_order_records:1,active_entitlements:1,allowed_download_attempts:1,denied_download_attempts:1});
   await expect(rpc("admin_free_claim_summary_v1",[outsider])).rejects.toThrow("PRODUCT_STAFF_REQUIRED");
 });
 it("order note append is atomic, internal by intent, and exactly replayed",async()=>{
   const order="00000000-0000-4000-8000-000000000011",id="00000000-0000-4000-8000-000000000041";
   const params=[actor,order,id,"Packed and ready",false];
   await expect(rpc("append_merchant_order_note_v1",[outsider,order,id,"wrong",false])).rejects.toThrow("ORDER_NOTE_FORBIDDEN");
   const note=await rpc("append_merchant_order_note_v1",params);
   expect(note).toMatchObject({note_id:id,order_id:order,is_internal:false,replayed:false});
   expect(await rpc("append_merchant_order_note_v1",params)).toMatchObject({note_id:id,audit_id:note.audit_id,replayed:true});
   await expect(rpc("append_merchant_order_note_v1",[actor,order,id,"changed",false])).rejects.toThrow("ORDER_NOTE_IDEMPOTENCY_CONFLICT");
   expect((await db.query("select author_name,body,is_internal from order_notes")).rows).toEqual([{author_name:"ILWIR staff",body:"Packed and ready",is_internal:false}]);
   await db.exec("set role service_role");
   try{await expect(db.exec("delete from order_notes")).rejects.toThrow(/permission denied/i)}finally{await db.exec("reset role")}
 });
});

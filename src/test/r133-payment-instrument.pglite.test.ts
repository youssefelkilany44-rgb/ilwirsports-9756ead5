import {PGlite} from "@electric-sql/pglite";
import {beforeAll,afterAll,it,expect} from "vitest";
import {readFileSync} from "node:fs";
let db:PGlite;
const o="20000000-0000-4000-8000-000000000001",o2="20000000-0000-4000-8000-000000000002";
const p="30000000-0000-4000-8000-000000000001",p2="30000000-0000-4000-8000-000000000002";
async function record(order=o,ref="request-1",mode="sandbox",charge="charge-1",method="card",amount=3500,currency="MYR"){return (await db.query<{result:boolean}>("select record_store_payment_instrument_v1($1,$2,$3,$4,$5,$6,$7) result",[order,ref,mode,charge,method,amount,currency])).rows[0].result}
beforeAll(async()=>{
 db=new PGlite();
 await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
 CREATE SCHEMA auth; CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$SELECT current_setting('request.jwt.claim.role',true)$$;
 CREATE TABLE orders(id uuid PRIMARY KEY,payment_mode text,total_cents integer,currency text);
 CREATE TABLE payments(id uuid PRIMARY KEY,order_id uuid REFERENCES orders,provider text,provider_ref text,status text,amount_cents integer,currency text);
 GRANT USAGE ON SCHEMA public,auth TO service_role,authenticated,anon;`);
 await db.query("insert into orders values($1,'sandbox',3500,'MYR'),($2,'sandbox',3500,'MYR')",[o,o2]);
 await db.query("insert into payments values($1,$2,'hitpay','request-1','succeeded',3500,'MYR'),($3,$4,'hitpay','request-2','succeeded',3500,'MYR')",[p,o,p2,o2]);
 await db.exec(readFileSync("supabase/migrations/20261128221500_spec038_payment_instrument_evidence.sql","utf8"));
},60000);
afterAll(async()=>{await db?.close()});
it("enforces service-only recording, exact bindings, idempotency and no monetary changes",async()=>{
 await db.exec("set role authenticated; set request.jwt.claim.role='authenticated'");
 await expect(record()).rejects.toThrow(/permission denied/i);
 await expect(db.exec("select * from store_payment_instrument_evidence_v1")).rejects.toThrow(/permission denied/i);
 await db.exec("reset role; set role service_role; set request.jwt.claim.role='service_role'");
 expect(await record()).toBe(true);
 expect(await record()).toBe(true);
 expect(await record(o,"request-1","live")).toBe(false);
 expect(await record(o,"wrong-ref")).toBe(false);
 expect(await record(o,"request-1","sandbox","charge-2","card",1)).toBe(false);
 expect(await record(o,"request-1","sandbox","charge-2","card",3500,"USD")).toBe(false);
 expect(await record(o2,"request-2")).toBe(false);
 expect(await record(o,"request-1","sandbox","charge-3","unknown")).toBe(false);
 expect((await db.query("select payment_id,method_code from store_payment_instrument_evidence_v1")).rows).toEqual([{payment_id:p,method_code:"card"}]);
 await expect(db.exec("delete from store_payment_instrument_evidence_v1")).rejects.toThrow(/permission denied/i);
 await db.exec("reset role");
 expect((await db.query("select total_cents,payment_mode,currency from orders order by id")).rows).toEqual([{total_cents:3500,payment_mode:"sandbox",currency:"MYR"},{total_cents:3500,payment_mode:"sandbox",currency:"MYR"}]);
 expect((await db.query("select status,amount_cents from payments order by id")).rows).toEqual([{status:"succeeded",amount_cents:3500},{status:"succeeded",amount_cents:3500}]);
});
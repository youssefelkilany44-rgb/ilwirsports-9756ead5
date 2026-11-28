// @vitest-environment node
/** Spec036 R201: real disposable PostgreSQL one-use download ticket contract. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const SQL = readFileSync(
  "supabase/migrations/20261118084500_spec036_r201_one_use_download_tickets.sql", "utf8",
);
const ENT = "11111111-1111-4111-8111-111111111111";
const PRODUCT = "22222222-2222-4222-8222-222222222222";
const TICKET = "33333333-3333-4333-8333-333333333333";
const USER = "55555555-5555-4555-8555-555555555555";
const WRONG_USER = "66666666-6666-4666-8666-666666666666";
const OTHER = "44444444-4444-4444-8444-444444444444";
let db: PGlite;

async function redeem(id = TICKET) {
  const r = await db.query<{ value: {
    allowed: boolean; reason?: string; storage_path?: string; bytes?: number;
  } }>(
    "SELECT public.redeem_store_download_ticket($1::uuid) AS value", [id],
  );
  return r.rows[0].value;
}
async function seedTicket(id = TICKET) {
  await db.query(
    "INSERT INTO public.store_download_tickets(id,entitlement_id,storage_path,expires_at)" +
    "VALUES($1::uuid,$2::uuid,'digital/private/a.pdf',now()+interval '60 seconds')",
    [id, ENT],
  );
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(
    "CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;" +
    "CREATE TABLE public.product_entitlements (" +
    "id uuid PRIMARY KEY,product_id uuid NOT NULL,status text NOT NULL," +
    "user_id uuid,downloads_used integer NOT NULL DEFAULT 0);" +
    "CREATE TABLE public.products (id uuid PRIMARY KEY, download_limit integer NOT NULL);" +
    "CREATE TABLE public.product_download_events (entitlement_id uuid NOT NULL," +
    "user_id uuid,allowed boolean NOT NULL,reason text);" +
    "CREATE TABLE public.product_digital_assets (" +
    "product_id uuid NOT NULL,storage_path text NOT NULL,is_current boolean NOT NULL," +
    "filename text NOT NULL,mime text,bytes bigint,version integer NOT NULL DEFAULT 1);",
  );
  await db.exec(SQL);
  await db.exec(V2SQL);
});
beforeEach(async () => {
  await db.exec(
    "DELETE FROM public.store_download_tickets;" +
    "DELETE FROM public.product_digital_assets;" +
    "DELETE FROM public.product_download_events;" +
    "DELETE FROM public.product_entitlements;" +
    "DELETE FROM public.products;",
  );
  await db.query(
    "INSERT INTO public.product_entitlements(id,product_id,status,user_id,downloads_used)" +
    "VALUES ($1::uuid,$2::uuid,'active',$3::uuid,0)",
    [ENT, PRODUCT, USER],
  );
  await db.query(
    "INSERT INTO public.products(id,download_limit) VALUES($1::uuid,5)", [PRODUCT],
  );
  await db.query(
    "INSERT INTO public.product_digital_assets(product_id,storage_path,is_current,filename,mime,bytes)" +
    "VALUES($1::uuid,'digital/private/a.pdf',true,'A Guide.pdf','application/pdf',15)",
    [PRODUCT],
  );
});
afterAll(async () => { await db.close(); });

describe("R201 storage ticket, expiry, current entitlement, one-use", () => {
  it("grants one private asset exactly once, with no signed URL returned", async () => {
    await seedTicket();
    const first = await redeem();
    expect(first).toMatchObject({
      allowed: true, storage_path: "digital/private/a.pdf", bytes: 15,
    });
    expect(JSON.stringify(first)).not.toContain("signedUrl");
    expect(await redeem()).toMatchObject({ allowed: false, reason: "not_found" });
    const r = await db.query<{ consumed: number }>(
      "SELECT count(*)::integer AS consumed FROM public.store_download_tickets WHERE redeemed_at IS NOT NULL",
    );
    expect(r.rows[0].consumed).toBe(1);
  });

  it("two simultaneous redemptions cannot obtain the same ticket twice", async () => {
    await seedTicket();
    const claims = await Promise.all([redeem(), redeem()]);
    expect(claims.filter((r) => r.allowed)).toHaveLength(1);
    expect(claims.filter((r) => !r.allowed)).toHaveLength(1);
  });

  it("a refund/revocation after ticket issuance blocks redemption", async () => {
    await seedTicket();
    await db.query(
      "UPDATE public.product_entitlements SET status='revoked' WHERE id=$1::uuid", [ENT],
    );
    expect(await redeem()).toMatchObject({ allowed: false, reason: "revoked" });
    expect((await redeem()).allowed).toBe(false);
  });

  it("current asset rotation invalidates tickets for the previous version", async () => {
    await seedTicket();
    await db.query(
      "UPDATE public.product_digital_assets SET storage_path='digital/private/new.pdf' WHERE product_id=$1::uuid",
      [PRODUCT],
    );
    expect(await redeem()).toMatchObject({ allowed: false, reason: "asset_changed" });
  });

  it("expired tickets and guessed tokens cannot download", async () => {
    await db.query(
      "INSERT INTO public.store_download_tickets(id,entitlement_id,storage_path,created_at,expires_at)" +
      "VALUES($1::uuid,$2::uuid,'digital/private/a.pdf'," +
      "now()-interval '80 seconds',now()-interval '20 seconds')",
      [TICKET, ENT],
    );
    expect(await redeem()).toMatchObject({ allowed: false, reason: "not_found" });
    expect(await redeem(OTHER)).toMatchObject({ allowed: false, reason: "not_found" });
  });

  it("refuses unknown-size or >64MiB objects before server buffering", async () => {
    await seedTicket();
    await db.query(
      "UPDATE public.product_digital_assets SET bytes=67108865 WHERE product_id=$1::uuid",
      [PRODUCT],
    );
    expect(await redeem()).toMatchObject({ allowed: false, reason: "asset_too_large" });
    await db.query(
      "UPDATE public.product_digital_assets SET bytes=NULL WHERE product_id=$1::uuid",
      [PRODUCT],
    );
    await seedTicket(OTHER);
    expect(await redeem(OTHER)).toMatchObject({ allowed: false, reason: "asset_too_large" });
  });

  it("RLS is enabled; neither anon nor authenticated can read tickets or execute redemption", async () => {
    const r = await db.query<{
      rls: boolean; anon_read: boolean; user_read: boolean;
      anon_exec: boolean; user_exec: boolean; service_exec: boolean;
    }>(
      "SELECT (SELECT relrowsecurity FROM pg_class WHERE oid='public.store_download_tickets'::regclass) AS rls," +
      "has_table_privilege('anon','public.store_download_tickets','SELECT') AS anon_read," +
      "has_table_privilege('authenticated','public.store_download_tickets','SELECT') AS user_read," +
      "has_function_privilege('anon','public.redeem_store_download_ticket(uuid)','EXECUTE') AS anon_exec," +
      "has_function_privilege('authenticated','public.redeem_store_download_ticket(uuid)','EXECUTE') AS user_exec," +
      "has_function_privilege('service_role','public.redeem_store_download_ticket(uuid)','EXECUTE') AS service_exec",
    );
    expect(r.rows[0]).toMatchObject({
      rls: true, anon_read: false, user_read: false,
      anon_exec: false, user_exec: false, service_exec: true,
    });
    expect(SQL).not.toMatch(/TRUNCATE|DROP TABLE|DELETE FROM public.product_entitlements/);
  });
});


async function issue(id = TICKET, user = USER) {
  const r = await db.query<{ value: { allowed: boolean; reason?: string; expires_in?: number } }>(
    "SELECT public.issue_store_download_ticket($1::uuid,$2::uuid,$3::uuid) AS value",
    [id, ENT, user],
  );
  return r.rows[0].value;
}
async function countUsage() {
  const r = await db.query<{ n: number }>(
    "SELECT downloads_used AS n FROM public.product_entitlements WHERE id=$1::uuid",
    [ENT],
  );
  return r.rows[0].n;
}

describe("R201 transactional ticket issuance + download count + audit", () => {
  it("atomically reserves a private ticket, consumes once and writes an allowed audit row", async () => {
    expect(await issue()).toMatchObject({ allowed: true, expires_in: 60 });
    expect(await countUsage()).toBe(1);
    const slots = await db.query<{ n: number }>(
      "SELECT count(*)::integer n FROM public.store_download_tickets WHERE entitlement_id=$1::uuid",
      [ENT],
    );
    expect(slots.rows[0].n).toBe(1);
    const events = await db.query<{ n: number }>(
      "SELECT count(*)::integer n FROM public.product_download_events WHERE entitlement_id=$1::uuid AND allowed",
      [ENT],
    );
    expect(events.rows[0].n).toBe(1);
    expect((await redeem()).allowed).toBe(true);
    expect((await redeem()).allowed).toBe(false);
  });

  it("wrong owner, refund, limit or missing asset fail closed and preserve counters", async () => {
    expect(await issue(TICKET, WRONG_USER)).toMatchObject({
      allowed: false, reason: "not_found",
    });
    expect(await countUsage()).toBe(0);
    await db.query(
      "UPDATE public.product_entitlements SET status='revoked' WHERE id=$1::uuid", [ENT],
    );
    expect(await issue()).toMatchObject({ allowed: false, reason: "revoked" });
    expect(await countUsage()).toBe(0);

    await db.query(
      "UPDATE public.product_entitlements SET status='active',downloads_used=5 WHERE id=$1::uuid", [ENT],
    );
    expect(await issue()).toMatchObject({ allowed: false, reason: "limit_reached" });
    expect(await countUsage()).toBe(5);

    await db.query(
      "UPDATE public.product_entitlements SET downloads_used=0 WHERE id=$1::uuid", [ENT],
    );
    await db.query(
      "DELETE FROM public.product_digital_assets WHERE product_id=$1::uuid", [PRODUCT],
    );
    expect(await issue()).toMatchObject({ allowed: false, reason: "asset_missing" });
    expect(await countUsage()).toBe(0);
    const denied = await db.query<{ reason: string }>(
      "SELECT reason FROM public.product_download_events WHERE allowed=false",
    );
    expect(denied.rows.map((r) => r.reason)).toEqual(
      expect.arrayContaining(["not_owner", "revoked", "limit_reached", "asset_missing"]),
    );
  });

  it("concurrent signed-in issuer requests with limit one can issue at most one ticket", async () => {
    await db.query(
      "UPDATE public.products SET download_limit=1 WHERE id=$1::uuid", [PRODUCT],
    );
    const out = await Promise.all([issue(TICKET), issue(OTHER)]);
    expect(out.filter((r) => r.allowed)).toHaveLength(1);
    expect(out.filter((r) => !r.allowed)).toHaveLength(1);
    expect(await countUsage()).toBe(1);
  });

  it("unique ticket collision rolls back transaction instead of consuming another download", async () => {
    expect((await issue()).allowed).toBe(true);
    await expect(issue(TICKET)).rejects.toThrow();
    expect(await countUsage()).toBe(1);
  });

  it("client roles cannot issue tickets by RPC; only service role may execute", async () => {
    const { rows } = await db.query<{
      anonymous: boolean; user_role: boolean; service_role: boolean;
    }>(
      "SELECT " +
      "has_function_privilege('anon','public.issue_store_download_ticket(uuid,uuid,uuid)','EXECUTE') anonymous," +
      "has_function_privilege('authenticated','public.issue_store_download_ticket(uuid,uuid,uuid)','EXECUTE') user_role," +
      "has_function_privilege('service_role','public.issue_store_download_ticket(uuid,uuid,uuid)','EXECUTE') service_role",
    );
    expect(rows[0]).toMatchObject({
      anonymous: false, user_role: false, service_role: true,
    });
  });
});

const V2SQL = readFileSync("supabase/migrations/20261128212500_spec028_deferred_digital_delivery.sql","utf8");
const COMMIT="77777777-7777-4777-8777-777777777777";
const OTHER_COMMIT="88888888-8888-4888-8888-888888888888";
async function issueV2(id=TICKET,user=USER) {
  const result=await db.query<{value:any}>("SELECT public.issue_store_download_ticket_v2($1::uuid,$2::uuid,$3::uuid) AS value",[id,ENT,user]);
  return result.rows[0].value;
}
async function authorizeV2(id=TICKET,nonce:string|null=null,grant:any=null) {
  const result=await db.query<{value:any}>("SELECT public.authorize_store_download_ticket_v2($1::uuid,$2::uuid,$3::jsonb) AS value",[id,nonce,grant===null?null:JSON.stringify(grant)]);
  return result.rows[0].value;
}
describe("R122 deferred consumption protocol (real PostgreSQL)",()=>{
  it("issues and prepares without consuming; only an actual finalization counts and audits",async()=>{
    expect(await issueV2()).toMatchObject({allowed:true,expires_in:60});
    expect(await countUsage()).toBe(0);
    const grant=await authorizeV2();
    expect(grant).toMatchObject({allowed:true,version:1,bytes:15});
    expect(await countUsage()).toBe(0);
    expect((await redeem()).allowed).toBe(false); // old app cannot redeem deferred ticket
    expect(await authorizeV2(TICKET,COMMIT,grant)).toEqual(grant);
    expect(await countUsage()).toBe(1);
    expect(await authorizeV2(TICKET,COMMIT,grant)).toEqual(grant); // exact lost reply recovery
    expect((await authorizeV2(TICKET,OTHER_COMMIT,grant)).allowed).toBe(false);
    expect((await authorizeV2()).allowed).toBe(false);
    expect(await countUsage()).toBe(1);
    const {rows}=await db.query<{n:number}>("SELECT count(*)::integer n FROM public.product_download_events WHERE allowed");
    expect(rows[0].n).toBe(1);
  });
  it("unredeemed, expired and missing-byte preparation do not spend allowance",async()=>{
    await issueV2();
    expect((await authorizeV2()).allowed).toBe(true);
    expect(await countUsage()).toBe(0);
    await db.exec("UPDATE public.store_download_tickets SET created_at=now()-interval '80 seconds',expires_at=now()-interval '20 seconds'");
    expect((await authorizeV2()).allowed).toBe(false);
    expect(await countUsage()).toBe(0);
    await db.exec("UPDATE public.product_digital_assets SET bytes=0");
    expect(await issueV2(OTHER)).toMatchObject({allowed:false,reason:"asset_missing"});
    expect(await countUsage()).toBe(0);
  });
  it("rechecks asset metadata and version before finalization",async()=>{
    await issueV2();
    const grant=await authorizeV2();
    await db.exec("UPDATE public.product_digital_assets SET bytes=16");
    expect(await authorizeV2(TICKET,COMMIT,grant)).toMatchObject({allowed:false,reason:"asset_changed"});
    expect(await countUsage()).toBe(0);
    await db.exec("UPDATE public.product_digital_assets SET version=2");
    expect(await authorizeV2()).toMatchObject({allowed:false,reason:"asset_changed"});
    expect(await countUsage()).toBe(0);
  });
  it("wrong owner, changed owner and revocation do not grant",async()=>{
    expect(await issueV2(TICKET,WRONG_USER)).toMatchObject({allowed:false,reason:"not_found"});
    await issueV2();
    const grant=await authorizeV2();
    await db.query("UPDATE public.product_entitlements SET user_id=$1::uuid",[WRONG_USER]);
    expect(await authorizeV2(TICKET,COMMIT,grant)).toMatchObject({allowed:false,reason:"revoked"});
    await db.query("UPDATE public.product_entitlements SET user_id=$1::uuid,status='revoked'",[USER]);
    expect(await authorizeV2()).toMatchObject({allowed:false,reason:"revoked"});
    expect(await countUsage()).toBe(0);
  });
  it("two concurrent finalizations of distinct tickets at limit one cannot overspend",async()=>{
    await db.exec("UPDATE public.products SET download_limit=1");
    await issueV2();await issueV2(OTHER);
    const first=await authorizeV2(), second=await authorizeV2(OTHER);
    const out=await Promise.all([authorizeV2(TICKET,COMMIT,first),authorizeV2(OTHER,OTHER_COMMIT,second)]);
    expect(out.filter(x=>x.allowed)).toHaveLength(1);
    expect(out.filter(x=>!x.allowed)).toHaveLength(1);
    expect(await countUsage()).toBe(1);
  });
  it("two different commit nonces cannot finalize one ticket twice",async()=>{
    await issueV2();
    const grant=await authorizeV2();
    const out=await Promise.all([authorizeV2(TICKET,COMMIT,grant),authorizeV2(TICKET,OTHER_COMMIT,grant)]);
    expect(out.filter(x=>x.allowed)).toHaveLength(1);
    expect(await countUsage()).toBe(1);
  });
  it("bounds pending tickets and does not charge for refusing issuance",async()=>{
    for(let i=1;i<=8;i++) expect((await issueV2("99999999-9999-4999-8999-"+String(i).padStart(12,"0"))).allowed).toBe(true);
    expect(await issueV2()).toMatchObject({allowed:false,reason:"delivery_unavailable"});
    expect(await countUsage()).toBe(0);
  });
  it("legacy issue and redeem remain compatible; V2 explicitly distinguishes legacy",async()=>{
    await issue();
    expect(await countUsage()).toBe(1);
    expect(await authorizeV2()).toMatchObject({allowed:false,reason:"legacy_ticket"});
    expect((await redeem()).allowed).toBe(true);
    expect(await countUsage()).toBe(1);
  });
  it("both V2 RPCs remain service-only",async()=>{
    for(const name of ["public.issue_store_download_ticket_v2(uuid,uuid,uuid)","public.authorize_store_download_ticket_v2(uuid,uuid,jsonb)"]){
      const {rows}=await db.query<{anon_ok:boolean;user_ok:boolean;service_ok:boolean}>("SELECT has_function_privilege('anon',$1,'EXECUTE') anon_ok, has_function_privilege('authenticated',$1,'EXECUTE') user_ok, has_function_privilege('service_role',$1,'EXECUTE') service_ok",[name]);
      expect(rows[0]).toEqual({anon_ok:false,user_ok:false,service_ok:true});
    }
  });
});

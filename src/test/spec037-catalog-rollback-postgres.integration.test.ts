/**
 * Spec037 A03: real PostgreSQL 17.6 two-session catalog rollback/stock proof.
 * Refuses ALL non-disposable databases. No public schema, customer, stock,
 * provider or production changes. Runs exact forward SQL in a private schema.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postgres from "postgres";
import { beforeAll, afterAll, describe, expect, it } from "vitest";
const URL = process.env.SPEC037_AGENT1_TEST_DATABASE_URL;
const ENABLED = Boolean(URL && process.env.SPEC037_AGENT1_TEST_ALLOW_DISPOSABLE==="YES");
const SCHEMA = "spec037_a1_catalog_isolation";
const product="11111111-1111-4111-8111-111111111111";
const variant="22222222-2222-4222-8222-222222222222";
const other="33333333-3333-4333-8333-333333333333";
const unrelatedProduct="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const unrelatedVariant="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const version="44444444-4444-4444-8444-444444444444";
const actor="55555555-5555-4555-8555-555555555555";
function signal() { let wake!:()=>void; const promise=new Promise<void>((r)=>{wake=r}); return {promise,wake:()=>wake()}; }
describe.skipIf(!ENABLED)("Spec037 A03 real PG17 concurrent stock and catalog rollback",()=>{
  let admin:ReturnType<typeof postgres>;
  let reader:ReturnType<typeof postgres>;
  let writer:ReturnType<typeof postgres>;
  let ownsSchema=false, ownsAuth=false;
  const roles=["anon","authenticated","service_role"];
  async function callRollback() {
    return reader.unsafe("SELECT "+SCHEMA+".rollback_store_version($1::uuid) AS result",[version]);
  }
  async function liveVariant() {
    return (await admin.unsafe("SELECT stock,reserved,price_cents,size FROM "+SCHEMA+".product_variants WHERE id=$1",[variant]))[0];
  }
  beforeAll(async ()=>{
    if (!URL) throw Error("Missing disposable PG URL");
    const u=new globalThis.URL(URL);
    if (u.hostname!=="127.0.0.1"||u.port!=="55437"||
        u.pathname!=="/ilwir_spec037_agent1_disposable")
      throw Error("Refusing non-disposable PostgreSQL connection");
    admin=postgres(URL,{max:1,prepare:false});
    reader=postgres(URL,{max:1,prepare:false});
    writer=postgres(URL,{max:1,prepare:false});
    if ((await admin.unsafe("SELECT current_database() AS db"))[0].db!=="ilwir_spec037_agent1_disposable")
      throw Error("Wrong disposable database");
    if ((await admin.unsafe("SELECT to_regnamespace($1)::text AS name",[SCHEMA]))[0].name)
      throw Error("Refusing existing disposable schema");
    if ((await admin.unsafe("SELECT to_regnamespace('auth')::text AS name"))[0].name)
      throw Error("Refusing pre-existing auth schema");
    if ((await admin.unsafe("SELECT rolname FROM pg_roles WHERE rolname = ANY($1::text[])",[roles])).length)
      throw Error("Refusing pre-existing roles");
    await admin.unsafe("CREATE SCHEMA "+SCHEMA); ownsSchema=true;
    const ddl=readFileSync(resolve(process.cwd(),"src/test/fixtures/spec037-catalog-rollback-schema.sql"),"utf8");
    await admin.unsafe(ddl.replaceAll("public.",SCHEMA+"."));
    ownsAuth=true;
    await admin.unsafe("CREATE FUNCTION "+SCHEMA+".rollback_store_version(uuid) RETURNS jsonb LANGUAGE sql AS $$ SELECT '{}'::jsonb $$");
    await admin.unsafe("REVOKE ALL ON FUNCTION "+SCHEMA+".rollback_store_version(uuid) FROM PUBLIC, anon, authenticated");
    await admin.unsafe("GRANT EXECUTE ON FUNCTION "+SCHEMA+".rollback_store_version(uuid) TO service_role");
    await admin.unsafe("GRANT USAGE ON SCHEMA "+SCHEMA+" TO anon,authenticated,service_role");
    const migration=readFileSync(resolve(process.cwd(),
      "supabase/migrations/20261124030000_spec037_catalog_rollback_inventory_guard.sql"),"utf8");
    await admin.unsafe(migration.replaceAll("public.",SCHEMA+"."));
    await admin.unsafe("INSERT INTO "+SCHEMA+".products(id,slug,title,price_cents,currency,status,is_active,preorder,sort,metadata) VALUES($1,'kit','Current title',9500,'MYR','published',true,false,0,'{}')",[product]);
    await admin.unsafe("INSERT INTO "+SCHEMA+".product_variants(id,product_id,sku,size,color,stock,reserved,price_cents,sort) VALUES($1,$2,'KIT-M','L','Black',3,2,9500,3)",[variant,product]);
    await admin.unsafe("INSERT INTO "+SCHEMA+".products(id,slug,title,price_cents,currency,status,is_active,preorder,sort,metadata) VALUES($1,'other-kit','Other Kit',5500,'MYR','published',true,false,0,'{}')",[unrelatedProduct]);
    await admin.unsafe("INSERT INTO "+SCHEMA+".product_variants(id,product_id,sku,stock,reserved,price_cents) VALUES($1,$2,'OTHER-SKU',10,1,5500)",[unrelatedVariant,unrelatedProduct]);
    await admin.unsafe("INSERT INTO "+SCHEMA+".store_versions(id,snapshot) VALUES($1,($2::text)::jsonb)",[version,
      JSON.stringify({products:[{id:product,slug:"kit",title:"Old title",price_cents:7900,
        currency:"MYR",status:"published",is_active:true,preorder:false,sort:0,metadata:{}}],
        variants:[{id:variant,product_id:product,sku:"KIT-M",size:"M",color:"Black",
          stock:900,reserved:0,price_cents:5000,sort:1}],images:[],collections:[],sections:[]})]);
    await admin.unsafe("INSERT INTO "+SCHEMA+".store_deployment(id,active_version_id) VALUES(true,NULL)");
    await reader.unsafe("SET spec037.actor='"+actor+"'");
    await reader.unsafe("SET spec037.staff='yes'");
  },60000);
  afterAll(async()=>{
    try {
      if (ownsSchema&&admin) await admin.unsafe("DROP SCHEMA "+SCHEMA+" CASCADE");
      if (ownsAuth&&admin) await admin.unsafe("DROP SCHEMA auth CASCADE");
      if (ownsAuth&&admin) for (const role of roles.slice().reverse()) await admin.unsafe("DROP ROLE "+role);
    } finally {
      await Promise.all([writer,reader,admin].filter(Boolean).map(x=>x.end({timeout:3})));
    }
  });
  it("has an exact nonempty historical version payload in the private database", async()=>{
    const q=await admin.unsafe("SELECT jsonb_array_length(snapshot->'products') AS product_count, " +
      "jsonb_array_length(snapshot->'variants') AS variant_count, " +
      "snapshot->'products'->0->>'id' AS first_id FROM "+SCHEMA+".store_versions WHERE id=$1",[version]);
    expect(q[0]).toMatchObject({product_count:1,variant_count:1,first_id:product});
  });
  it("preserves the target service-role-only function ACL",async()=>{
    const fn=SCHEMA+".rollback_store_version(uuid)";
    const a=await admin.unsafe("SELECT has_function_privilege('anon',$1,'EXECUTE') AS guest, "+
      "has_function_privilege('authenticated',$1,'EXECUTE') AS customer, "+
      "has_function_privilege('service_role',$1,'EXECUTE') AS staff",[fn]);
    expect(a[0]).toMatchObject({guest:false,customer:false,staff:true});
  });
  it("fails fast during an uncommitted stock reservation; retry preserves committed units",async()=>{
    const held=signal(), release=signal();
    const job=writer.begin(async tx=>{
      await tx.unsafe("UPDATE "+SCHEMA+".product_variants SET stock=stock-2,reserved=reserved+1 WHERE id=$1",[variant]);
      held.wake(); await release.promise;
    });
    try {
      await Promise.race([held.promise,job]);
      await expect(callRollback()).rejects.toThrow("CATALOG_ROLLBACK_STOCK_BUSY_RETRY");
      expect((await admin.unsafe("SELECT title FROM "+SCHEMA+".products WHERE id=$1",[product]))[0].title)
        .toBe("Current title");
    } finally { release.wake(); }
    await job;
    expect(await liveVariant()).toMatchObject({stock:1,reserved:3,price_cents:9500});
    const success=await callRollback();
    expect(success[0].result).toMatchObject({ok:true,inventory_preserved:true,variant_set_checked:true});
    expect(await liveVariant()).toMatchObject({stock:1,reserved:3,price_cents:5000,size:"M"});
  },45000);
  it("never blocks inventory writes for an unrelated product during a held editorial rollback",async()=>{
    const entered=signal(), release=signal();
    const job=reader.begin(async tx=>{
      const data=await tx.unsafe("SELECT "+SCHEMA+".rollback_store_version($1::uuid) AS result",[version]);
      expect(data[0].result).toMatchObject({ok:true,inventory_preserved:true});
      entered.wake();
      await release.promise;
    });
    try {
      await Promise.race([entered.promise,job]);
      // A global SHARE ROW EXCLUSIVE product_variants lock would time out;
      // product-scoped FK parent/variant NOWAIT locks must allow this update.
      await writer.unsafe("SET lock_timeout='750ms'");
      await writer.unsafe("UPDATE "+SCHEMA+".product_variants SET stock=stock-1 WHERE id=$1",[unrelatedVariant]);
      const rows=await admin.unsafe("SELECT stock,reserved FROM "+SCHEMA+".product_variants WHERE id=$1",[unrelatedVariant]);
      expect(rows[0]).toMatchObject({stock:9,reserved:1});
    } finally {
      release.wake();
      await writer.unsafe("RESET lock_timeout").catch(()=>undefined);
    }
    await job;
  },45000);

  it("rejects newly added SKUs even when insertion races rollback",async()=>{
    const held=signal(), release=signal();
    const job=writer.begin(async tx=>{
      await tx.unsafe("INSERT INTO "+SCHEMA+".product_variants(id,product_id,sku,stock,reserved) VALUES($1,$2,'KIT-NEW',8,0)",[other,product]);
      held.wake(); await release.promise;
    });
    try {
      await Promise.race([held.promise,job]);
      await expect(callRollback()).rejects.toThrow("CATALOG_ROLLBACK_STOCK_BUSY_RETRY");
    } finally { release.wake(); }
    await job;
    await expect(callRollback()).rejects.toThrow("CATALOG_ROLLBACK_VARIANT_SET_CHANGED");
    expect(await liveVariant()).toMatchObject({stock:1,reserved:3});
    expect((await admin.unsafe("SELECT stock FROM "+SCHEMA+".product_variants WHERE id=$1",[other]))[0].stock).toBe(8);
  },45000);

  it("strips a racing grant before commit and preserves only service-role execution",async()=>{
    const sql=readFileSync(resolve(process.cwd(),
      "supabase/migrations/20261124030000_spec037_catalog_rollback_inventory_guard.sql"),"utf8")
      .replaceAll("public.",SCHEMA+".");
    const cut=sql.indexOf("CREATE OR REPLACE FUNCTION "+SCHEMA+".rollback_store_version");
    expect(cut).toBeGreaterThan(0);
    // Pause the real migration after its precheck, while its transaction is
    // still open. An independent privileged connection grants authenticated
    // EXECUTE before the replacement; the second post-DDL check must fail.
    await admin.unsafe(sql.slice(0,cut));
    await writer.unsafe("GRANT EXECUTE ON FUNCTION "+SCHEMA+".rollback_store_version(uuid) TO authenticated");
    // Explicit REVOKE after function replacement strips the racing grant;
    // post-DDL ACL assertion guarantees it is not silently inherited.
    await admin.unsafe(sql.slice(cut));
    const acl=await admin.unsafe("SELECT has_function_privilege('authenticated',$1,'EXECUTE') AS customer, "+
      "has_function_privilege('service_role',$1,'EXECUTE') AS privileged",
      [SCHEMA+".rollback_store_version(uuid)"]);
    expect(acl[0]).toMatchObject({customer:false,privileged:true});
  },45000);

  it("runs the staff-only bridge with audited caller and never exposes rollback to customer roles",async()=>{
    const adminActor=actor;
    const managerActor="66666666-6666-4666-8666-666666666666";
    const script=readFileSync(resolve(process.cwd(),
      "supabase/migrations/20261124050000_spec037_staff_catalog_rollback_bridge.sql"),"utf8")
      .replaceAll("public.",SCHEMA+".");
    await admin.unsafe(script);
    await admin.unsafe("INSERT INTO "+SCHEMA+".user_roles(user_id,role) VALUES($1,'admin'),($2,'store_manager')",
      [adminActor,managerActor]);
    // Remove only the disposable test's extra SKU. Other test scenarios
    // already confirmed an added SKU blocks a catalog rollback.
    await admin.unsafe("DELETE FROM "+SCHEMA+".product_variants WHERE id=$1",[other]);
    await reader.unsafe("SET spec037.actor=''");
    // Not a fake JWT-only test: change the actual SQL execution role in
    // a single transaction. Check that a previous nonempty JWT subject is
    // restored BEFORE transaction end, and the audit stores the real actor.
    await reader.begin(async tx=>{
      await tx.unsafe("SET LOCAL ROLE service_role");
      await tx.unsafe("SET LOCAL request.jwt.claim.role='service_role'");
      await tx.unsafe("SET LOCAL request.jwt.claim.sub='"+managerActor+"'");
      const result=await tx.unsafe(
        "SELECT "+SCHEMA+".rollback_store_version_as_staff($1::uuid,$2::uuid) AS result",
        [version,adminActor]);
      expect(result[0].result).toMatchObject({ok:true,inventory_preserved:true,
        variant_set_checked:true,active_version_id:version});
      const restored=await tx.unsafe("SELECT current_setting('request.jwt.claim.sub',true) AS subject");
      expect(restored[0].subject).toBe(managerActor);
    });
    const a=await admin.unsafe("SELECT actor FROM "+SCHEMA+
      ".store_audit_log WHERE action='rollback' ORDER BY created_at DESC LIMIT 1");
    expect(a[0]).toMatchObject({actor:adminActor});
    expect(await liveVariant()).toMatchObject({stock:1,reserved:3,price_cents:5000});
    const acl=await admin.unsafe("SELECT has_function_privilege('anon',$1,'EXECUTE') AS guest, "+
      "has_function_privilege('authenticated',$1,'EXECUTE') AS customer, "+
      "has_function_privilege('service_role',$1,'EXECUTE') AS privileged",
      [SCHEMA+".rollback_store_version_as_staff(uuid,uuid)"]);
    expect(acl[0]).toMatchObject({guest:false,customer:false,privileged:true});
    await reader.unsafe("SET ROLE service_role");
    await reader.unsafe("SET request.jwt.claim.role='service_role'");
    try {
      await expect(reader.unsafe(
        "SELECT "+SCHEMA+".rollback_store_version_as_staff($1::uuid,$2::uuid)",
        [version,managerActor])).rejects.toThrow("CATALOG_ROLLBACK_ACTOR_NOT_ADMIN");
    } finally { await reader.unsafe("RESET ROLE"); }

    // A spoofed service-role JWT claim NEVER overrides PostgreSQL ACLs.
    await reader.unsafe("SET ROLE authenticated");
    await reader.unsafe("SET request.jwt.claim.role='service_role'");
    try {
      await expect(reader.unsafe(
        "SELECT "+SCHEMA+".rollback_store_version_as_staff($1::uuid,$2::uuid)",
        [version,adminActor])).rejects.toThrow(/permission denied/);
    } finally { await reader.unsafe("RESET ROLE"); }
  },45000);
});

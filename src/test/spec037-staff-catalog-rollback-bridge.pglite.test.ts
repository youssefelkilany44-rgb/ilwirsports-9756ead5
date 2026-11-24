/** Spec037 A03: service-role-only rollback bridge, exact SQL in disposable PGlite. */
import { beforeEach, afterEach, describe, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const actor="55555555-5555-4555-8555-555555555555";
const guest="66666666-6666-4666-8666-666666666666";
const product="11111111-1111-4111-8111-111111111111";
const variant="22222222-2222-4222-8222-222222222222";
const version="44444444-4444-4444-8444-444444444444";
const source=(path:string)=>readFileSync(resolve(process.cwd(),path),"utf8");
const migration="supabase/migrations/20261124050000_spec037_staff_catalog_rollback_bridge.sql";
let pg:PGlite;

async function callBridge(userId=actor) {
  return pg.query<{ result: {ok:boolean;inventory_preserved:boolean;active_version_id:string} }>(
    "SELECT public.rollback_store_version_as_staff($1::uuid,$2::uuid) AS result",[version,userId]);
}
describe("Spec037 A03 service-role-only, staff-attributed catalog rollback",()=>{
  beforeEach(async()=>{
    pg=new PGlite();
    await pg.exec(source("src/test/fixtures/spec037-catalog-rollback-schema.sql"));
    await pg.exec(`
      CREATE FUNCTION public.rollback_store_version(uuid) RETURNS jsonb
        LANGUAGE sql AS $$ SELECT '{}'::jsonb $$;
      REVOKE ALL ON FUNCTION public.rollback_store_version(uuid)
        FROM PUBLIC,anon,authenticated;
      GRANT EXECUTE ON FUNCTION public.rollback_store_version(uuid) TO service_role;
    `);
    await pg.exec(source("supabase/migrations/20261124030000_spec037_catalog_rollback_inventory_guard.sql"));
    await pg.query("INSERT INTO public.products(id,slug,title,price_cents,currency,status,is_active,metadata) VALUES($1,'kit','Current',9500,'MYR','published',true,'{}')",[product]);
    await pg.query("INSERT INTO public.product_variants(id,product_id,sku,stock,reserved,price_cents) VALUES($1,$2,'KIT-M',3,2,9500)",[variant,product]);
    const snapshot={products:[{id:product,slug:"kit",title:"Old",price_cents:7900,currency:"MYR",status:"published",is_active:true,metadata:{}}],
      variants:[{id:variant,product_id:product,sku:"KIT-M",stock:900,reserved:0,price_cents:5000,sort:1}],
      images:[],collections:[],sections:[]};
    await pg.query("INSERT INTO public.store_versions(id,snapshot) VALUES($1,$2::jsonb)",[version,JSON.stringify(snapshot)]);
    await pg.exec("INSERT INTO public.store_deployment(id,active_version_id) VALUES(true,NULL)");
    await pg.query("INSERT INTO public.user_roles(user_id,role) VALUES($1,'admin'),($2,'store_manager')",[actor,guest]);
    // Database actor is absent: service-key access must inject only the
    // VERIFIED admin caller via the protected service-role RPC.
    await pg.exec("SET spec037.actor=''; SET spec037.staff='yes'; SET request.jwt.claim.role='service_role'");
  },60000);
  afterEach(async()=>{await pg?.close()});

  it("executes staff rollback as verified admin and preserves the true audit actor",async()=>{
    const ddl=source(migration);
    expect(ddl).toMatch(/REVOKE ALL ON FUNCTION public\.rollback_store_version_as_staff/);
    await pg.exec(ddl);
    const r=await callBridge();
    expect(r.rows[0].result).toMatchObject({ok:true,inventory_preserved:true,active_version_id:version});
    const saved=await pg.query<{stock:number;reserved:number;price_cents:number}>(
      "SELECT stock,reserved,price_cents FROM public.product_variants WHERE id=$1",[variant]);
    expect(saved.rows[0]).toMatchObject({stock:3,reserved:2,price_cents:5000});
    const aud=await pg.query<{actor:string}>("SELECT actor FROM public.store_audit_log WHERE action='rollback'");
    expect(aud.rows[0].actor).toBe(actor);
    const ctx=await pg.query<{after:string|null}>("SELECT nullif(current_setting('request.jwt.claim.sub',true),'') AS after");
    expect(ctx.rows[0].after).toBeNull();
  });

  it("rolls back a predecessor data mutation on malformed string-boolean receipt",async()=>{
    await pg.exec(source(migration));
    await pg.exec(`
      CREATE OR REPLACE FUNCTION public.rollback_store_version(_version_id uuid)
      RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
      BEGIN
        UPDATE public.products SET title='Corrupted' WHERE id='11111111-1111-4111-8111-111111111111';
        RETURN jsonb_build_object(
          'ok','true','restored','true','inventory_preserved','true',
          'variant_set_checked','true','active_version_id',_version_id::text
        );
      END
      $$;
    `);
    await expect(callBridge()).rejects.toThrow(/CATALOG_ROLLBACK_RECEIPT_INCOMPLETE/);
    expect((await pg.query("SELECT title FROM public.products WHERE id=$1",[product])).rows[0])
      .toMatchObject({title:"Current"});
  });
  it("rejects a manager even when is_staff returns true",async()=>{
    await pg.exec(source(migration));
    await expect(callBridge(guest)).rejects.toThrow(/CATALOG_ROLLBACK_ACTOR_NOT_ADMIN/);
    expect((await pg.query("SELECT COUNT(*)::int AS n FROM public.store_audit_log")).rows[0]).toMatchObject({n:0});
  });

  it("denies an authenticated/anonymous role and does not broaden function EXECUTE grants",async()=>{
    await pg.exec(source(migration));
    const q=await pg.query<{anon:boolean;customer:boolean;service:boolean}>(
      "SELECT has_function_privilege('anon','public.rollback_store_version_as_staff(uuid,uuid)','EXECUTE') AS anon, "+
      "has_function_privilege('authenticated','public.rollback_store_version_as_staff(uuid,uuid)','EXECUTE') AS customer, "+
      "has_function_privilege('service_role','public.rollback_store_version_as_staff(uuid,uuid)','EXECUTE') AS service");
    expect(q.rows[0]).toEqual({anon:false,customer:false,service:true});
    await pg.exec("SET request.jwt.claim.role='authenticated'");
    await expect(callBridge()).rejects.toThrow(/CATALOG_ROLLBACK_SERVICE_ROLE_REQUIRED/);
  });

  it("does not permit a missing user ID or spoofed role and does not change stock",async()=>{
    await pg.exec(source(migration));
    await expect(callBridge("00000000-0000-0000-0000-000000000000")).rejects.toThrow(/CATALOG_ROLLBACK_ACTOR_NOT_ADMIN/);
    const q=await pg.query<{stock:number;reserved:number}>("SELECT stock,reserved FROM public.product_variants WHERE id=$1",[variant]);
    expect(q.rows[0]).toMatchObject({stock:3,reserved:2});
  });
});

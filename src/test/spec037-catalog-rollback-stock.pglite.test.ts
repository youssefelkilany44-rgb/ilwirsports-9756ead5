/** Spec037 A03: exact forward migration, disposable PostgreSQL with no live writes. */
import { beforeEach, afterEach, describe, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const product = "11111111-1111-4111-8111-111111111111";
const variant = "22222222-2222-4222-8222-222222222222";
const otherVariant = "33333333-3333-4333-8333-333333333333";
const version = "44444444-4444-4444-8444-444444444444";
const user = "55555555-5555-4555-8555-555555555555";
const migrationFile = resolve(process.cwd(),
  "supabase/migrations/20261124030000_spec037_catalog_rollback_inventory_guard.sql");
let pg: PGlite;

function oldVersion(variants: unknown[] = [{
  id: variant, product_id: product, sku: "KIT-M", size: "M", color: "Black",
  stock: 900, reserved: 0, price_cents: 5000, sort: 1,
}]) {
  return {
    products: [{ id: product, slug: "kit", title: "Old title", price_cents: 7900,
      currency: "MYR", status: "published", is_active: true, preorder: false,
      sort: 0, metadata: {}, }],
    variants, images: [], collections: [], sections: [],
  };
}
async function getVariant() {
  return (await pg.query<{stock:number;reserved:number;price_cents:number;size:string}>(
    "SELECT stock,reserved,price_cents,size FROM public.product_variants WHERE id=$1",[variant])).rows[0];
}
async function rollback() {
  return pg.query<{ result: any }>("SELECT public.rollback_store_version($1) AS result", [version]);
}

describe("Spec037 A03 real SQL editorial rollback never rewrites inventory", () => {
  beforeEach(async () => {
    pg = new PGlite();
    await pg.exec(readFileSync(resolve(process.cwd(),
      "src/test/fixtures/spec037-catalog-rollback-schema.sql"), "utf8"));
    // Production ACL preflight: postgres owner + service_role only. CREATE OR
    // REPLACE must never implicitly grant browser roles execution.
    await pg.exec(`
      CREATE FUNCTION public.rollback_store_version(uuid) RETURNS jsonb
      LANGUAGE sql AS $$ SELECT '{}'::jsonb $$;
      REVOKE ALL ON FUNCTION public.rollback_store_version(uuid)
        FROM PUBLIC, anon, authenticated;
      GRANT EXECUTE ON FUNCTION public.rollback_store_version(uuid) TO service_role;
    `);
    await pg.query("INSERT INTO public.products(id,slug,title,price_cents,currency,status,is_active,preorder,sort,metadata) VALUES($1,'kit','Current title',9500,'MYR','published',true,false,0,'{}')",[product]);
    await pg.query("INSERT INTO public.product_variants(id,product_id,sku,size,color,stock,reserved,price_cents,sort) VALUES($1,$2,'KIT-M','L','Black',3,2,9500,3)",[variant,product]);
    await pg.query("INSERT INTO public.store_versions(id,snapshot) VALUES($1,$2::jsonb)",[version,JSON.stringify(oldVersion())]);
    await pg.exec("INSERT INTO public.store_deployment(id,active_version_id) VALUES(true,NULL)");
    await pg.exec("SET spec037.actor='" + user + "'; SET spec037.staff='yes';");
  }, 60000);
  afterEach(async () => { await pg?.close(); });

  it("reproduces a reviewed exact forward SQL implementation (no delete/reinsert variants)", async () => {
    const sql = readFileSync(migrationFile,"utf8");
    expect(sql).not.toMatch(/DELETE FROM public\.product_variants/i);
    expect(sql).not.toMatch(/SET\s+stock\s*=/i);
    expect(sql).not.toMatch(/SET\s+reserved\s*=/i);
    await pg.exec(sql);
    const result = await rollback();
    expect(result.rows[0].result).toMatchObject({ ok:true, inventory_preserved:true });
    expect(await getVariant()).toEqual({ stock:3, reserved:2, price_cents:5000, size:"M" });
    expect((await pg.query("SELECT title FROM public.products")).rows[0]).toMatchObject({title:"Old title"});
  });

  it("blocks an old snapshot when a new SKU exists without altering a live stock row", async () => {
    await pg.exec(readFileSync(migrationFile,"utf8"));
    await pg.query("INSERT INTO public.product_variants(id,product_id,sku,stock,reserved) VALUES($1,$2,'KIT-NEW',8,1)",[otherVariant,product]);
    await expect(rollback()).rejects.toThrow(/CATALOG_ROLLBACK_VARIANT_SET_CHANGED/);
    expect(await getVariant()).toMatchObject({stock:3,reserved:2,price_cents:9500});
    expect((await pg.query("SELECT title FROM public.products")).rows[0]).toMatchObject({title:"Current title"});
  });

  it("blocks a deleted historical variant without recreating phantom stock", async () => {
    await pg.exec(readFileSync(migrationFile,"utf8"));
    await pg.query("DELETE FROM public.product_variants WHERE id=$1",[variant]);
    await expect(rollback()).rejects.toThrow(/CATALOG_ROLLBACK_VARIANT_SET_CHANGED/);
    expect((await pg.query("SELECT COUNT(*)::int AS n FROM public.product_variants")).rows[0]).toMatchObject({n:0});
  });

  it("fails closed when the staff helper returns SQL NULL instead of true", async () => {
    await pg.exec(readFileSync(migrationFile,"utf8"));
    await pg.exec(`CREATE OR REPLACE FUNCTION public.is_staff(uuid) RETURNS boolean
      LANGUAGE sql AS $$ SELECT NULL::boolean $$`);
    await expect(rollback()).rejects.toThrow(/Admin access required/);
    expect(await getVariant()).toMatchObject({stock:3,reserved:2});
  });

  it("rejects incomplete historical snapshot sections rather than deleting images and archiving all collections", async () => {
    await pg.exec(readFileSync(migrationFile,"utf8"));
    await pg.query("UPDATE public.store_versions SET snapshot=snapshot-'images' WHERE id=$1",[version]);
    await expect(rollback()).rejects.toThrow(/CATALOG_ROLLBACK_INCOMPLETE_SNAPSHOT/);
    expect(await getVariant()).toMatchObject({price_cents:9500,stock:3,reserved:2});
  });

  it("rejects duplicate variant UUIDs with different textual spellings", async () => {
    await pg.exec(readFileSync(migrationFile,"utf8"));
    const source=oldVersion();
    const duplicate = { ...(source.variants[0] as Record<string, unknown>), id: variant.replaceAll("-", ""), price_cents:10 };
    source.variants.push(duplicate);
    await pg.query("UPDATE public.store_versions SET snapshot=$2::jsonb WHERE id=$1",[version,JSON.stringify(source)]);
    await expect(rollback()).rejects.toThrow(/CATALOG_ROLLBACK_VARIANT_SET_CHANGED/);
    expect(await getVariant()).toMatchObject({price_cents:9500});
  });

  it("refuses an inherited browser EXECUTE privilege rather than preserving ACL drift", async () => {
    await pg.exec("GRANT EXECUTE ON FUNCTION public.rollback_store_version(uuid) TO authenticated");
    await expect(pg.exec(readFileSync(migrationFile,"utf8"))).rejects.toThrow(/CATALOG_ROLLBACK_ACL_DRIFT_STOP/);
    // Migration contains BEGIN; its expected exception aborts the local
    // transaction, so explicitly ROLLBACK before verifying fixture state.
    await pg.exec("ROLLBACK");
    // Old stub stays unchanged; a failed migration must not mutate stock.
    expect(await getVariant()).toMatchObject({stock:3,reserved:2});
  });

  it("denies nonstaff caller and never modifies product or inventory", async () => {
    await pg.exec(readFileSync(migrationFile,"utf8"));
    await pg.exec("SET spec037.staff='no'");
    await expect(rollback()).rejects.toThrow(/Admin access required/);
    expect(await getVariant()).toMatchObject({stock:3,reserved:2,price_cents:9500});
  });
});

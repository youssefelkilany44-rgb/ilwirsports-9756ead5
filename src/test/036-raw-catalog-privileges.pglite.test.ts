import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, afterAll, describe, expect, it } from "vitest";

const migration = readFileSync(
  join(process.cwd(), "supabase/migrations/20261109033000_revoke_raw_catalog_column_reads.sql"),
  "utf8",
);
const TABLES = ["products", "product_variants", "product_images", "product_packages"];
const VIEW_NAMES = [
  "store_public_products", "store_public_product_variants",
  "store_public_product_images", "store_public_product_packages",
];
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role BYPASSRLS;
CREATE TABLE public.products (
 id uuid PRIMARY KEY, title text NOT NULL, price_cents integer,
 is_active boolean, internal_notes text
);
CREATE TABLE public.product_variants (
 id uuid PRIMARY KEY, product_id uuid, price_cents integer, stock integer
);
CREATE TABLE public.product_images (id uuid PRIMARY KEY, product_id uuid, url text);
CREATE TABLE public.product_packages (id uuid PRIMARY KEY, product_id uuid, title text);
INSERT INTO public.products VALUES
 ('11111111-1111-4111-8111-111111111111','Visible jersey',3500,true,'secret'),
 ('22222222-2222-4222-8222-222222222222','Unpublished',0,false,'secret');
INSERT INTO public.product_variants VALUES
 ('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111',3500,0);
INSERT INTO public.product_images VALUES
 ('44444444-4444-4444-8444-444444444444','11111111-1111-4111-8111-111111111111','https://example.com/kit.jpg');
INSERT INTO public.product_packages VALUES
 ('55555555-5555-4555-8555-555555555555','11111111-1111-4111-8111-111111111111','Signal Jersey');
CREATE VIEW public.store_public_products
 WITH (security_barrier = true) AS
 SELECT id,title,price_cents FROM public.products WHERE is_active=true;
CREATE VIEW public.store_public_product_variants
 WITH (security_barrier = true) AS
 SELECT v.id,v.price_cents,v.stock
 FROM public.product_variants v JOIN public.store_public_products p ON p.id=v.product_id;
CREATE VIEW public.store_public_product_images
 WITH (security_barrier = true) AS
 SELECT i.id,i.url FROM public.product_images i
 JOIN public.store_public_products p ON p.id=i.product_id;
CREATE VIEW public.store_public_product_packages
 WITH (security_barrier = true) AS
 SELECT k.id,k.title FROM public.product_packages k
 JOIN public.store_public_products p ON p.id=k.product_id;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT ON public.store_public_products, public.store_public_product_variants,
 public.store_public_product_images, public.store_public_product_packages TO anon, authenticated;
-- Simulate the production leak: base TABLE privilege false, specific columns true.
GRANT SELECT (id,title,price_cents,is_active) ON public.products TO anon, authenticated;
GRANT SELECT (id,product_id,price_cents,stock) ON public.product_variants TO anon, authenticated;
GRANT SELECT (id,product_id,url) ON public.product_images TO anon, authenticated;
GRANT SELECT (id,product_id,title) ON public.product_packages TO anon, authenticated;
`);
}, 120000);
afterAll(async () => { await db?.close(); });

describe("Spec 036: public view remains readable, raw catalog cannot be selected", () => {
  it("models the precise production defect before repair", async () => {
    const r = await db.query<{ table_select: boolean; column_select: boolean }>(
      "SELECT has_table_privilege('anon','public.products','SELECT') table_select," +
      "has_column_privilege('anon','public.products','id','SELECT') column_select",
    );
    expect(r.rows[0]).toEqual({ table_select: false, column_select: true });
  });

  it("revokes all anon/authenticated raw column reads while preserving views", async () => {
    await db.exec(migration);
    for (const table of TABLES) {
      const r = await db.query<{ any_anon: boolean; any_auth: boolean }>(
        "SELECT has_any_column_privilege('anon',$1,'SELECT') any_anon," +
        "has_any_column_privilege('authenticated',$1,'SELECT') any_auth",
        [`public.${table}`],
      );
      expect(r.rows[0]).toEqual({ any_anon: false, any_auth: false });
    }
    for (const view of VIEW_NAMES) {
      const r = await db.query<{ anon_ok: boolean; auth_ok: boolean }>(
        "SELECT has_table_privilege('anon',$1,'SELECT') anon_ok," +
        "has_table_privilege('authenticated',$1,'SELECT') auth_ok",
        [`public.${view}`],
      );
      expect(r.rows[0]).toEqual({ anon_ok: true, auth_ok: true });
    }
  });

  it("a real anon role reads only the published projection, not the private base table", async () => {
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`SET ROLE ${role}`);
      try {
        const r = await db.query<{ title: string }>(
          "SELECT title FROM public.store_public_products ORDER BY title",
        );
        expect(r.rows).toEqual([{ title: "Visible jersey" }]);
        expect((await db.query("SELECT * FROM public.store_public_product_variants")).rows).toHaveLength(1);
        expect((await db.query("SELECT * FROM public.store_public_product_images")).rows).toHaveLength(1);
        expect((await db.query("SELECT * FROM public.store_public_product_packages")).rows).toHaveLength(1);
        await expect(db.query("SELECT id FROM public.products")).rejects.toThrow(/permission denied/i);
        await expect(db.query("SELECT id FROM public.product_variants")).rejects.toThrow(/permission denied/i);
      } finally {
        await db.exec("RESET ROLE");
      }
    }
  });

  it("remains idempotent on replay with no new grants", async () => {
    await db.exec(migration);
    const r = await db.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM public.store_public_products",
    );
    expect(r.rows[0].n).toBe(1);
  });
});

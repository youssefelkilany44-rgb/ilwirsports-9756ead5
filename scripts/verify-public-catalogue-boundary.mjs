// Disposable local SQL proof for the append-only public catalogue reconciliation.
// This uses the same PGlite runtime as verify-commerce-migrations.mjs and never
// connects to Supabase or production.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const { PGlite } = await import(
  new URL(".qa/commerce-sql-runtime/node_modules/@electric-sql/pglite/dist/index.js", root).href
);
const db = new PGlite();
const fixture = await readFile(new URL("scripts/fixtures/commerce-schema.sql", root), "utf8");
const baseBoundary = await readFile(
  new URL("supabase/migrations/20260907040000_products_public_read_anon.sql", root),
  "utf8",
);
const reconciliation = await readFile(
  new URL("supabase/migrations/20260912100000_public_catalogue_boundary_reconcile.sql", root),
  "utf8",
);
const variantRepair = await readFile(
  new URL("supabase/migrations/20260914114611_9e70aca5-1d6f-4274-b922-90d69f016948.sql", root),
  "utf8",
);
const finalBoundary = await readFile(
  new URL("supabase/migrations/20260914114939_22f2e8ff-759f-4aab-84d4-1906077d83ad.sql", root),
  "utf8",
);

async function role(name) {
  await db.exec(`RESET ROLE; SET ROLE ${name}`);
}

await db.exec(fixture);
await db.exec(baseBoundary);

// The production migration that precedes the reconciliation owns these
// symbols. Keep the disposable fixture minimal while preserving the dependency
// and privilege shape needed to execute the exact SQL.
await db.exec(`
  CREATE TYPE public.app_role AS ENUM ('admin', 'user');
  CREATE TABLE public.user_roles (user_id uuid NOT NULL, role public.app_role NOT NULL);
  CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
  RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$ SELECT false $$;
  CREATE OR REPLACE FUNCTION public.store_public_product_metadata_by_id(p_id uuid)
  RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
  AS $$ SELECT '{}'::jsonb $$;
`);
await db.exec(reconciliation);

// This later repair follows the reconciliation in a fresh migration replay.
// It must preserve a queryable parent view; recreating the view from itself
// appears to apply but leaves PostgreSQL with an infinitely recursive rule.
await db.exec(variantRepair);
await db.query("SELECT id FROM public.store_public_products LIMIT 1");
await db.exec(finalBoundary);

await db.exec(`
  SET ROLE service_role;
  DELETE FROM public.products WHERE slug = 'ilwir-obsidian-energy';
  INSERT INTO public.products
    (id, slug, title, price_cents, status, product_kind, catalog_visible, metadata)
  VALUES
    ('10000000-0000-4000-8000-000000000001', 'live-physical', 'Live Physical', 7900, 'published', 'physical', true,
      '{"seo_title":"Public title","google_product_category":"Apparel","imported_from":"private-source","future_private":"do-not-leak"}'),
    ('10000000-0000-4000-8000-000000000002', 'hidden-physical', 'Hidden Physical', 7900, 'published', 'physical', false,
      '{"seo_title":"Hidden","imported_from":"private-source"}'),
    ('10000000-0000-4000-8000-000000000003', 'live-power-up', 'Live Power Up', 1900, 'published', 'power_up', false,
      '{"power_up":{"multiplier":2,"duration_hours":24,"private_note":"no"}}'),
    ('10000000-0000-4000-8000-000000000004', 'draft-physical', 'Draft Physical', 7900, 'draft', 'physical', true,
      '{"seo_title":"Draft","imported_from":"private-source"}');
  INSERT INTO public.product_variants
    (id, product_id, sku, stock, reserved, price_cents, gtin, mpn)
  VALUES
    ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'LIVE-S', 3, 1, 7900, '0123456789012', 'LIVE-MPN'),
    ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', 'HIDDEN-S', 3, 0, 7900, null, null);
`);

for (const caller of ["anon", "authenticated"]) {
  await role(caller);
  const products = await db.query(
    "SELECT slug, metadata FROM public.store_public_products ORDER BY slug",
  );
  assert.deepEqual(
    products.rows.map((row) => row.slug),
    ["live-physical", "live-power-up"],
    `${caller} sees only intentionally live rows`,
  );
  const liveMetadata = products.rows.find((row) => row.slug === "live-physical").metadata;
  assert.equal(liveMetadata.seo_title, "Public title");
  assert.equal(liveMetadata.google_product_category, "Apparel");
  assert.equal(liveMetadata.imported_from, undefined);
  assert.equal(liveMetadata.future_private, undefined);

  const variants = await db.query(
    "SELECT product_id, stock, gtin, mpn FROM public.store_public_product_variants",
  );
  assert.deepEqual(
    variants.rows.map((row) => row.product_id),
    ["10000000-0000-4000-8000-000000000001"],
  );
  assert.equal(variants.rows[0].gtin, "0123456789012");

  await assert.rejects(
    () => db.query("SELECT metadata, version_id FROM public.products"),
    /permission denied/,
    `${caller} cannot read the private raw product table`,
  );
}

await role("service_role");
const serviceProducts = await db.query(
  "SELECT slug FROM public.store_public_products ORDER BY slug",
);
assert.deepEqual(
  serviceProducts.rows.map((row) => row.slug),
  ["live-physical", "live-power-up"],
  "service_role can inspect the same live public view",
);
const serviceRaw = await db.query(
  "SELECT metadata, version_id FROM public.products ORDER BY slug LIMIT 1",
);
assert.equal(serviceRaw.rows.length, 1, "service_role retains private catalogue access");

const privileges = await db.query(`
  SELECT
    has_table_privilege('anon', 'public.products', 'SELECT') AS anon_raw,
    has_table_privilege('authenticated', 'public.products', 'SELECT') AS auth_raw,
    has_table_privilege('service_role', 'public.products', 'SELECT') AS service_raw,
    has_table_privilege('anon', 'public.store_public_products', 'SELECT') AS anon_view,
    has_table_privilege('authenticated', 'public.store_public_products', 'SELECT') AS auth_view,
    has_table_privilege('service_role', 'public.store_public_products', 'SELECT') AS service_view
`);
assert.deepEqual(privileges.rows[0], {
  anon_raw: false,
  auth_raw: false,
  service_raw: true,
  anon_view: true,
  auth_view: true,
  service_view: true,
});

console.log(
  "PASS public catalogue reconciliation: anon/auth view access, live-row filters, child scope, metadata allow-list, and raw-table denial",
);

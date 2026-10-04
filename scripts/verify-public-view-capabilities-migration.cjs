// PGlite proof for 20261003108000_public_view_capabilities.sql (015 T015/T024 view).
//
// The storefront reads public.store_public_products, never public.products, so a
// capability column that is missing from the view is invisible to the customer
// surface. This harness rebuilds the minimal live shapes (products, the
// store_entity_status enum, store_public_product_metadata) and applies the
// migration TWICE (idempotent), then asserts the projection AND the visibility
// filter — including the existing `power_up` catalog bypass.
//
// Column discovery is via pg_attribute on the view's regclass (never
// information_schema by table_name) with an auth.sessions decoy, mirroring the
// 015 harness convention.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { PGlite } = require(process.env.ILWIR_PGLITE_MODULE || "@electric-sql/pglite");

const MIGRATION = "20261003108000_public_view_capabilities.sql";
const read = (n) => readFileSync(path.join(__dirname, "..", "supabase", "migrations", n), "utf8");

// The nine capability columns spec 015 exposes on the public catalogue view.
const CAPABILITY_COLUMNS = [
  "fulfillment_type", "billing_model", "inventory_policy", "delivery_method",
  "payment_policy", "external_url", "requires_package", "free_claim_limit", "download_limit",
];

async function main() {
  const db = new PGlite();
  const q = (sql, v = []) => db.query(sql, v);
  const one = async (sql, v = []) => Object.values((await q(sql, v)).rows[0])[0];
  const visibleSlugs = async () =>
    (await q(`SELECT slug FROM public.store_public_products ORDER BY slug`)).rows.map((r) => r.slug);
  const asRole = async (role, run) => {
    await db.exec(`SET ROLE ${role}`);
    try { return await run(); } finally { await db.exec("RESET ROLE"); }
  };
  const columnsOf = async (regclass) =>
    (await q(
      `SELECT a.attname
         FROM pg_attribute a
        WHERE a.attrelid = $1::regclass
          AND a.attnum > 0
          AND NOT a.attisdropped
        ORDER BY a.attname`,
      [regclass],
    )).rows.map((r) => r.attname);

  try {
    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role BYPASSRLS;
      CREATE SCHEMA auth;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$
        SELECT nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
      CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$
        SELECT nullif(current_setting('request.jwt.claim.role', true),'') $$;
      GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;

      -- DECOY: production has auth.sessions; it carries a product_kind column so a
      -- column_name-only lookup would be ambiguous.
      CREATE TABLE auth.sessions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid,
        created_at timestamptz NOT NULL DEFAULT now(),
        product_kind text
      );

      CREATE TYPE public.store_entity_status AS ENUM ('draft','scheduled','published','archived');

      -- Minimal products carrying every column the view projects.
      CREATE TABLE public.products (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        slug text UNIQUE NOT NULL,
        title text NOT NULL,
        description text,
        price_cents integer NOT NULL DEFAULT 0,
        compare_at_price_cents integer,
        currency text NOT NULL DEFAULT 'MYR',
        club_id uuid,
        collection_id uuid,
        is_active boolean NOT NULL DEFAULT true,
        status public.store_entity_status NOT NULL DEFAULT 'published',
        publish_at timestamptz,
        preorder boolean NOT NULL DEFAULT false,
        drop_at timestamptz,
        sort integer,
        spin_frames integer,
        early_access_until timestamptz,
        upsell_product_id uuid,
        video_url text,
        video_poster_url text,
        video_aspect text,
        video_width integer,
        video_height integer,
        unlock_level integer,
        faq jsonb,
        pillars jsonb,
        primary_media jsonb,
        product_kind text NOT NULL DEFAULT 'physical',
        catalog_visible boolean NOT NULL DEFAULT true,
        thumb_url text,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        customer_input_schema jsonb,
        fulfillment_type text,
        billing_model text,
        inventory_policy text,
        delivery_method text,
        payment_policy text,
        external_url text,
        requires_package boolean NOT NULL DEFAULT false,
        free_claim_limit integer NOT NULL DEFAULT 1,
        download_limit integer NOT NULL DEFAULT 5,
        archived_at timestamptz,
        draft_of uuid
      );

      CREATE FUNCTION public.store_public_product_metadata(raw jsonb, kind text)
        RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$ SELECT COALESCE(raw, '{}'::jsonb) $$;
      GRANT EXECUTE ON FUNCTION public.store_public_product_metadata(jsonb, text)
        TO anon, authenticated, service_role;
    `);

    // Seed BEFORE the migration so the view filter is exercised on real rows.
    await q(`
      INSERT INTO public.products (slug, title, product_kind, is_active, status, catalog_visible, archived_at, draft_of, fulfillment_type, delivery_method, requires_package, free_claim_limit, download_limit, external_url) VALUES
        ('published-visible',  'Published visible',  'physical',         true,  'published', true,  NULL, NULL, 'physical', 'shipping', false, 1, 5, NULL),
        ('draft-inactive',     'Draft inactive',     'physical',         false, 'published', true,  NULL, NULL, 'physical', 'shipping', false, 1, 5, NULL),
        ('draft-status',       'Draft status',       'physical',         true,  'draft',     true,  NULL, NULL, 'physical', 'shipping', false, 1, 5, NULL),
        ('archived-status',    'Archived status',    'physical',         true,  'archived',  true,  NULL, NULL, 'physical', 'shipping', false, 1, 5, NULL),
        ('archived-at',        'Archived at',        'physical',         true,  'published', true,  now(), NULL, 'physical', 'shipping', false, 1, 5, NULL),
        ('draft-of',           'Draft of',           'physical',         true,  'published', true,  NULL, gen_random_uuid(), 'physical', 'shipping', false, 1, 5, NULL),
        ('hidden-physical',    'Hidden physical',    'physical',         true,  'published', false, NULL, NULL, 'physical', 'shipping', false, 1, 5, NULL),
        ('power-up-bypass',    'Power up bypass',    'power_up',         true,  'published', false, NULL, NULL, 'entitlement', 'account_unlock', false, 1, 5, NULL),
        ('published-digital',  'Published digital',  'digital_download', true,  'published', true,  NULL, NULL, 'digital', 'download', false, 1, 5, NULL),
        ('published-external', 'Published external', 'external_link',    true,  'published', true,  NULL, NULL, 'none', 'none', false, 1, 5, 'https://example.com/buy')
    `);

    // Apply TWICE — idempotency.
    await db.exec(read(MIGRATION));
    await db.exec(read(MIGRATION));

    // --- Projection: the nine capability columns are on the view ---------------
    const viewCols = await columnsOf("public.store_public_products");
    for (const col of CAPABILITY_COLUMNS) {
      assert.ok(viewCols.includes(col), `view missing capability column ${col}`);
    }

    // regclass discovery is not confused by the auth.sessions decoy.
    assert.notEqual(await one(`SELECT to_regclass('auth.sessions')`), null);
    const sessionCols = await columnsOf("auth.sessions");
    for (const col of CAPABILITY_COLUMNS) {
      assert.ok(!sessionCols.includes(col), `auth.sessions wrongly gained ${col}`);
    }
    assert.ok(sessionCols.includes("product_kind"), "decoy should carry product_kind");

    // --- Visibility filter ----------------------------------------------------
    const visible = await visibleSlugs();
    assert.deepEqual(visible, [
      "power-up-bypass",
      "published-digital",
      "published-external",
      "published-visible",
    ]);
    // Explicit negatives.
    for (const slug of ["draft-inactive", "draft-status", "archived-status", "archived-at", "draft-of", "hidden-physical"]) {
      assert.ok(!visible.includes(slug), `${slug} must NOT be visible`);
    }
    // The existing power_up bypass: catalog_visible=false is still visible.
    assert.ok(visible.includes("power-up-bypass"), "power_up with catalog_visible=false must be visible");
    assert.ok(!visible.includes("hidden-physical"), "hidden physical must not be visible");

    // The capability values flow through the view unchanged.
    const digital = (await q(
      `SELECT fulfillment_type, delivery_method, requires_package, free_claim_limit, download_limit, external_url
         FROM public.store_public_products WHERE slug = 'published-digital'`,
    )).rows[0];
    assert.deepEqual(digital, {
      fulfillment_type: "digital", delivery_method: "download", requires_package: false,
      free_claim_limit: 1, download_limit: 5, external_url: null,
    });

    // --- anon can read, but never write, the view ------------------------------
    await asRole("anon", async () => {
      assert.equal(await one(`SELECT count(*) FROM public.store_public_products`), 4);
    });
    await assert.rejects(
      asRole("anon", () => q(`INSERT INTO public.store_public_products (id) VALUES (gen_random_uuid())`)),
      /permission denied|cannot insert into view/,
    );
    await assert.rejects(
      asRole("anon", () => q(`UPDATE public.store_public_products SET title = 'x'`)),
      /permission denied|cannot update view/,
    );

    // Phase C (C9): CREATE OR REPLACE VIEW resets reloptions — the migration
    // must re-state security_barrier or the live hardening is silently dropped.
    const opts = (await q(
      `SELECT reloptions FROM pg_class WHERE oid = 'public.store_public_products'::regclass`,
    )).rows[0].reloptions;
    assert.ok(
      Array.isArray(opts) && opts.includes("security_barrier=true"),
      `store_public_products must keep security_barrier=true, got ${JSON.stringify(opts)}`,
    );

    process.stdout.write(
      "PASS public view capabilities: 9 columns exposed, draft/archived/hidden filtered, power_up bypass kept, anon read-only, security_barrier kept, idempotent (x2)\n",
    );
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

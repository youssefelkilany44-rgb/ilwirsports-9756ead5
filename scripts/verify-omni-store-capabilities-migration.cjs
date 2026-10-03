// PGlite proof for 20261003100000_omni_store_capabilities.sql (015 T010).
//
// Minimal fixtures matching the live shapes (public.products, public.store_deployment,
// public.user_roles/has_role). The migration runs verbatim, TWICE, to prove idempotency.
// Column discovery is done via pg_attribute on 'public.products'::regclass — never
// information_schema by table_name — with an auth.sessions decoy that carries a
// `product_kind` column to prove column_name-only discovery would be ambiguous.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { PGlite } = require(process.env.ILWIR_PGLITE_MODULE || "@electric-sql/pglite");

const MIGRATION = "20261003100000_omni_store_capabilities.sql";
const read = (n) => readFileSync(path.join(__dirname, "..", "supabase", "migrations", n), "utf8");

async function main() {
  const db = new PGlite();
  const q = (sql, v = []) => db.query(sql, v);
  const one = async (sql, v = []) => Object.values((await q(sql, v)).rows[0])[0];

  // Column names on a relation, resolved by OID (regclass) — the only safe discovery
  // when `auth.sessions` can shadow a table named `sessions`.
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

      -- DECOY: production has auth.sessions. It carries a product_kind column here so
      -- that any discovery keyed on column_name alone (not regclass) is provably wrong.
      CREATE TABLE auth.sessions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid,
        created_at timestamptz NOT NULL DEFAULT now(),
        product_kind text
      );

      CREATE TYPE public.app_role AS ENUM ('admin', 'moderator', 'user');
      CREATE TABLE public.user_roles (user_id uuid, role public.app_role);
      CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
        RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
          SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
        $$;

      -- Minimal products, with the LIVE constraint definition (20260708195642).
      CREATE TABLE public.products (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        slug text UNIQUE NOT NULL,
        title text NOT NULL,
        description text,
        price_cents integer NOT NULL,
        currency text NOT NULL DEFAULT 'MYR',
        is_active boolean NOT NULL DEFAULT true,
        status text NOT NULL DEFAULT 'published',
        product_kind text NOT NULL DEFAULT 'physical',
        preorder boolean NOT NULL DEFAULT false,
        catalog_visible boolean NOT NULL DEFAULT true,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT products_product_kind_check
          CHECK (product_kind = ANY (ARRAY['physical'::text, 'power_up'::text]))
      );

      -- Minimal store_deployment (the singleton pattern store_settings mirrors).
      CREATE TABLE public.store_deployment (
        id boolean PRIMARY KEY DEFAULT true CHECK (id = true),
        active_version_id uuid,
        updated_by uuid,
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      INSERT INTO public.store_deployment (id) VALUES (true) ON CONFLICT DO NOTHING;
    `);

    // Seed rows BEFORE the migration so the backfill and the defaults are observable.
    await q(`
      INSERT INTO public.products (slug, title, price_cents, product_kind) VALUES
        ('ilwir-obsidian-energy', 'Obsidian Energy', 0,    'physical'),
        ('other-jersey',         'Other Jersey',    5000, 'physical'),
        ('xp-boost-1',           'XP Boost',        1000, 'power_up')
    `);

    // Apply TWICE — idempotency.
    await db.exec(read(MIGRATION));
    await db.exec(read(MIGRATION));

    // --- Positives -----------------------------------------------------------
    // digital_download with the valid atom set inserts.
    await q(`
      INSERT INTO public.products
        (slug, title, price_cents, product_kind, fulfillment_type, billing_model,
         inventory_policy, delivery_method, payment_policy)
      VALUES
        ('dig-1', 'Digital 1', 1000, 'digital_download', 'digital', 'one_time',
         'none', 'download', 'external_provider')
    `);
    const dig = (await q(
      `SELECT fulfillment_type, billing_model, inventory_policy, delivery_method, payment_policy
         FROM public.products WHERE slug = 'dig-1'`,
    )).rows[0];
    assert.deepEqual(dig, {
      fulfillment_type: "digital",
      billing_model: "one_time",
      inventory_policy: "none",
      delivery_method: "download",
      payment_policy: "external_provider",
    });

    // external_link with an https URL inserts (widened kind + external_url CHECK).
    await q(`
      INSERT INTO public.products
        (slug, title, price_cents, product_kind, external_url)
      VALUES ('ext-1', 'External 1', 0, 'external_link', 'https://example.com/buy')
    `);

    // Defaults read back for a pre-existing row.
    const def = (await q(
      `SELECT requires_package, free_claim_limit, download_limit
         FROM public.products WHERE slug = 'other-jersey'`,
    )).rows[0];
    assert.deepEqual(def, { requires_package: false, free_claim_limit: 1, download_limit: 5 });

    // Backfill: Obsidian true, everything else untouched.
    assert.equal(
      await one(`SELECT requires_package FROM public.products WHERE slug = 'ilwir-obsidian-energy'`),
      true,
    );
    assert.equal(
      await one(`SELECT requires_package FROM public.products WHERE slug = 'xp-boost-1'`),
      false,
    );

    // Legacy kinds still insert; the power_up row is unaffected.
    await q(`INSERT INTO public.products (slug, title, price_cents, product_kind) VALUES ('phys-1','Phys',100,'physical')`);

    // store_settings singleton exists with the documented default.
    assert.equal(await one(`SELECT min_badge_paid_units FROM public.store_settings WHERE id = true`), 10);
    assert.equal(await one(`SELECT count(*) FROM public.store_settings`), 1);

    // billing_model='subscription' is a VALID atom at the DB level (refused in code only).
    await q(`INSERT INTO public.products (slug, title, price_cents, product_kind, billing_model) VALUES ('sub-1','Sub',100,'physical','subscription')`);
    assert.equal(await one(`SELECT billing_model FROM public.products WHERE slug = 'sub-1'`), "subscription");

    // --- Column discovery via regclass, with the auth.sessions decoy ---------
    assert.notEqual(await one(`SELECT to_regclass('auth.sessions')`), null);

    const productCols = await columnsOf("public.products");
    for (const col of [
      "fulfillment_type", "billing_model", "inventory_policy", "delivery_method",
      "payment_policy", "external_url", "requires_package", "free_claim_limit", "download_limit",
    ]) {
      assert.ok(productCols.includes(col), `public.products missing ${col}`);
    }

    // The decoy is NOT confused with the real table: the migration added none of the
    // new columns to auth.sessions.
    const sessionCols = await columnsOf("auth.sessions");
    for (const col of ["requires_package", "free_claim_limit", "download_limit", "external_url"]) {
      assert.ok(!sessionCols.includes(col), `auth.sessions wrongly gained ${col}`);
    }
    // And the ambiguity a column_name-only lookup would hit: `product_kind` lives on BOTH.
    assert.ok(sessionCols.includes("product_kind"), "decoy should carry product_kind");
    assert.equal(
      await one(`SELECT count(*) FROM information_schema.columns WHERE column_name = 'product_kind'`),
      2,
      "column_name-only discovery would be ambiguous (auth.sessions + public.products)",
    );
    assert.equal(
      await one(`SELECT count(*) FROM pg_attribute WHERE attrelid = 'public.products'::regclass AND attname = 'product_kind' AND attnum > 0 AND NOT attisdropped`),
      1,
      "regclass discovery resolves to exactly the products column",
    );

    // The widened kind CHECK now accepts all four kinds.
    for (const [slug, kind] of [
      ["k-phys", "physical"], ["k-power", "power_up"],
      ["k-dig", "digital_download"], ["k-ext", "external_link"],
    ]) {
      await q(
        `INSERT INTO public.products (slug, title, price_cents, product_kind) VALUES ($1,$2,100,$3)`,
        [slug, slug, kind],
      );
    }

    // --- Negatives -----------------------------------------------------------
    await assert.rejects(
      q(`INSERT INTO public.products (slug,title,price_cents,product_kind,fulfillment_type) VALUES ('bad-ful','Bad',100,'physical','teleport')`),
      /products_fulfillment_type_check/,
    );
    await assert.rejects(
      q(`INSERT INTO public.products (slug,title,price_cents,product_kind,external_url) VALUES ('bad-url','Bad',100,'external_link','http://x')`),
      /products_external_url_check/,
    );
    await assert.rejects(
      q(`INSERT INTO public.products (slug,title,price_cents,product_kind,free_claim_limit) VALUES ('bad-free','Bad',100,'physical',0)`),
      /products_free_claim_limit_check/,
    );

    // Public read of store_settings works for anon (RLS policy + grant).
    await db.exec(`SET ROLE anon`);
    try {
      assert.equal(await one(`SELECT min_badge_paid_units FROM public.store_settings WHERE id = true`), 10);
    } finally {
      await db.exec(`RESET ROLE`);
    }

    process.stdout.write(
      "PASS omni-store capabilities: columns + kind widen + store_settings singleton, idempotent (x2), auth.sessions decoy not confused\n",
    );
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

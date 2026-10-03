// PGlite proof for 20261003103000_publish_visibility.sql (015 T013 / FR-A04).
//
// Minimal fixtures: public.products with the enum status, public.store_audit_log,
// and the three roles. Column discovery uses pg_attribute on `'public.products'::regclass`
// — never information_schema by table_name — with an `auth.sessions` decoy that also
// carries a `status` column so a column_name-only lookup is provably ambiguous.
//
// The migration runs verbatim TWICE (idempotency). `exec(..., { onNotice })` captures the
// repair's RAISE NOTICE so the reported count is asserted, not assumed.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { PGlite } = require(process.env.ILWIR_PGLITE_MODULE || "@electric-sql/pglite");

const MIGRATION = "20261003103000_publish_visibility.sql";
const read = (n) => readFileSync(path.join(__dirname, "..", "supabase", "migrations", n), "utf8");
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

async function main() {
  const db = new PGlite();
  const q = (sql, v = []) => db.query(sql, v);
  const one = async (sql, v = []) => Object.values((await q(sql, v)).rows[0])[0];

  // Apply the migration and collect every RAISE NOTICE message.
  const apply = async () => {
    const notices = [];
    await db.exec(read(MIGRATION), { onNotice: (n) => notices.push(n.message ?? "") });
    return notices;
  };
  const repairCount = (notices) => {
    const hit = notices.find((m) => m.includes("publish_visibility repair:"));
    assert.ok(hit, `repair must RAISE NOTICE its count (got: ${JSON.stringify(notices)})`);
    return Number(hit.match(/(\d+) invisible published row/)[1]);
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

  const asRole = async (role, sub, run) => {
    await db.exec(`SET ROLE ${role}`);
    await db.exec(`SET request.jwt.claim.role = '${role}'`);
    await db.exec(`SET request.jwt.claim.sub = '${sub || ""}'`);
    try {
      return await run();
    } finally {
      await db.exec("RESET ROLE");
      await db.exec("SET request.jwt.claim.role = ''");
      await db.exec("SET request.jwt.claim.sub = ''");
    }
  };

  try {
    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role BYPASSRLS;
      CREATE SCHEMA auth;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$
        SELECT nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
      GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;

      -- DECOY: production has auth.sessions, which also has a status column.
      CREATE TABLE auth.sessions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid,
        status text,
        product_id uuid,
        created_at timestamptz NOT NULL DEFAULT now()
      );

      CREATE TYPE public.store_entity_status AS ENUM ('draft','scheduled','published','archived');
      CREATE TABLE public.products (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        slug text UNIQUE NOT NULL,
        is_active boolean NOT NULL DEFAULT false,
        status public.store_entity_status NOT NULL DEFAULT 'draft',
        catalog_visible boolean NOT NULL DEFAULT false
      );
      CREATE TABLE public.store_audit_log (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        actor uuid,
        action text NOT NULL,
        entity text NOT NULL,
        entity_id uuid,
        before jsonb,
        after jsonb,
        created_at timestamptz NOT NULL DEFAULT now()
      );
    `);

    // A: the bad state (published but invisible) — must be repaired.
    // B: already consistent — untouched. C: archived — untouched. D: draft — untouched.
    // E: active but draft (not published) — untouched. F: publish/unpublish target.
    await q(`
      INSERT INTO public.products (id, slug, is_active, status, catalog_visible) VALUES
        ($1,'bad-invisible',   true,  'published', false),
        ($2,'good-visible',    true,  'published', true),
        ($3,'archived-row',    false, 'archived',  false),
        ($4,'draft-row',       false, 'draft',     false),
        ($5,'active-draft',    true,  'draft',     false),
        ($6,'publish-target',  false, 'draft',     false)
    `, [id(10), id(11), id(12), id(13), id(14), id(15)]);

    const flags = async (productId) =>
      (await q(`SELECT is_active, status::text AS status, catalog_visible FROM public.products WHERE id=$1`, [productId])).rows[0];

    // --- Apply #1: repair reports 1 and fixes exactly the bad row --------------
    const firstCount = repairCount(await apply());
    assert.equal(firstCount, 1, "repair reports 1 invisible published row");
    assert.deepEqual(await flags(id(10)), { is_active: true, status: "published", catalog_visible: true }, "bad row repaired");
    assert.deepEqual(await flags(id(11)), { is_active: true, status: "published", catalog_visible: true }, "consistent row untouched");
    assert.deepEqual(await flags(id(12)), { is_active: false, status: "archived", catalog_visible: false }, "archived row untouched");
    assert.deepEqual(await flags(id(13)), { is_active: false, status: "draft", catalog_visible: false }, "draft row untouched");
    assert.deepEqual(await flags(id(14)), { is_active: true, status: "draft", catalog_visible: false }, "active draft untouched");

    // --- Column discovery via regclass, with the auth.sessions decoy -----------
    assert.notEqual(await one(`SELECT to_regclass('auth.sessions')`), null);
    const prodCols = await columnsOf("public.products");
    for (const col of ["id", "is_active", "status", "catalog_visible"]) {
      assert.ok(prodCols.includes(col), `products missing ${col}`);
    }
    assert.ok((await columnsOf("auth.sessions")).includes("status"), "decoy should carry status");
    assert.ok(
      (await one(`SELECT count(*) FROM information_schema.columns WHERE column_name = 'status'`)) >= 2,
      "column_name-only discovery would be ambiguous (auth.sessions + products)",
    );

    // --- Apply #2: idempotent, nothing left to repair (count 0) ----------------
    const secondCount = repairCount(await apply());
    assert.equal(secondCount, 0, "second apply reports 0 (idempotent)");

    // --- Function privileges ---------------------------------------------------
    for (const fn of ["publish_product_atomic(uuid,uuid)", "unpublish_product_atomic(uuid,uuid)"]) {
      assert.equal(await one(`SELECT has_function_privilege('anon','public.${fn}','EXECUTE')`), false, `anon cannot execute ${fn}`);
      assert.equal(await one(`SELECT has_function_privilege('authenticated','public.${fn}','EXECUTE')`), false, `authenticated cannot execute ${fn}`);
      assert.equal(await one(`SELECT has_function_privilege('service_role','public.${fn}','EXECUTE')`), true, `service_role executes ${fn}`);
    }
    await assert.rejects(
      asRole("anon", "", () => q(`SELECT public.publish_product_atomic($1,$2)`, [id(15), id(1)])),
      /permission denied/,
    );
    await assert.rejects(
      asRole("authenticated", id(1), () => q(`SELECT public.publish_product_atomic($1,$2)`, [id(15), id(1)])),
      /permission denied/,
    );

    // --- Missing product → {ok:false}, never an exception ----------------------
    const missing = await asRole("service_role", "", async () =>
      one(`SELECT public.publish_product_atomic($1,$2)`, [id(99), id(1)]),
    );
    assert.equal(missing.ok, false, "missing product returns ok:false");
    assert.deepEqual(missing.reasons, ["product_not_found"]);

    // --- publish sets all three, writes audit ----------------------------------
    const pub = await asRole("service_role", "", async () =>
      one(`SELECT public.publish_product_atomic($1,$2)`, [id(15), id(1)]),
    );
    assert.equal(pub.ok, true);
    assert.deepEqual(await flags(id(15)), { is_active: true, status: "published", catalog_visible: true }, "publish sets all three");
    assert.equal(
      await one(`SELECT count(*) FROM public.store_audit_log WHERE entity_id=$1 AND action='product.publish' AND actor=$2`, [id(15), id(1)]),
      1,
      "publish writes one audit row",
    );

    // --- unpublish clears all three, writes audit ------------------------------
    const unpub = await asRole("service_role", "", async () =>
      one(`SELECT public.unpublish_product_atomic($1,$2)`, [id(15), id(1)]),
    );
    assert.equal(unpub.ok, true);
    assert.deepEqual(await flags(id(15)), { is_active: false, status: "draft", catalog_visible: false }, "unpublish clears all three");
    assert.equal(
      await one(`SELECT count(*) FROM public.store_audit_log WHERE entity_id=$1 AND action='product.unpublish'`, [id(15)]),
      1,
      "unpublish writes one audit row",
    );
    // Unpublish of a missing row is also ok:false, not an exception.
    const missingUnpub = await asRole("service_role", "", async () =>
      one(`SELECT public.unpublish_product_atomic($1,$2)`, [id(99), id(1)]),
    );
    assert.equal(missingUnpub.ok, false);

    process.stdout.write(
      `PASS publish visibility: repair count reported (${firstCount} then ${secondCount}), bad row repaired, archived/draft untouched, publish sets all three, unpublish clears all three, anon/authenticated denied, missing product ok:false, auth.sessions decoy not confused\n`,
    );
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

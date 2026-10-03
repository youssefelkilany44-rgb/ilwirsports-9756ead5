// PGlite proof for 20261003101000_product_entitlements.sql (015 T020).
//
// Minimal fixtures matching the live shapes (public.orders / order_items /
// product_variants / products, public.user_roles + has_role/is_staff, storage.buckets).
// The migration runs verbatim, TWICE, to prove idempotency. Column discovery uses
// pg_attribute on `'public.<table>'::regclass` — never information_schema by
// table_name — with an `auth.sessions` decoy that also carries a `status` column so a
// column_name-only lookup is provably ambiguous.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { PGlite } = require(process.env.ILWIR_PGLITE_MODULE || "@electric-sql/pglite");

const MIGRATION = "20261003101000_product_entitlements.sql";
const read = (n) => readFileSync(path.join(__dirname, "..", "supabase", "migrations", n), "utf8");
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

async function main() {
  const db = new PGlite();
  const q = (sql, v = []) => db.query(sql, v);
  const one = async (sql, v = []) => Object.values((await q(sql, v)).rows[0])[0];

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
      CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$
        SELECT nullif(current_setting('request.jwt.claim.role', true),'') $$;
      GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;

      -- DECOY: production has auth.sessions. It carries status and product_id, so
      -- any column discovery keyed on column_name alone (not regclass) is wrong.
      CREATE TABLE auth.sessions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid,
        status text,
        product_id uuid,
        created_at timestamptz NOT NULL DEFAULT now()
      );

      CREATE TABLE public.user_roles (user_id uuid, role text);
      CREATE FUNCTION public.has_role(_user_id uuid, _role text)
        RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
          SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
        $$;
      CREATE FUNCTION public.is_staff(_uid uuid)
        RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
          SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _uid
            AND role IN ('admin','super_admin','moderator','store_manager','tournament_manager'))
        $$;
      GRANT EXECUTE ON FUNCTION public.has_role(uuid,text), public.is_staff(uuid)
        TO anon, authenticated, service_role;

      CREATE TABLE public.products (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        slug text UNIQUE NOT NULL,
        title text NOT NULL,
        price_cents integer NOT NULL DEFAULT 0,
        product_kind text NOT NULL DEFAULT 'physical',
        delivery_method text,
        fulfillment_type text
      );
      CREATE TABLE public.product_variants (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        product_id uuid NOT NULL REFERENCES public.products(id),
        sku text UNIQUE,
        price_cents integer
      );
      CREATE TABLE public.orders (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        status text NOT NULL DEFAULT 'pending',
        user_id uuid,
        guest_email text,
        total_cents integer NOT NULL DEFAULT 0,
        currency text NOT NULL DEFAULT 'MYR'
      );
      CREATE TABLE public.order_items (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
        variant_id uuid NOT NULL REFERENCES public.product_variants(id),
        product_title text NOT NULL DEFAULT 'x',
        quantity integer NOT NULL DEFAULT 1
      );

      CREATE SCHEMA storage;
      CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean NOT NULL DEFAULT false);
      CREATE TABLE storage.objects (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        bucket_id text,
        name text
      );
      ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
      GRANT USAGE ON SCHEMA storage TO anon, authenticated, service_role;
      GRANT SELECT ON storage.objects TO anon, authenticated, service_role;
    `);

    // Seed catalogue: a digital_download (kind default → download), a physical row that
    // DECLARES delivery_method='download' (capability override wins), a plain physical,
    // and a power_up.
    await q(`
      INSERT INTO public.products (id, slug, title, product_kind, delivery_method) VALUES
        ($1,'dig-1','Digital One',   'digital_download', NULL),
        ($2,'dig-2','Digital Two',   'physical',         'download'),
        ($3,'phys-1','Physical One', 'physical',         NULL),
        ($4,'pow-1','Power Up',      'power_up',         NULL)
    `, [id(10), id(11), id(12), id(13)]);
    await q(`
      INSERT INTO public.product_variants (id, product_id) VALUES
        ($1,$5), ($2,$6), ($3,$7), ($4,$8)
    `, [id(20), id(21), id(22), id(23), id(10), id(11), id(12), id(13)]);

    // O1: two digital lines + one physical. O2: pending digital. O3: physical-only paid.
    await q(`INSERT INTO public.orders (id, status, user_id) VALUES ($1,'pending',$2)`, [id(30), id(1)]);
    await q(`INSERT INTO public.orders (id, status, user_id) VALUES ($1,'pending',$2)`, [id(31), id(1)]);
    await q(`INSERT INTO public.orders (id, status, user_id) VALUES ($1,'pending',$2)`, [id(32), id(1)]);
    await q(`
      INSERT INTO public.order_items (id, order_id, variant_id) VALUES
        ($1,$6,$9),   -- O1 digital (kind default)
        ($2,$6,$10),  -- O1 digital (capability override)
        ($3,$6,$11),  -- O1 physical
        ($4,$7,$9),   -- O2 digital (pending)
        ($5,$8,$11)   -- O3 physical-only
    `, [id(40), id(41), id(42), id(43), id(44), id(30), id(31), id(32), id(20), id(21), id(22)]);

    // Apply TWICE — idempotency.
    await db.exec(read(MIGRATION));
    await db.exec(read(MIGRATION));

    // --- Column discovery via regclass, with the auth.sessions decoy -----------
    assert.notEqual(await one(`SELECT to_regclass('auth.sessions')`), null);
    const entCols = await columnsOf("public.product_entitlements");
    for (const col of ["id", "product_id", "order_id", "order_item_id", "free_claim_id",
      "user_id", "email_hash", "status", "downloads_used", "revoked_reason", "created_at"]) {
      assert.ok(entCols.includes(col), `product_entitlements missing ${col}`);
    }
    for (const col of ["id", "product_id", "storage_path", "filename", "mime", "bytes",
      "version", "is_current", "created_by", "created_at"]) {
      assert.ok((await columnsOf("public.product_digital_assets")).includes(col), `assets missing ${col}`);
    }
    for (const col of ["id", "entitlement_id", "user_id", "allowed", "reason", "created_at"]) {
      assert.ok((await columnsOf("public.product_download_events")).includes(col), `events missing ${col}`);
    }
    // Ambiguity a column_name-only lookup would hit: `status` lives on BOTH.
    assert.ok((await columnsOf("auth.sessions")).includes("status"), "decoy should carry status");
    assert.ok(
      (await one(`SELECT count(*) FROM information_schema.columns WHERE column_name = 'status'`)) >= 2,
      "column_name-only discovery would be ambiguous (auth.sessions + product_entitlements + orders)",
    );

    // --- Grant on the paid transition -----------------------------------------
    await q(`UPDATE public.orders SET status='paid' WHERE id=$1`, [id(30)]);
    assert.equal(
      await one(`SELECT count(*) FROM public.product_entitlements WHERE order_id=$1 AND status='active'`, [id(30)]),
      2, "two digital lines → exactly two active entitlements",
    );
    assert.deepEqual(
      (await q(`SELECT product_id::text FROM public.product_entitlements WHERE order_id=$1 ORDER BY product_id`, [id(30)]))
        .rows.map((r) => r.product_id).sort(),
      [id(10), id(11)].sort(),
      "entitlements are for the two digital products only (not the physical line)",
    );
    // Guest/email column: signed-in order has a user_id and no email_hash.
    assert.equal(
      await one(`SELECT count(*) FROM public.product_entitlements WHERE order_id=$1 AND user_id=$2 AND email_hash IS NULL`, [id(30), id(1)]),
      2,
    );

    // --- Replay of the paid transition cannot double-grant --------------------
    await q(`UPDATE public.orders SET status='packed' WHERE id=$1`, [id(30)]);
    await q(`UPDATE public.orders SET status='paid' WHERE id=$1`, [id(30)]);
    assert.equal(
      await one(`SELECT count(*) FROM public.product_entitlements WHERE order_id=$1`, [id(30)]),
      2, "replaying the paid transition keeps exactly two rows",
    );
    // Direct re-call is also idempotent and reports 0 new grants.
    await asRole("service_role", "", async () => {
      assert.equal(await one(`SELECT public.grant_product_entitlements_for_order($1)`, [id(30)]), 0);
    });
    assert.equal(await one(`SELECT count(*) FROM public.product_entitlements WHERE order_id=$1`, [id(30)]), 2);

    // --- Pending order → zero -------------------------------------------------
    await asRole("service_role", "", async () => {
      assert.equal(await one(`SELECT public.grant_product_entitlements_for_order($1)`, [id(31)]), 0);
    });
    assert.equal(await one(`SELECT count(*) FROM public.product_entitlements WHERE order_id=$1`, [id(31)]), 0);

    // --- Physical-only paid order → zero --------------------------------------
    await q(`UPDATE public.orders SET status='paid' WHERE id=$1`, [id(32)]);
    assert.equal(await one(`SELECT count(*) FROM public.product_entitlements WHERE order_id=$1`, [id(32)]), 0);

    // --- Owner-select RLS ------------------------------------------------------
    await asRole("authenticated", id(1), async () => {
      assert.equal(await one(`SELECT count(*) FROM public.product_entitlements`), 2, "owner sees own entitlements");
    });
    await asRole("authenticated", id(2), async () => {
      assert.equal(await one(`SELECT count(*) FROM public.product_entitlements`), 0, "other user sees none");
    });

    // --- Authenticated INSERT denied ------------------------------------------
    await assert.rejects(
      asRole("authenticated", id(1), () =>
        q(`INSERT INTO public.product_entitlements (product_id, order_item_id) VALUES ($1,$2)`, [id(10), id(99)])),
      /permission denied/,
    );

    // --- Function privileges ---------------------------------------------------
    for (const fn of ["grant_product_entitlements_for_order(uuid)",
      "revoke_product_entitlements_for_order(uuid,text)"]) {
      assert.equal(await one(`SELECT has_function_privilege('authenticated','public.${fn}','EXECUTE')`), false);
      assert.equal(await one(`SELECT has_function_privilege('anon','public.${fn}','EXECUTE')`), false);
      assert.equal(await one(`SELECT has_function_privilege('service_role','public.${fn}','EXECUTE')`), true);
    }

    // --- Constraint negatives --------------------------------------------------
    // Both sources set / neither set.
    await assert.rejects(
      q(`INSERT INTO public.product_entitlements (product_id, order_item_id, free_claim_id) VALUES ($1,$2,$3)`, [id(10), id(50), id(51)]),
      /product_entitlements_source_chk/,
    );
    await assert.rejects(
      q(`INSERT INTO public.product_entitlements (product_id) VALUES ($1)`, [id(10)]),
      /product_entitlements_source_chk/,
    );
    // Unique replay on the same order line.
    await assert.rejects(
      q(`INSERT INTO public.product_entitlements (product_id, order_item_id) VALUES ($1,$2)`, [id(10), id(40)]),
      /product_entitlements_order_item_key|duplicate key/,
    );
    // Partial unique: at most one is_current asset per product.
    await q(`INSERT INTO public.product_digital_assets (product_id, storage_path, filename, is_current) VALUES ($1,'a.pdf','a.pdf',true)`, [id(10)]);
    await q(`INSERT INTO public.product_digital_assets (product_id, storage_path, filename, is_current) VALUES ($1,'a-old.pdf','a-old.pdf',false)`, [id(10)]);
    await assert.rejects(
      q(`INSERT INTO public.product_digital_assets (product_id, storage_path, filename, is_current) VALUES ($1,'b.pdf','b.pdf',true)`, [id(10)]),
      /product_digital_assets_current_uniq|duplicate key/,
    );

    // --- Download events admin-only; assets staff-only -------------------------
    await q(`INSERT INTO public.product_download_events (entitlement_id, user_id, allowed, reason)
      SELECT id, user_id, true, 'ok' FROM public.product_entitlements WHERE order_id=$1 LIMIT 1`, [id(30)]);
    await q(`INSERT INTO public.user_roles (user_id, role) VALUES ($1,'admin')`, [id(2)]);
    await q(`INSERT INTO public.user_roles (user_id, role) VALUES ($1,'store_manager')`, [id(3)]);
    await asRole("authenticated", id(3), async () => {
      assert.equal(await one(`SELECT count(*) FROM public.product_download_events`), 0, "non-admin reads no events");
      assert.equal(await one(`SELECT count(*) FROM public.product_digital_assets`), 2, "store_manager reads assets");
    });
    await asRole("authenticated", id(2), async () => {
      assert.equal(await one(`SELECT count(*) FROM public.product_download_events`), 1, "admin reads events");
      assert.equal(await one(`SELECT count(*) FROM public.product_digital_assets`), 2, "admin is staff → reads assets");
    });
    // A plain member (no staff role) reads neither.
    await asRole("authenticated", id(9), async () => {
      assert.equal(await one(`SELECT count(*) FROM public.product_download_events`), 0);
      assert.equal(await one(`SELECT count(*) FROM public.product_digital_assets`), 0);
    });

    // --- Private bucket: no anon/authenticated object access -------------------
    assert.equal(await one(`SELECT public FROM storage.buckets WHERE id='store-digital'`), false);
    assert.equal(
      await one(`SELECT count(*) FROM pg_policies WHERE tablename='objects' AND (
        coalesce(qual,'') LIKE '%store-digital%' OR coalesce(with_check,'') LIKE '%store-digital%'
        OR policyname LIKE '%store-digital%')`),
      0, "no storage.objects policy references store-digital",
    );
    await q(`INSERT INTO storage.objects (bucket_id, name) VALUES ('store-digital','a.pdf')`);
    await asRole("anon", "", async () => {
      assert.equal(await one(`SELECT count(*) FROM storage.objects WHERE bucket_id='store-digital'`), 0,
        "anon cannot read a store-digital object");
    });
    await asRole("authenticated", id(1), async () => {
      assert.equal(await one(`SELECT count(*) FROM storage.objects WHERE bucket_id='store-digital'`), 0,
        "authenticated cannot read a store-digital object");
    });

    // --- Refund revokes (trigger on the settle_order_refund transition) --------
    await q(`UPDATE public.orders SET status='refunded' WHERE id=$1`, [id(30)]);
    assert.equal(await one(`SELECT count(*) FROM public.product_entitlements WHERE order_id=$1 AND status='active'`, [id(30)]), 0);
    assert.equal(await one(`SELECT count(*) FROM public.product_entitlements WHERE order_id=$1 AND status='revoked' AND revoked_reason='refunded'`, [id(30)]), 2);
    await asRole("service_role", "", async () => {
      assert.equal(await one(`SELECT public.revoke_product_entitlements_for_order($1,'refunded')`, [id(30)]), 0, "revoke is idempotent");
    });

    process.stdout.write(
      "PASS product entitlements: grant x1 per digital line, replay-safe, pending/physical 0, refund revokes, RLS owner-select, private store-digital bucket, auth.sessions decoy not confused\n",
    );
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

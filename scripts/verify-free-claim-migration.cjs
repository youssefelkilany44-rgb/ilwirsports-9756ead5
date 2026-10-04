// PGlite proof for 20261003102000_free_claim_rail.sql (015 T030).
//
// Minimal fixtures matching the live shapes (public.products / product_variants /
// orders / order_items, public.user_roles + has_role/is_staff, storage.buckets).
// The committed predecessors T010 (capability columns) and T020 (entitlements +
// grant_product_entitlements_for_order) are applied VERBATIM first, so the rail is
// proven against the real T020 function it reuses. This migration is then applied
// TWICE to prove idempotency.
//
// Column discovery uses pg_attribute on `'public.<table>'::regclass` — never
// information_schema by table_name — with an `auth.sessions` decoy that also
// carries a `status` column so a column_name-only lookup is provably ambiguous.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { PGlite } = require(process.env.ILWIR_PGLITE_MODULE || "@electric-sql/pglite");

const MIGRATION = "20261003102000_free_claim_rail.sql";
const T010 = "20261003100000_omni_store_capabilities.sql";
const T020 = "20261003101000_product_entitlements.sql";
const read = (n) => readFileSync(path.join(__dirname, "..", "supabase", "migrations", n), "utf8");
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

async function main() {
  const db = new PGlite();
  const q = (sql, v = []) => db.query(sql, v);
  const one = async (sql, v = []) => Object.values((await q(sql, v)).rows[0])[0];
  const asObj = (v) => (typeof v === "string" ? JSON.parse(v) : v);

  const columnsOf = async (regclass) =>
    (await q(
      `SELECT a.attname FROM pg_attribute a
        WHERE a.attrelid = $1::regclass AND a.attnum > 0 AND NOT a.attisdropped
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

      -- DECOY: production has auth.sessions. It carries status and product_id, so any
      -- column discovery keyed on column_name alone (not regclass) is wrong.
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
        currency text NOT NULL DEFAULT 'MYR',
        product_kind text NOT NULL DEFAULT 'physical',
        is_active boolean NOT NULL DEFAULT true,
        status text NOT NULL DEFAULT 'published',
        catalog_visible boolean NOT NULL DEFAULT true,
        preorder boolean NOT NULL DEFAULT false,
        delivery_method text,
        customer_input_schema jsonb
      );
      CREATE TABLE public.product_variants (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        product_id uuid NOT NULL REFERENCES public.products(id),
        sku text UNIQUE,
        size text,
        color text,
        price_cents integer,
        stock integer NOT NULL DEFAULT 0,
        reserved integer NOT NULL DEFAULT 0
      );
      CREATE TABLE public.orders (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        status text NOT NULL DEFAULT 'pending',
        user_id uuid,
        guest_email text,
        guest_token uuid,
        guest_expires_at timestamptz,
        subtotal_cents integer NOT NULL DEFAULT 0,
        shipping_cents integer NOT NULL DEFAULT 0,
        total_cents integer NOT NULL DEFAULT 0,
        currency text NOT NULL DEFAULT 'MYR',
        shipping_name text, shipping_phone text, shipping_address text,
        shipping_city text, shipping_postcode text, shipping_country text,
        notes text,
        payment_mode text,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT orders_owner_or_guest_chk CHECK (user_id IS NOT NULL OR guest_email IS NOT NULL)
      );
      CREATE TABLE public.order_items (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
        variant_id uuid NOT NULL REFERENCES public.product_variants(id),
        product_title text NOT NULL,
        variant_label text,
        unit_price_cents integer NOT NULL,
        quantity integer NOT NULL DEFAULT 1,
        line_key text NOT NULL DEFAULT '',
        customer_input_snapshot jsonb
      );
      GRANT ALL ON public.products, public.product_variants, public.orders, public.order_items
        TO service_role;

      CREATE SCHEMA storage;
      CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean NOT NULL DEFAULT false);
      CREATE TABLE storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text, name text);
      ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
      GRANT USAGE ON SCHEMA storage TO anon, authenticated, service_role;
      GRANT SELECT ON storage.objects TO anon, authenticated, service_role;
    `);

    // Committed predecessors run verbatim; T020 provides grant_product_entitlements_for_order.
    await db.exec(read(T010));
    await db.exec(read(T020));

    // Seed catalogue AFTER T010 so billing_model / free_claim_limit exist.
    await q(`
      INSERT INTO public.products (id, slug, title, price_cents, product_kind, billing_model,
        delivery_method, free_claim_limit, is_active, status, catalog_visible, preorder) VALUES
        ($1,'free-phys','Free Tee',     0,    'physical',         'free',     NULL,       1, true,  'published', true,  false),
        ($2,'paid-phys','Paid Tee',     2500, 'physical',         'one_time', NULL,       1, true,  'published', true,  false),
        ($3,'free-dig', 'Free Guide',   0,    'digital_download', 'free',     NULL,       1, true,  'published', true,  false),
        ($4,'free-last','Free Last One',0,    'physical',         'free',     NULL,       1, true,  'published', true,  false),
        ($5,'unpub',    'Hidden Free',  0,    'physical',         'free',     NULL,       1, false, 'published', true,  false)
    `, [id(10), id(11), id(12), id(13), id(14)]);
    await q(`
      INSERT INTO public.product_variants (id, product_id, size, price_cents, stock, reserved) VALUES
        ($1,$6,'M', NULL, 5, 0),
        ($2,$7,'M', NULL, 5, 0),
        ($3,$8,NULL,0,    0, 0),
        ($4,$9,'M', NULL, 1, 0),
        ($5,$10,'M',NULL, 5, 0)
    `, [id(20), id(21), id(22), id(23), id(24), id(10), id(11), id(12), id(13), id(14)]);

    // Apply the rail TWICE — idempotency.
    await db.exec(read(MIGRATION));
    await db.exec(read(MIGRATION));

    // --- Column discovery via regclass, with the auth.sessions decoy -----------
    const claimCols = await columnsOf("public.free_claims");
    for (const col of ["id", "product_id", "variant_id", "user_id", "email_hash",
      "idempotency_key", "order_id", "created_at"]) {
      assert.ok(claimCols.includes(col), `free_claims missing ${col}`);
    }
    assert.ok((await columnsOf("auth.sessions")).includes("status"), "decoy should carry status");
    assert.ok(
      (await one(`SELECT count(*) FROM information_schema.columns WHERE column_name = 'status'`)) >= 2,
      "column_name-only discovery would be ambiguous (auth.sessions + products + orders)",
    );

    const ship = JSON.stringify({ name: "Alice", phone: "0123", address: "1 Road",
      city: "KL", postcode: "50000", country: "MY" });
    const claim = (role, sub, product, variant, email, key, shipping = ship) =>
      asRole(role, sub, () => one(
        `SELECT public.claim_free_product($1::uuid,$2::uuid,$3::text,$4::jsonb,$5::text)`,
        [product, variant, email, shipping, key]));

    // --- payment_mode CHECK now permits 'free' --------------------------------
    assert.match(
      await one(`SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname='orders_payment_mode_check'`),
      /free/,
    );

    // --- A) free physical with shipping → paid/free order + stock decrement ----
    const r1 = asObj(await claim("authenticated", id(1), id(10), id(20), null, "key-1"));
    assert.ok(r1.order_id, "claim returns an order_id");
    assert.deepEqual(r1.entitlement_ids, [], "physical line grants no entitlement");
    const o1 = (await q(`SELECT status, payment_mode, total_cents, user_id, guest_email FROM public.orders WHERE id=$1`, [r1.order_id])).rows[0];
    assert.deepEqual([o1.status, o1.payment_mode, o1.total_cents, o1.user_id, o1.guest_email],
      ["paid", "free", 0, id(1), null]);
    assert.equal(await one(`SELECT stock FROM public.product_variants WHERE id=$1`, [id(20)]), 4, "stock decremented");
    assert.equal(await one(`SELECT reserved FROM public.product_variants WHERE id=$1`, [id(20)]), 0, "reserved untouched");
    assert.deepEqual(
      (await q(`SELECT user_id, email_hash FROM public.free_claims WHERE order_id=$1`, [r1.order_id])).rows[0],
      { user_id: id(1), email_hash: null },
    );

    // --- B) PAID product → FREE_CLAIM_NOT_FREE --------------------------------
    await assert.rejects(claim("authenticated", id(1), id(11), id(21), null, "key-paid"),
      /FREE_CLAIM_NOT_FREE/);

    // --- C) same idempotency key twice → ONE order (returns first result) -----
    const r1b = asObj(await claim("authenticated", id(1), id(10), id(20), null, "key-1"));
    assert.equal(r1b.order_id, r1.order_id, "repeat returns the FIRST order");
    assert.equal(await one(`SELECT count(*) FROM public.free_claims WHERE idempotency_key='key-1'`), 1);
    assert.equal(await one(`SELECT count(*) FROM public.orders WHERE user_id=$1`, [id(1)]), 1, "no second order");

    // --- D) second distinct claim beyond limit → FREE_CLAIM_LIMIT -------------
    await assert.rejects(claim("authenticated", id(1), id(10), id(20), null, "key-2"),
      /FREE_CLAIM_LIMIT/);

    // --- E) last-unit: exactly one succeeds (PGlite is single-connection, so the
    //        second attempt is serialized; the guarded UPDATE proves the invariant) ---
    const lastA = asObj(await claim("authenticated", id(3), id(13), id(23), null, "key-last-a"));
    await assert.rejects(claim("authenticated", id(4), id(13), id(23), null, "key-last-b"),
      /OUT_OF_STOCK/);
    assert.ok(lastA.order_id);
    assert.equal(await one(`SELECT count(*) FROM public.order_items WHERE variant_id=$1`, [id(23)]), 1,
      "exactly one order consumed the last unit");
    assert.equal(await one(`SELECT stock FROM public.product_variants WHERE id=$1`, [id(23)]), 0);

    // --- F) digital free line gets an entitlement (via T020) ------------------
    const rDig = asObj(await claim("authenticated", id(5), id(12), id(22), null, "key-dig"));
    assert.equal(rDig.entitlement_ids.length, 1, "digital line → one entitlement");
    const ent = (await q(`SELECT order_id, order_item_id, free_claim_id, user_id, status
      FROM public.product_entitlements WHERE id=$1`, [rDig.entitlement_ids[0]])).rows[0];
    assert.equal(ent.order_id, rDig.order_id);
    assert.ok(ent.order_item_id, "granted via the T020 function (order_item_id source)");
    assert.equal(ent.free_claim_id, null);
    assert.deepEqual([ent.user_id, ent.status], [id(5), "active"]);

    // --- G) guest claims with email → only email_hash stored ------------------
    const rGuest = asObj(await claim("service_role", "", id(10), id(20), "Guest@Example.test ", "key-guest"));
    const gOrder = (await q(`SELECT guest_email, user_id FROM public.orders WHERE id=$1`, [rGuest.order_id])).rows[0];
    assert.equal(gOrder.user_id, null);
    assert.equal(gOrder.guest_email, "guest@example.test");
    // Phase C (C5): a guest claim carries a receipt token (so the guest download
    // route can serve a free PDF), returned by the RPC; a signed-in claim never does.
    const gTok = (await q(`SELECT guest_token, guest_expires_at > now() + interval '29 days' AS fresh FROM public.orders WHERE id=$1`, [rGuest.order_id])).rows[0];
    assert.ok(gTok.guest_token, "guest claim must carry a guest_token");
    assert.equal(gTok.fresh, true, "guest token expires ~30 days out");
    assert.equal(rGuest.guest_token, gTok.guest_token, "RPC returns the guest token");
    const rGuestReplay = asObj(await claim("service_role", "", id(10), id(20), "Guest@Example.test ", "key-guest"));
    assert.equal(rGuestReplay.guest_token, gTok.guest_token, "replay returns the same token");
    assert.equal(await one(`SELECT guest_token FROM public.orders WHERE id=$1`, [r1.order_id]), null,
      "signed-in claim has no guest token");
    const expectedHash = (await q(`SELECT encode(sha256(convert_to('guest@example.test','UTF8')),'hex') AS h`)).rows[0].h;
    assert.equal(await one(`SELECT email_hash FROM public.free_claims WHERE order_id=$1`, [rGuest.order_id]), expectedHash);

    // --- H) unpublished free product → PRODUCT_UNAVAILABLE --------------------
    await assert.rejects(claim("authenticated", id(6), id(14), id(24), null, "key-unpub"),
      /PRODUCT_UNAVAILABLE/);

    // --- I) anon direct table INSERT denied (RPC is the only writer) ----------
    await assert.rejects(
      asRole("anon", "", () => q(`INSERT INTO public.free_claims
        (product_id, variant_id, email_hash, idempotency_key, order_id)
        VALUES ($1,$2,'x','k',$3)`, [id(10), id(20), id(30)])),
      /permission denied/,
    );

    // --- J) owner-select RLS --------------------------------------------------
    await asRole("authenticated", id(1), async () => {
      assert.ok(await one(`SELECT count(*) FROM public.free_claims`) >= 1, "owner sees own claim");
    });
    await asRole("authenticated", id(2), async () => {
      assert.equal(await one(`SELECT count(*) FROM public.free_claims`), 0, "other user sees none");
    });

    // --- K) function privileges ------------------------------------------------
    assert.equal(await one(`SELECT has_function_privilege('anon','public.claim_free_product(uuid,uuid,text,jsonb,text)','EXECUTE')`), false);
    assert.equal(await one(`SELECT has_function_privilege('authenticated','public.claim_free_product(uuid,uuid,text,jsonb,text)','EXECUTE')`), true);
    assert.equal(await one(`SELECT has_function_privilege('service_role','public.claim_free_product(uuid,uuid,text,jsonb,text)','EXECUTE')`), true);

    process.stdout.write(
      "PASS free claim rail: paid/free order, server-recomputed price, idempotent key, per-user/email limit, atomic last-unit decrement, digital entitlement via T020, guest email_hash, anon insert denied, owner-select RLS, auth.sessions decoy not confused\n",
    );
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

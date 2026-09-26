const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { createHash } = require("node:crypto");
const path = require("node:path");
const { PGlite } = require(process.env.ILWIR_PGLITE_MODULE || "@electric-sql/pglite");

const PRODUCT = "11111111-1111-1111-1111-111111111111";
const VARIANT = "22222222-2222-2222-2222-222222222222";
const USER = "33333333-3333-3333-3333-333333333333";
const CART = "44444444-4444-4444-4444-444444444444";
const REVISION = "55555555-5555-5555-5555-555555555555";
const ORDER = "66666666-6666-6666-6666-666666666666";
const config = { version: 1, enabled: true, revision: REVISION, fields: [
  { id: "personalization_mode", type: "choice", order: 0, required: true,
    options: [{ id: "standard" }, { id: "number_only" }, { id: "name_number" }] },
  { id: "printed_name", type: "text", order: 1, required: true,
    when: { fieldId: "personalization_mode", values: ["name_number"] },
    minLength: 1, maxLength: 12, characterSet: "ascii_print_name", normalize: "uppercase" },
  { id: "player_number", type: "digit_text", order: 2, required: true,
    when: { fieldId: "personalization_mode", values: ["number_only", "name_number"] },
    maxLength: 2, minValue: 0, maxValue: 99 },
] };

function configured(name, number) {
  const values = { personalization_mode: "name_number", printed_name: name, player_number: number };
  const pairs = Object.entries(values).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([key, value]) => `${key}=${value}`).join("\n");
  const line_key = createHash("sha256").update(`${VARIANT}\n${REVISION}\n${pairs}`).digest("hex");
  const customization = { schema_version: 1, config_revision: REVISION, values,
    display: [{ id: "printed_name", label: "Printed name", value: name },
      { id: "player_number", label: "Number", value: number }],
    restock_policy: "blank_only_v1" };
  return { line_key, customization };
}

async function main() {
  const db = new PGlite();
  const q = (sql, args) => db.query(sql, args);
  const asRole = async (role, fn) => {
    await db.exec(`set role ${role}`);
    await db.exec(`select set_config('request.jwt.claim.role', '${role}', false)`);
    try { return await fn(); } finally {
      await db.exec("reset role");
      await db.exec("select set_config('request.jwt.claim.role', '', false)");
    }
  };
  try {
    await db.exec(`
      create role anon nologin;
      create role authenticated nologin;
      create role service_role nologin bypassrls;
      create schema auth; create schema extensions;
      -- PGlite omits pgcrypto; model its SHA-256 text digest with core sha256.
      create function extensions.digest(data text, algorithm text) returns bytea
        language sql immutable as $$ select sha256(convert_to(data, 'UTF8')) $$;
      create function auth.role() returns text language sql stable as $$
        select nullif(current_setting('request.jwt.claim.role', true), '') $$;
      create type public.store_entity_status as enum ('draft','published','archived');
      create table public.products (
        id uuid primary key, slug text not null, is_active boolean not null,
        status public.store_entity_status not null, archived_at timestamptz,
        draft_of uuid, catalog_visible boolean not null, product_kind text not null,
        preorder boolean not null default false, customer_input_schema jsonb
      );
      create table public.product_variants (
        id uuid primary key, product_id uuid not null references public.products(id),
        stock integer not null, reserved integer not null default 0
      );
      create table public.carts (id uuid primary key, user_id uuid not null);
      create table public.cart_items (
        id uuid primary key default gen_random_uuid(), cart_id uuid not null references public.carts(id),
        variant_id uuid not null references public.product_variants(id),
        quantity integer not null check (quantity > 0), created_at timestamptz default now(),
        unique (cart_id, variant_id)
      );
      create table public.orders (
        id uuid primary key, user_id uuid, status text not null default 'pending',
        reservation_released boolean not null default false,
        reservation_expires_at timestamptz, commerce_quote jsonb,
        currency text not null default 'MYR', subtotal_cents integer default 0,
        shipping_cents integer default 0, total_cents integer default 0,
        member_tier_snapshot text, member_discount_cents integer default 0,
        signup_discount_cents integer default 0, volume_discount_cents integer default 0,
        bundle_discount_cents integer default 0, discount_code_id uuid,
        reward_code text, updated_at timestamptz default now()
      );
      create table public.order_items (
        id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id),
        variant_id uuid not null references public.product_variants(id),
        quantity integer not null, unit_price_cents integer not null, product_title text not null
      );
      create table public.discount_codes (
        id uuid primary key, status text, code text, starts_at timestamptz,
        ends_at timestamptz, min_subtotal_cents integer, max_uses integer, used_count integer
      );
      create table public.commerce_welcome_claims (user_id uuid, order_id uuid);
      create function public.reserve_commerce_quote_stock(_order_id uuid, _quote jsonb)
      returns void language plpgsql as $$ declare r record; begin
        for r in select (line->>'variant_id')::uuid as id, sum((line->>'quantity')::int) as qty
          from jsonb_array_elements(_quote->'lines') line
          where line->>'inventory_policy'='stock'
          group by line->>'variant_id' order by line->>'variant_id'
        loop
          update public.product_variants set reserved = reserved + r.qty
            where id = r.id and stock - reserved >= r.qty;
          if not found then raise exception 'INSUFFICIENT_STOCK'; end if;
        end loop;
        update public.orders set reservation_expires_at = now() + interval '30 minutes'
          where id = _order_id;
      end $$;
      grant usage on schema auth, extensions to service_role, authenticated, anon;
      grant execute on function auth.role() to service_role, authenticated, anon;
      grant all on public.products, public.product_variants, public.carts,
        public.cart_items, public.orders, public.order_items, public.discount_codes,
        public.commerce_welcome_claims to service_role;
      grant select, insert, update on public.cart_items to authenticated;
    `);
    await q(`insert into public.products (id,slug,is_active,status,catalog_visible,product_kind,customer_input_schema)
      values ($1,'ilwir-obsidian-energy',true,'published',true,'physical',$2::jsonb)`,
      [PRODUCT, JSON.stringify(config)]);
    await q("insert into public.product_variants(id,product_id,stock) values ($1,$2,2)", [VARIANT, PRODUCT]);
    await q("insert into public.carts values ($1,$2)", [CART, USER]);
    const migration = readFileSync(path.join(__dirname, "..", "supabase", "migrations",
      "20260926161000_store_personalized_commerce_lines.sql"), "utf8");
    await db.exec(migration);
    for (const [values, expected] of [
      [{ personalization_mode: "standard" }, true],
      [{ personalization_mode: "number_only", player_number: "07" }, true],
      [{ personalization_mode: "name_number", printed_name: "YUSUF", player_number: "07" }, true],
      [{ personalization_mode: "standard", printed_name: "YUSUF" }, false],
      [{ personalization_mode: "name_number", printed_name: "yusuf", player_number: "07" }, false],
      [{ personalization_mode: "name_number", printed_name: "يوسف", player_number: "07" }, false],
      [{ personalization_mode: "name_number", printed_name: "YUSUF", player_number: "100" }, false],
      [{ personalization_mode: "name_number", printed_name: "YUSUF", player_number: "07", extra: "x" }, false],
    ]) {
      const result = (await q("select public.store_inputs_match_config($1::jsonb,$2::jsonb) as valid",
        [JSON.stringify(config), JSON.stringify(values)])).rows[0].valid;
      assert.equal(result, expected, JSON.stringify(values));
    }
    const yusuf = configured("YUSUF", "07");
    const ali = configured("ALI", "10");
    const invalidName = configured("<SCRIPT>", "07");
    await asRole("authenticated", async () => {
      await assert.rejects(q("insert into public.cart_items(cart_id,variant_id,quantity) values ($1,$2,1)",
        [CART, VARIANT]), /CART_INPUTS_REQUIRED/);
      await assert.rejects(q(`insert into public.cart_items
        (cart_id,variant_id,quantity,line_key,customer_input_snapshot)
        values ($1,$2,1,$3,$4::jsonb)`, [CART, VARIANT, "a".repeat(64), JSON.stringify(yusuf.customization)]),
      /IDENTITY_MISMATCH/);
      await assert.rejects(q(`insert into public.cart_items
        (cart_id,variant_id,quantity,line_key,customer_input_snapshot)
        values ($1,$2,1,$3,$4::jsonb)`, [CART, VARIANT, invalidName.line_key,
          JSON.stringify(invalidName.customization)]), /CART_INPUTS_INVALID/);
    });
    await asRole("service_role", async () => {
      for (const item of [yusuf, ali]) {
        await q(`select public.add_store_cart_line($1,$2,$3,1,$4,$5::jsonb)`,
          [CART, USER, VARIANT, item.line_key, JSON.stringify(item.customization)]);
      }
      const rows = (await q("select line_key, quantity from public.cart_items order by line_key")).rows;
      assert.equal(rows.length, 2);
      assert.deepEqual(rows.map((row) => row.quantity), [1, 1]);
      await assert.rejects(q(`select public.add_store_cart_line($1,$2,$3,1,$4,$5::jsonb)`,
        [CART, USER, VARIANT, yusuf.line_key, JSON.stringify(yusuf.customization)]), /INSUFFICIENT_STOCK/);
      await assert.rejects(q(`select public.add_store_cart_line($1,$2,$3,1,$4,$5::jsonb)`,
        [CART, "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", VARIANT, yusuf.line_key,
          JSON.stringify(yusuf.customization)]), /OWNERSHIP_MISMATCH/);
    });
    await q("insert into public.orders(id,currency) values ($1,'MYR')", [ORDER]);
    await assert.rejects(q(`insert into public.order_items
      (order_id,variant_id,quantity,unit_price_cents,product_title,line_key,customer_input_snapshot)
      values ($1,$2,1,9900,'Kit',$3,$4::jsonb)`, [ORDER, VARIANT,
        invalidName.line_key, JSON.stringify(invalidName.customization)]), /ORDER_INPUTS_INVALID/);
    for (const item of [yusuf, ali]) {
      await q(`insert into public.order_items
        (order_id,variant_id,quantity,unit_price_cents,product_title,line_key,customer_input_snapshot)
        values ($1,$2,1,9900,'Kit',$3,$4::jsonb)`,
      [ORDER, VARIANT, item.line_key, JSON.stringify(item.customization)]);
    }
    const quote = {
      quote_version: "2026-09-27.2", quote_hash: "a".repeat(64), currency: "MYR",
      lines: [yusuf, ali].map((item) => ({ variant_id: VARIANT, product_id: PRODUCT,
        product_kind: "physical", preorder: false, quantity: 1, unit_price_cents: 9900,
        currency: "MYR", line_key: item.line_key, customization: item.customization,
        base_line_cents: 9900, product_discount_cents: 0, eligible_line_cents: 9900,
        inventory_policy: "stock" })),
      base_subtotal_cents: 19800, eligible_order_subtotal_cents: 19800,
      product_discounts: [], order_discounts: [], shipping_discounts: [],
      shipping_cents: 0, shipping_discount_cents: 0, tax_cents: 0,
      grand_total_cents: 19800, payable_shipping_cents: 0,
      merchandise_total_cents: 19800, membership_snapshot: { tier: "free" },
    };
    await asRole("service_role", async () => {
      const tampered = structuredClone(quote);
      tampered.lines[1].customization.values.player_number = "11";
      await assert.rejects(q("select public.finalize_personalized_commerce_quote($1,$2::jsonb)",
        [ORDER, JSON.stringify(tampered)]), /ITEMS_CHANGED/);
      const saved = (await q("select public.finalize_personalized_commerce_quote($1,$2::jsonb) as q",
        [ORDER, JSON.stringify(quote)])).rows[0].q;
      assert.equal(saved.lines.length, 2);
      assert.equal((await q("select reserved from public.product_variants where id=$1", [VARIANT])).rows[0].reserved, 2);
      const replay = (await q("select public.finalize_personalized_commerce_quote($1,$2::jsonb) as q",
        [ORDER, JSON.stringify(quote)])).rows[0].q;
      assert.deepEqual(replay, saved);
    });
    const legacyOrder = "77777777-7777-7777-7777-777777777777";
    await q("update public.products set customer_input_schema=null where id=$1", [PRODUCT]);
    await q("insert into public.orders(id,currency) values ($1,'MYR')", [legacyOrder]);
    await q(`insert into public.order_items(order_id,variant_id,quantity,unit_price_cents,product_title)
      values ($1,$2,1,9900,'Kit')`, [legacyOrder, VARIANT]);
    await q("update public.products set customer_input_schema=$2::jsonb where id=$1",
      [PRODUCT, JSON.stringify(config)]);
    await assert.rejects(q("update public.orders set commerce_quote=$2::jsonb where id=$1",
      [legacyOrder, JSON.stringify(quote)]), /COMMERCE_INPUTS_CHANGED/);
    if (process.argv.includes('--manufacturing')) {
      await db.exec(`
        alter table public.orders add column stock_restored boolean not null default false;
        alter table public.order_items add column variant_label text;
        alter table public.order_items add column package_snapshot jsonb;
        create table public.user_roles(user_id uuid,role text);
        create table public.refund_requests(order_id uuid,status text);
        create table public.store_audit_log(actor uuid,action text,entity text,entity_id uuid,
          before jsonb,after jsonb);
      `);
      const d4 = readFileSync(path.join(__dirname, '..', 'supabase', 'migrations',
        '20260926162000_store_personalization_manufacturing.sql'), 'utf8');
      await db.exec(d4);
      const existing = (await q('select manufacturing_tracked from public.order_items where order_id=$1',
        [ORDER])).rows;
      assert.equal(existing.length, 2);
      assert.ok(existing.every((row) => row.manufacturing_tracked === false));
      const postD4Order = '88888888-8888-4888-8888-888888888888';
      await q("insert into public.orders(id,currency) values ($1,'MYR')", [postD4Order]);
      await q(`insert into public.order_items(order_id,variant_id,quantity,unit_price_cents,
        product_title,line_key,customer_input_snapshot)
        values ($1,$2,1,9900,'Kit',$3,$4::jsonb)`,
      [postD4Order, VARIANT, yusuf.line_key, JSON.stringify(yusuf.customization)]);
      assert.equal((await q('select manufacturing_tracked from public.order_items where order_id=$1',
        [postD4Order])).rows[0].manufacturing_tracked, true);
      console.log('PASS: D2 actual order configuration guard + D4 new/legacy boundary');
    }
    console.log("PASS: same-SKU lines, cart guard/CAS, ownership, quote match and summed reservation");
  } finally { await db.close(); }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });

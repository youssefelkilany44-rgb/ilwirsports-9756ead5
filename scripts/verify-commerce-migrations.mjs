// Disposable SQL behavior tests. No environment credentials or production connections.
// PGlite has one connection: these tests do NOT certify concurrent session locking.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const { PGlite } = await import(new URL(".qa/commerce-sql-runtime/node_modules/@electric-sql/pglite/dist/index.js", root).href);
const db = new PGlite();
const migrations = [
  "20260906110000_commerce_quote_snapshot.sql",
  "20260906111000_store_payment_attempts.sql",
  "20260906112000_commerce_inventory_scope.sql",
  "20260907040000_products_public_read_anon.sql",
];
const sql = (path) => readFile(new URL(path, root), "utf8");
const user = "10000000-0000-4000-8000-000000000001";
const other = "10000000-0000-4000-8000-000000000002";
const product = "fcab8016-5601-4470-92fe-851983087dfb";
const variant = "20000000-0000-4000-8000-000000000001";
const orderId = "30000000-0000-4000-8000-000000000001";
const order2 = "30000000-0000-4000-8000-000000000002";
const promo = "40000000-0000-4000-8000-000000000001";
let count = 0;

async function row(query, params = []) { return (await db.query(query, params)).rows[0]; }
async function role(name, uid = "") {
  assert.ok(["service_role", "authenticated", "anon", "postgres"].includes(name));
  await db.exec(`RESET ROLE; SET ROLE ${name}`);
  await db.query("SELECT set_config('request.jwt.claim.role', $1, false), set_config('request.jwt.claim.sub', $2, false)", [name, uid]);
}
async function rejects(query, params, message) {
  await db.exec("SAVEPOINT negative_control");
  let caught;
  try { await db.query(query, params); } catch (error) { caught = error; }
  await db.exec("ROLLBACK TO SAVEPOINT negative_control; RELEASE SAVEPOINT negative_control");
  assert.ok(caught, `Expected rejection: ${message}`);
  assert.match(caught.message, message);
}
function quote({ quantity = 1, policy = "stock", welcome = false, promotion = false } = {}) {
  const subtotal = quantity * 7900;
  const discount = welcome || promotion ? subtotal / 10 : 0;
  return {
    quote_version: "2026-09-06.1", quote_hash: "a".repeat(64), currency: "MYR",
    lines: [{ variant_id: variant, product_id: product, product_kind: policy === "digital" ? "power_up" : "physical",
      preorder: policy === "preorder", inventory_policy: policy, quantity, unit_price_cents: 7900,
      base_line_cents: subtotal, product_discount_cents: 0, eligible_line_cents: subtotal }],
    base_subtotal_cents: subtotal, eligible_order_subtotal_cents: subtotal,
    product_discounts: [], order_discounts: discount ? [{ rule_id: "qa-rule", source: welcome ? "welcome" : "promo", amount_cents: discount }] : [],
    shipping_cents: 0, shipping_discount_cents: 0, shipping_discounts: [], tax_cents: 0,
    grand_total_cents: subtotal - discount, merchandise_total_cents: subtotal - discount, payable_shipping_cents: 0,
    membership_snapshot: { tier: "free", welcome_eligible: welcome },
    ...(promotion ? { promotion: { code: "QA_PROMO", discount_code_id: promo } } : {}),
  };
}
async function draft(id = orderId, owner = user, quantity = 1) {
  await db.query("INSERT INTO orders(id,user_id,status,currency,payment_mode,guest_token,guest_email,guest_expires_at) VALUES($1,$2,'pending','MYR','sandbox',CASE WHEN $2::uuid IS NULL THEN gen_random_uuid() ELSE NULL END,CASE WHEN $2::uuid IS NULL THEN 'qa@example.test' ELSE NULL END,now()+interval '1 day')", [id, owner]);
  await db.query("INSERT INTO order_items(order_id,variant_id,product_title,quantity,unit_price_cents) VALUES($1,$2,'QA', $3,7900)", [id, variant, quantity]);
}
async function finalize(id = orderId, q = quote()) {
  return row("SELECT finalize_commerce_quote($1,$2::jsonb) AS quote", [id, JSON.stringify(q)]);
}
async function begin(id = orderId) {
  return (await row("SELECT begin_store_payment_attempt($1,'sandbox',$2) AS attempt", [id, "a".repeat(64)])).attempt;
}
async function test(name, fn) {
  await db.exec("BEGIN");
  try {
    await role("service_role");
    await db.query("INSERT INTO auth.users(id) VALUES($1),($2)", [user, other]);
    await db.query("INSERT INTO product_variants(id,product_id,stock,reserved) VALUES($1,$2,5,0)", [variant, product]);
    await fn();
    console.log(`PASS ${++count} ${name}`);
  } finally { await db.exec("ROLLBACK; RESET ROLE"); }
}

try {
  await db.exec(await sql("scripts/fixtures/commerce-schema.sql"));
  // Negative control: pre-existing column grants must not survive the boundary.
  await db.exec("GRANT SELECT(metadata), UPDATE(metadata) ON products TO anon, authenticated");
  await db.exec(await sql("scripts/fixtures/commerce-production-triggers.sql"));
  await db.exec(await sql("supabase/migrations/20260823180000_discount_code_atomic_redemption.sql"));
  // Shape/count compatibility, not a copy or proof of production order contents.
  await db.exec(`INSERT INTO auth.users(id) VALUES('90000000-0000-4000-8000-000000000001');
    INSERT INTO orders(id,user_id,status,total_cents)
      SELECT ('90000000-0000-4000-8001-'||lpad(n::text,12,'0'))::uuid,
        '90000000-0000-4000-8000-000000000001','paid',n*100 FROM generate_series(1,48) n;
    INSERT INTO payments(order_id,user_id,provider,amount_cents,status)
      SELECT id,user_id,'hitpay',total_cents,'succeeded' FROM orders ORDER BY id LIMIT 14`);
  const history = await row(`SELECT
    (SELECT jsonb_agg(to_jsonb(o)-'commerce_quote' ORDER BY id) FROM orders o) AS orders,
    (SELECT jsonb_agg(to_jsonb(p) ORDER BY id) FROM payments p) AS payments`);
  for (const migration of migrations) await db.exec(await sql(`supabase/migrations/${migration}`));
  // Replay must preserve existing objects and succeed without dropping histories.
  for (const migration of migrations) await db.exec(await sql(`supabase/migrations/${migration}`));
  assert.deepEqual(await row(`SELECT
    (SELECT jsonb_agg(to_jsonb(o)-'commerce_quote' ORDER BY id) FROM orders o) AS orders,
    (SELECT jsonb_agg(to_jsonb(p) ORDER BY id) FROM payments p) AS payments`), history);
  console.log("PASS migration set applies and replays on the documented partial schema fixture");

  await test("snapshot, stock hold and immutable items commit together", async () => {
    await draft(); await finalize();
    assert.equal((await row("SELECT reserved FROM product_variants WHERE id=$1", [variant])).reserved, 1);
    assert.equal((await row("SELECT total_cents FROM orders WHERE id=$1", [orderId])).total_cents, 7900);
    await rejects("UPDATE order_items SET quantity=2 WHERE order_id=$1", [orderId], /ITEMS_IMMUTABLE/);
    await rejects("UPDATE orders SET total_cents=1 WHERE id=$1", [orderId], /QUOTE_IMMUTABLE/);
  });
  await test("finalization retry neither reserves nor redeems twice", async () => {
    await draft(); await finalize(); await finalize();
    assert.equal((await row("SELECT reserved FROM product_variants WHERE id=$1", [variant])).reserved, 1);
  });
  await test("stock failure rolls back both promo usage and welcome claim", async () => {
    await draft();
    await db.exec("UPDATE product_variants SET stock=0");
    await db.query("INSERT INTO discount_codes(id,code,status,used_count,max_uses) VALUES($1,'QA_PROMO','published',0,1)", [promo]);
    await rejects("SELECT finalize_commerce_quote($1,$2::jsonb)", [orderId, JSON.stringify(quote({ welcome: true, promotion: true }))], /INSUFFICIENT_STOCK/);
    assert.equal((await row("SELECT used_count FROM discount_codes WHERE id=$1", [promo])).used_count, 0);
    assert.equal((await row("SELECT count(*)::int AS n FROM commerce_welcome_claims")).n, 0);
    assert.equal((await row("SELECT commerce_quote FROM orders WHERE id=$1", [orderId])).commerce_quote, null);
  });
  await test("last unit cannot be allocated to two different orders", async () => {
    await db.exec("UPDATE product_variants SET stock=1");
    await draft(); await draft(order2); await finalize();
    await rejects("SELECT finalize_commerce_quote($1,$2::jsonb)", [order2, JSON.stringify(quote())], /INSUFFICIENT_STOCK/);
    assert.equal((await row("SELECT reserved FROM product_variants WHERE id=$1", [variant])).reserved, 1);
  });
  await test("quote policy survives mutable product preorder changes", async () => {
    await draft(); await db.exec("UPDATE products SET preorder=true"); await finalize();
    assert.equal((await row("SELECT reserved FROM product_variants WHERE id=$1", [variant])).reserved, 1);
    await db.query("UPDATE orders SET status='paid' WHERE id=$1", [orderId]);
    assert.deepEqual(await row("SELECT stock,reserved FROM product_variants WHERE id=$1", [variant]), { stock: 4, reserved: 0 });
  });
  for (const policy of ["digital", "preorder"]) await test(`${policy} quotes never decrement physical inventory`, async () => {
    await draft(); await finalize(orderId, quote({ policy }));
    await db.query("UPDATE orders SET status='paid' WHERE id=$1", [orderId]);
    assert.deepEqual(await row("SELECT stock,reserved FROM product_variants WHERE id=$1", [variant]), { stock: 5, reserved: 0 });
  });
  await test("paid replay is stock-idempotent and terminal cancellation denied", async () => {
    await draft(); await finalize();
    await db.query("UPDATE orders SET status='paid' WHERE id=$1", [orderId]);
    await db.query("UPDATE orders SET status='paid' WHERE id=$1", [orderId]);
    assert.deepEqual(await row("SELECT stock,reserved FROM product_variants WHERE id=$1", [variant]), { stock: 4, reserved: 0 });
    await rejects("UPDATE orders SET status='cancelled' WHERE id=$1", [orderId], /REFUND_FLOW/);
  });
  await test("cancel releases a hold once, while preserving quote", async () => {
    await draft(); await finalize();
    await db.query("UPDATE orders SET status='cancelled' WHERE id=$1", [orderId]);
    await db.query("UPDATE orders SET status='failed' WHERE id=$1", [orderId]);
    assert.deepEqual(await row("SELECT stock,reserved FROM product_variants WHERE id=$1", [variant]), { stock: 5, reserved: 0 });
    assert.ok((await row("SELECT commerce_quote FROM orders WHERE id=$1", [orderId])).commerce_quote);
  });
  await test("late payment needs reconciliation and cannot consume released stock", async () => {
    await draft(); await finalize();
    await db.query("UPDATE orders SET reservation_expires_at=now()-interval '1 minute' WHERE id=$1", [orderId]);
    await rejects("UPDATE orders SET status='paid' WHERE id=$1", [orderId], /RECONCILIATION/);
  });
  await test("legacy competition order without merchandise or hold can become paid", async () => {
    await db.query("INSERT INTO orders(id,user_id,status) VALUES($1,$2,'pending')", [orderId, user]);
    await db.query("UPDATE orders SET status='paid' WHERE id=$1", [orderId]);
    assert.equal((await row("SELECT status FROM orders WHERE id=$1", [orderId])).status, "paid");
  });
  await test("legacy reserved merchandise consumes only its hold", async () => {
    await draft(); await db.query("SELECT reserve_order_stock($1)", [orderId]);
    await db.query("UPDATE orders SET status='paid' WHERE id=$1", [orderId]);
    assert.deepEqual(await row("SELECT stock,reserved FROM product_variants WHERE id=$1", [variant]), { stock: 4, reserved: 0 });
  });
  await test("welcome uniqueness persists after paid and releases on cancellation", async () => {
    await draft(); await draft(order2); await finalize(orderId, quote({ welcome: true }));
    await rejects("SELECT finalize_commerce_quote($1,$2::jsonb)", [order2, JSON.stringify(quote({ welcome: true }))], /duplicate key/);
    await db.query("UPDATE orders SET status='cancelled' WHERE id=$1", [orderId]);
    await finalize(order2, quote({ welcome: true }));
    assert.equal((await row("SELECT order_id FROM commerce_welcome_claims WHERE user_id=$1", [user])).order_id, order2);
  });
  await test("completed first purchase cannot obtain another welcome benefit", async () => {
    await draft(); await finalize(orderId, quote({ welcome: true }));
    await db.query("UPDATE orders SET status='paid' WHERE id=$1", [orderId]);
    await draft(order2);
    await rejects("SELECT finalize_commerce_quote($1,$2::jsonb)", [order2, JSON.stringify(quote({ welcome: true }))], /WELCOME_ALREADY_USED/);
  });
  await test("promo cap, cancellation release, and duplicate cancellation are exact", async () => {
    await db.query("INSERT INTO discount_codes(id,code,status,used_count,max_uses) VALUES($1,'QA_PROMO','published',0,1)", [promo]);
    await draft(); await draft(order2); await finalize(orderId, quote({ promotion: true }));
    await finalize(orderId, quote({ promotion: true }));
    assert.equal((await row("SELECT used_count FROM discount_codes WHERE id=$1", [promo])).used_count, 1);
    await rejects("SELECT finalize_commerce_quote($1,$2::jsonb)", [order2, JSON.stringify(quote({ promotion: true }))], /PROMO_NO_LONGER_ELIGIBLE/);
    await db.query("UPDATE orders SET status='cancelled' WHERE id=$1", [orderId]);
    await db.query("UPDATE orders SET status='failed' WHERE id=$1", [orderId]);
    assert.equal((await row("SELECT used_count FROM discount_codes WHERE id=$1", [promo])).used_count, 0);
    await finalize(order2, quote({ promotion: true }));
    assert.equal((await row("SELECT used_count FROM discount_codes WHERE id=$1", [promo])).used_count, 1);
  });
  await test("guest payment ledger is persisted once before attempt is ready", async () => {
    await draft(orderId, null); await finalize();
    const a = await begin(); const retry = await begin();
    assert.equal(a.claimed, true); assert.equal(retry.claimed, false);
    assert.equal(a.attempt_token, retry.attempt_token);
    const params = [orderId, a.attempt_token];
    const query = "SELECT complete_store_payment_attempt($1,'sandbox',$2,'qa-provider','https://sandbox.hit-pay.com/pay/qa') AS payment";
    const paid = await row(query, params); assert.deepEqual(await row(query, params), paid);
    assert.equal((await row("SELECT count(*)::int AS n FROM payments WHERE order_id=$1", [orderId])).n, 1);
    assert.equal((await row("SELECT user_id FROM payments WHERE id=$1", [paid.payment])).user_id, null);
    assert.equal((await begin()).payment_id, paid.payment);
  });
  await test("payment cannot switch mode or use a different quote hash", async () => {
    await draft(); await finalize(); await begin();
    await rejects("SELECT begin_store_payment_attempt($1,'live',$2)", [orderId, "a".repeat(64)], /NOT_PAYABLE/);
    await rejects("SELECT begin_store_payment_attempt($1,'sandbox',$2)", [orderId, "b".repeat(64)], /NOT_PAYABLE/);
  });
  await test("provider response after expiry is retained for reconciliation", async () => {
    await draft(); await finalize(); const a = await begin();
    await db.query("UPDATE orders SET status='abandoned' WHERE id=$1", [orderId]);
    await row("SELECT complete_store_payment_attempt($1,'sandbox',$2,'qa-late','https://sandbox.hit-pay.com/pay/qa')", [orderId, a.attempt_token]);
    assert.equal((await row("SELECT count(*)::int AS n FROM payments WHERE order_id=$1", [orderId])).n, 1);
    await rejects("SELECT begin_store_payment_attempt($1,'sandbox',$2)", [orderId, "a".repeat(64)], /NOT_PAYABLE/);
  });
  await test("snapshot cannot transfer ownership or payment mode", async () => {
    await draft(); await finalize();
    await rejects("UPDATE orders SET user_id=$2 WHERE id=$1", [orderId, other], /QUOTE_IMMUTABLE/);
    await rejects("UPDATE orders SET payment_mode='live' WHERE id=$1", [orderId], /QUOTE_IMMUTABLE/);
    await rejects("INSERT INTO payments(order_id,user_id,provider,amount_cents,currency,status) VALUES($1,$2,'hitpay',7900,'MYR','pending')", [orderId, other], /OWNER_MISMATCH/);
  });
  await test("anonymous and authenticated callers cannot invoke quote/payment write RPCs", async () => {
    await draft();
    for (const name of ["anon", "authenticated"]) {
      await role(name, name === "authenticated" ? user : "");
      await rejects("SELECT finalize_commerce_quote($1,$2::jsonb)", [orderId, JSON.stringify(quote())], /permission denied/);
      await rejects("SELECT begin_store_payment_attempt($1,'sandbox',$2)", [orderId, "a".repeat(64)], /permission denied/);
      await rejects("SELECT reserve_commerce_quote_stock($1,$2::jsonb)", [orderId, JSON.stringify(quote())], /permission denied/);
      await rejects("SELECT release_discount_code($1)", [promo], /permission denied/);
      await rejects("SELECT redeem_discount_code($1)", [promo], /permission denied/);
      await rejects("SELECT release_expired_reservations()", [], /permission denied/);
    }
  });
  await test("guest private rows and attempts are not visible to another customer", async () => {
    await draft(orderId, null); await finalize(); await begin();
    await role("authenticated", other);
    assert.equal((await row("SELECT count(*)::int AS n FROM orders")).n, 0);
    assert.equal((await row("SELECT count(*)::int AS n FROM payments")).n, 0);
    await rejects("SELECT * FROM store_payment_attempts", [], /permission denied/);
    await rejects("SELECT reserve_order_stock($1)", [orderId], /FORBIDDEN/);
  });
  await test("customer cannot mutate a quoted order through permissive legacy update RLS", async () => {
    await draft(); await finalize(); await role("authenticated", user);
    await rejects("UPDATE orders SET reservation_released=true WHERE id=$1", [orderId], /SERVER_ONLY/);
  });
  await test("mismatched line cents fail before any inventory movement", async () => {
    await draft(); const q = quote(); q.lines[0].product_discount_cents = 1;
    await rejects("SELECT finalize_commerce_quote($1,$2::jsonb)", [orderId, JSON.stringify(q)], /QUOTE_INVALID/);
    assert.equal((await row("SELECT reserved FROM product_variants WHERE id=$1", [variant])).reserved, 0);
  });
  await test("database cron can expire quoted holds without a JWT and leaves paid orders intact", async () => {
    await draft(); await draft(order2); await finalize(); await finalize(order2);
    await db.query("UPDATE orders SET status='paid' WHERE id=$1", [order2]);
    await db.exec("UPDATE orders SET reservation_expires_at=now()-interval '1 minute'");
    await role("postgres");
    await db.exec("SELECT set_config('request.jwt.claim.role','',false)");
    await db.exec("SELECT release_expired_reservations()");
    assert.equal((await row("SELECT status FROM orders WHERE id=$1", [orderId])).status, "abandoned");
    assert.equal((await row("SELECT status FROM orders WHERE id=$1", [order2])).status, "paid");
    assert.deepEqual(await row("SELECT stock,reserved FROM product_variants WHERE id=$1", [variant]), { stock: 4, reserved: 0 });
    assert.equal((await row("SELECT current_setting('request.jwt.claim.role',true) AS role")).role, "");
  });
  await test("sweeper failure restores caller settings and rolls back release", async () => {
    await draft(); await finalize();
    await db.exec("UPDATE product_variants SET reserved=0; UPDATE orders SET reservation_expires_at=now()-interval '1 minute'");
    await role("postgres"); await db.exec("SELECT set_config('request.jwt.claim.role','',false)");
    await rejects("SELECT release_expired_reservations()", [], /RESERVATION_RECONCILIATION_REQUIRED/);
    assert.equal((await row("SELECT current_setting('request.jwt.claim.role',true) AS role")).role, "");
    assert.equal((await row("SELECT status FROM orders WHERE id=$1", [orderId])).status, "pending");
  });
  await test("legacy pricing trigger runs before finalization but cannot reprice the snapshot", async () => {
    await db.exec("INSERT INTO shipping_rates(region,rate_cents,free_above_cents) VALUES('MY',900,20000)");
    await draft();
    assert.equal((await row("SELECT total_cents FROM orders WHERE id=$1", [orderId])).total_cents, 8800);
    await finalize();
    assert.equal((await row("SELECT total_cents FROM orders WHERE id=$1", [orderId])).total_cents, 7900);
    await db.query("UPDATE orders SET status='paid' WHERE id=$1", [orderId]);
    assert.equal((await row("SELECT total_cents FROM orders WHERE id=$1", [orderId])).total_cents, 7900);
  });
  await test("Flex entry commission snapshot survives a legacy payment transition", async () => {
    await db.query("INSERT INTO leagues(id,organizer_user_id,commission_rate_bps) VALUES($1,$2,1000)", [product,user]);
    await db.query("INSERT INTO league_seasons(id,league_id) VALUES($1,$1)", [product]);
    await db.query("INSERT INTO orders(id,user_id,notes,total_cents) VALUES($1,$2,$3,5000)", [orderId,user,`flex_entry:${product}`]);
    await db.query("UPDATE orders SET status='paid' WHERE id=$1", [orderId]);
    assert.deepEqual(await row("SELECT total_cents,commission_cents,net_to_organizer_cents FROM orders WHERE id=$1", [orderId]),
      { total_cents: 5000, commission_cents: 500, net_to_organizer_cents: 4500 });
  });
  await test("public catalogue exposes only released rows, to guests and signed-in customers alike", async () => {
    await db.exec(`INSERT INTO products(slug,title,price_cents,is_active,status,archived_at,draft_of,publish_at,catalog_visible,product_kind) VALUES
      ('inactive','QA',100,false,'published',null,null,null,true,'physical'),
      ('draft','QA',100,true,'draft',null,null,null,true,'physical'),
      ('scheduled','QA',100,true,'scheduled',null,null,null,true,'physical'),
      ('archived','QA',100,true,'published',now(),null,null,true,'physical'),
      ('revision','QA',100,true,'published',null,'${product}',null,true,'physical'),
      ('future','QA',100,true,'published',null,null,now()+interval '1 day',true,'physical'),
      ('hidden','QA',100,true,'published',null,null,null,false,'physical'),
      ('power-up','QA',100,true,'published',null,null,null,false,'power_up')`);
    assert.equal((await row("SELECT count(*)::int AS n FROM products")).n,9);
    // POSITIVE control first: a boundary that returns nothing to everybody would
    // otherwise satisfy every privacy assertion below.
    for (const caller of ["anon", "authenticated"]) {
      await role(caller, caller === "authenticated" ? user : "");
      assert.deepEqual(
        (await db.query("SELECT slug FROM store_public_products ORDER BY slug")).rows.map(r=>r.slug),
        ['ilwir-obsidian-energy','power-up'],
        `${caller} must see exactly the released catalogue`);
      // The raw model is closed to BOTH. Signing in is not a privilege here.
      await rejects("SELECT id FROM products", [], /permission denied/);
      await rejects("SELECT metadata FROM products", [], /permission denied/);
      await rejects("SELECT id FROM product_variants", [], /permission denied/);
      await rejects("SELECT id FROM product_images", [], /permission denied/);
      await rejects("SELECT id FROM product_packages", [], /permission denied/);
      await rejects("UPDATE products SET price_cents=0", [], /permission denied/);
      await rejects("DELETE FROM products", [], /permission denied/);
      await rejects("INSERT INTO products(slug,title,price_cents) VALUES('illegal','QA',0)", [], /permission denied/);
      // ...and the contract itself is read-only.
      await rejects("UPDATE store_public_products SET price_cents=0", [], /permission denied|cannot update/);
      await rejects("DELETE FROM store_public_products", [], /permission denied|cannot delete/);
    }
    await role("service_role");
    assert.equal((await row("SELECT count(*)::int AS n FROM products")).n, 9, "service_role keeps the whole private model");
  });
  await test("public catalogue children never outlive their parent's privacy", async () => {
    const draftProduct = "fcab8016-5601-4470-92fe-851983087dcc";
    await db.query("INSERT INTO products(id,slug,title,price_cents,status) VALUES($1,'secret-drop','QA',100,'draft')", [draftProduct]);
    await db.query("INSERT INTO product_images(product_id,url) VALUES($1,'https://leak.test/draft.png'),($2,'https://cdn.test/live.png')", [draftProduct, product]);
    await db.query("INSERT INTO product_packages(product_id,code,title) VALUES($1,'SECRET','Unannounced'),($2,'KIT','Kit')", [draftProduct, product]);
    await db.query("INSERT INTO product_variants(product_id,sku,stock) VALUES($1,'SECRET-1',3)", [draftProduct]);
    await role("anon");
    assert.deepEqual((await db.query("SELECT url FROM store_public_product_images ORDER BY url")).rows.map(r=>r.url), ['https://cdn.test/live.png']);
    assert.deepEqual((await db.query("SELECT code FROM store_public_product_packages")).rows.map(r=>r.code), ['KIT']);
    assert.equal((await db.query("SELECT sku FROM store_public_product_variants WHERE sku='SECRET-1'")).rows.length, 0);
    // The released variant IS visible, so the assertion above is not vacuous.
    assert.equal((await db.query("SELECT id FROM store_public_product_variants WHERE product_id=$1", [product])).rows.length, 1);
    // reserved is operational, not a customer fact: it must not be selectable.
    await rejects("SELECT reserved FROM store_public_product_variants", [], /does not exist/);
  });
  await test("the contract does not carry the columns that describe editing history", async () => {
    await role("anon");
    for (const column of ["version_id", "draft_of", "archived_at"]) {
      await rejects(`SELECT ${column} FROM store_public_products`, [], /does not exist/);
    }
  });
  if (process.argv.includes("--release-precheck")) {
    await test("public catalogue must not disclose importer/admin metadata", async () => {
      await db.query("UPDATE products SET metadata=$2::jsonb WHERE id=$1", [product,
        JSON.stringify({
          benefits: ["Public benefit"], limited: true, seo_title: "Public title",
          size_chart: { headers: ["Size"], rows: [["M"]], note: "Public note", supplier_ref: "PRIVATE-SKU" },
          imported_from: "https://supplier.example.test/private", trace_id: "qa-internal-trace",
          image_rights: { license: "internal-only" }, cost_cents: 1234,
          seo_keywords: "not-an-array",
        })]);
      assert.equal((await row("SELECT metadata FROM products WHERE id=$1", [product])).metadata.trace_id, "qa-internal-trace",
        "the private model must KEEP provenance - the boundary hides it, it does not delete it");
      for (const caller of ["anon", "authenticated"]) {
        await role(caller, caller === "authenticated" ? user : "");
        const exposed = (await row("SELECT metadata FROM store_public_products WHERE id=$1", [product])).metadata;
        assert.equal(exposed.trace_id, undefined, "PUBLIC_CATALOGUE_EXPOSES_INTERNAL_METADATA");
        assert.equal(exposed.imported_from, undefined, "PUBLIC_CATALOGUE_EXPOSES_IMPORT_PROVENANCE");
        assert.equal(exposed.image_rights, undefined, "PUBLIC_CATALOGUE_EXPOSES_IMAGE_RIGHTS");
        assert.equal(exposed.cost_cents, undefined, "PUBLIC_CATALOGUE_EXPOSES_COST");
        // Allowlisted keys survive, so this is not an empty object passing by luck.
        assert.deepEqual(exposed.benefits, ["Public benefit"]);
        assert.equal(exposed.limited, true);
        assert.equal(exposed.seo_title, "Public title");
        // Type-checked: a mistyped public key is dropped, not forwarded.
        assert.equal(exposed.seo_keywords, undefined, "PUBLIC_CATALOGUE_SKIPS_TYPE_VALIDATION");
        // Nested allowlist: size_chart is rebuilt field by field, not filtered.
        assert.deepEqual(exposed.size_chart,
          { headers: ["Size"], rows: [["M"]], note: "Public note" },
          "PUBLIC_CATALOGUE_FORWARDS_NESTED_PRIVATE_KEYS");
      }
    });
    await test("a metadata key invented next month is private by default", async () => {
      // The failure mode this closes: an admin field added later is public the
      // moment it is written, because the boundary subtracted known-bad keys
      // instead of constructing known-good ones.
      await db.query("UPDATE products SET metadata=$2::jsonb WHERE id=$1", [product,
        JSON.stringify({ benefits: ["Public benefit"], invented_next_month: "leaked" })]);
      await role("anon");
      const exposed = (await row("SELECT metadata FROM store_public_products WHERE id=$1", [product])).metadata;
      assert.deepEqual(exposed, { benefits: ["Public benefit"] }, "PUBLIC_CATALOGUE_IS_NOT_ALLOWLISTED");
    });
    await test("nested metadata containers cannot carry private objects", async () => {
      await db.query("UPDATE products SET metadata=$2::jsonb WHERE id=$1", [product,
        JSON.stringify({ benefits: ["Public", { trace_id: "secret" }],
          seo_keywords: ["Sport", ["secret"]],
          size_chart: { headers: ["Size"], rows: [[{ supplier_ref: "secret" }]] } })]);
      for (const caller of ["anon", "authenticated"]) {
        await role(caller, caller === "authenticated" ? user : "");
        const exposed = (await row("SELECT metadata FROM store_public_products WHERE id=$1", [product])).metadata;
        assert.deepEqual(exposed, {}, "PUBLIC_CATALOGUE_FORWARDS_UNTYPED_ARRAY_ELEMENTS");
      }
    });
    await test("malformed metadata cannot break the public catalogue", async () => {
      for (const metadata of [[], "not an object", 42, null]) {
        await role("service_role");
        await db.query("UPDATE products SET metadata=$2::jsonb WHERE id=$1", [product, JSON.stringify(metadata)]);
        await role("anon");
        assert.deepEqual((await row("SELECT metadata FROM store_public_products WHERE id=$1", [product])).metadata, {});
      }
    });
    await test("power-up entitlement numbers are constructed, not forwarded", async () => {
      const powerUp = "fcab8016-5601-4470-92fe-851983087daa";
      await db.query(`INSERT INTO products(id,slug,title,price_cents,product_kind,catalog_visible,metadata)
        VALUES($1,'xp-boost','QA',100,'power_up',false,$2::jsonb)`, [powerUp,
        JSON.stringify({ power_up: { multiplier: 2, duration_hours: 24, internal_cost_cents: 900, grant_rpc: "admin_grant" } })]);
      await role("anon");
      const exposed = (await row("SELECT metadata FROM store_public_products WHERE id=$1", [powerUp])).metadata;
      assert.deepEqual(exposed.power_up, { multiplier: 2, duration_hours: 24 });
    });
  }
  console.log(`PASS ${count} SQL behavior cases. Partial fixture only; multi-session concurrency and production schema remain UNVERIFIED.`);
} catch (error) {
  console.error("FAIL", error.code ?? "assertion", error.message, error.where ?? "");
  process.exitCode = 1;
} finally { await db.close(); }

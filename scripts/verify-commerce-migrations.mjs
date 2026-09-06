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
  await db.exec(await sql("supabase/migrations/20260823180000_discount_code_atomic_redemption.sql"));
  for (const migration of migrations) await db.exec(await sql(`supabase/migrations/${migration}`));
  // Replay must preserve existing objects and succeed without dropping histories.
  for (const migration of migrations) await db.exec(await sql(`supabase/migrations/${migration}`));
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
    assert.equal((await row("SELECT count(*)::int AS n FROM payments")).n, 1);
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
    assert.equal((await row("SELECT count(*)::int AS n FROM payments")).n, 1);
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
  console.log(`PASS ${count} SQL behavior cases. Partial fixture only; multi-session concurrency and production schema remain UNVERIFIED.`);
} catch (error) {
  console.error("FAIL", error.code ?? "assertion", error.message, error.where ?? "");
  process.exitCode = 1;
} finally { await db.close(); }

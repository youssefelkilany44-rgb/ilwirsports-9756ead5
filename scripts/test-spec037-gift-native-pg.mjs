#!/usr/bin/env node
/**
 * Spec037 A09 real native PostgreSQL transaction/concurrency proof.
 * Intentionally creates/drops ONLY a named local WSL Ubuntu test database.
 * NO Supabase credentials, no network DB, no production writes.
 * Run: node scripts/test-spec037-gift-native-pg.mjs
 */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const database = "spec037gift_agent3_local_qa";
const offerId = "11111111-1111-4111-8111-111111111111";
const giftProduct = "22222222-2222-4222-8222-222222222222";
const giftVariant = "33333333-3333-4333-8333-333333333333";
const paidProduct = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const paidVariant = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const userA = "44444444-4444-4444-8444-444444444444";
const userB = "55555555-5555-4555-8555-555555555555";
const orderA = "66666666-6666-4666-8666-666666666661";
const orderB = "66666666-6666-4666-8666-666666666662";
const quote = JSON.stringify({ lines: [
  { product_id: paidProduct, variant_id: paidVariant, quantity: 1,
    unit_price_cents: 200, inventory_policy: "stock", preorder: false },
  { product_id: giftProduct, variant_id: giftVariant, quantity: 1,
    unit_price_cents: 0, inventory_policy: "stock", preorder: false,
    gift_offer_id: offerId, gift_offer_revision: "2026-11-23T00:00:00Z" },
] });
const dollar = (value) => `$gift_json$${value}$gift_json$::jsonb`;
const wsl = (cmd, args = [], opts = {}) => {
  const run = spawnSync("wsl.exe", ["-d", "Ubuntu", "-u", "postgres", "--", cmd, ...args],
    { encoding: "utf8", timeout: 120000, maxBuffer: 3_000_000, ...opts });
  return { exit: run.status, out: run.stdout ?? "", err: run.stderr ?? "", exception: run.error?.message };
};
function requireOk(run, label) {
  if (run.exit !== 0) throw Error(`${label}: ${run.exception ?? run.err ?? run.out}`);
  return run.out.trim();
}
const sql = (statement) => wsl("psql", ["-X","-v","ON_ERROR_STOP=1","-At","-d",database,"-f","-"], {input: statement});
const ok = (statement, label) => requireOk(sql(statement), label);
function extractFunction(filename, name) {
  const text = readFileSync(resolve(root, filename), "utf8");
  const start = text.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  if (start === -1) throw Error(`Missing live SQL function ${name}`);
  const end = text.indexOf("END $$;", start);
  if (end === -1) throw Error(`Invalid production source function ${name}`);
  return text.slice(start, end + "END $$;".length);
}
function wslPath(filename) {
  const abs = resolve(root, filename).replaceAll("\\", "/");
  const match = abs.match(/^([A-Za-z]):(\/.*)$/);
  if (!match) throw Error("Native harness requires Windows-mounted WSL project");
  return `/mnt/${match[1].toLowerCase()}${match[2]}`;
}
function setup() {
  const drop = wsl("dropdb", ["--if-exists", database]);
  requireOk(drop, "drop disposable local QA DB");
  requireOk(wsl("createdb", [database]), "create disposable local QA DB");
  requireOk(wsl("psql", ["-X","-v","ON_ERROR_STOP=1","-d",database,
    "-f", wslPath("src/test/fixtures/spec037-gift-native-bootstrap.sql")]), "native bootstrap");
  const inventory = "supabase/migrations/20260906112000_commerce_inventory_scope.sql";
  ok(extractFunction(inventory, "reserve_commerce_quote_stock"), "real canonical reserve function");
  ok(extractFunction(inventory, "orders_decrement_stock_on_paid"), "real paid decrement function");
  ok(extractFunction(inventory, "orders_release_reservation"), "real release function");
  ok(`CREATE TRIGGER a_native_paid BEFORE UPDATE OF status ON public.orders
    FOR EACH ROW EXECUTE FUNCTION public.orders_decrement_stock_on_paid();
    CREATE TRIGGER b_native_release BEFORE UPDATE OF status ON public.orders
    FOR EACH ROW EXECUTE FUNCTION public.orders_release_reservation();`, "real commerce lifecycle triggers");
  requireOk(wsl("psql", ["-X","-v","ON_ERROR_STOP=1","-d",database,
    "-f",wslPath("supabase/migrations/20261123233000_spec037_gift_campaign_claims.sql")]), "gift migration");
  ok(`INSERT INTO public.products(id,product_kind) VALUES
    ('${giftProduct}','physical'),('${paidProduct}','physical');
    INSERT INTO public.product_variants(id,product_id,stock,reserved,price_cents) VALUES
    ('${giftVariant}','${giftProduct}',5,0,0),
    ('${paidVariant}','${paidProduct}',100,0,200);
    INSERT INTO public.store_gwp_offers(id,gift_product_id,gift_variant_id,
      campaign_limit,per_customer_limit) VALUES ('${offerId}','${giftProduct}','${giftVariant}',1,NULL);`, "seed products/gift offer");
}
function reset({ giftStock, campaignLimit, perCustomerLimit = "NULL" }) {
  ok(`TRUNCATE public.order_items, public.store_gwp_claims, public.orders;
    UPDATE public.products SET is_active=true,status='published';
    UPDATE public.product_variants SET stock = CASE WHEN id='${giftVariant}' THEN ${giftStock} ELSE 100 END, reserved = 0;
    UPDATE public.store_gwp_offers SET campaign_limit=${campaignLimit},per_customer_limit=${perCustomerLimit},
      updated_at='2026-11-23T00:00:00Z',active=true,
      threshold_cents=100,min_quantity=1,
      trigger_product_ids='{}'::uuid[],trigger_collection_ids='{}'::uuid[],membership_tiers='{}'::text[];
    INSERT INTO public.orders(id,user_id) VALUES ('${orderA}','${userA}'),('${orderB}','${userB}');
    INSERT INTO public.order_items(order_id,variant_id,quantity,unit_price_cents)
    VALUES ('${orderA}','${paidVariant}',1,200),('${orderA}','${giftVariant}',1,0),
      ('${orderB}','${paidVariant}',1,200),('${orderB}','${giftVariant}',1,0);`, "reset scenario");
}
function finalize(id, quoteJson = quote, holdSeconds = 0) {
  return `BEGIN;
    SELECT public.reserve_commerce_quote_stock('${id}'::uuid,${dollar(quoteJson)});
    UPDATE public.orders SET commerce_quote=${dollar(quoteJson)} WHERE id='${id}';
    ${holdSeconds ? `SELECT pg_sleep(${holdSeconds});` : ""}
    COMMIT;`;
}
async function concurrent(sqlA, sqlB) {
  const args = (text) => ["-d","Ubuntu","-u","postgres","--","psql","-X","-v","ON_ERROR_STOP=1",
    "-d",database,"-f","-"];
  const runAsync = (text) => new Promise((resolveResult, reject) => {
    const child = spawn("wsl.exe", args(text), { windowsHide: true });
    const begun = Date.now();
    let output = ""; let error = "";
    child.stdout.on("data", b => { output += String(b); });
    child.stderr.on("data", b => { error += String(b); });
    child.stdin.end(text);
    child.on("error", reject);
    child.on("close", code => resolveResult({ code, output, error, durationMs: Date.now()-begun }));
  });
  const a = runAsync(sqlA);
  await new Promise(resolveDelay => setTimeout(resolveDelay, 850));
  const b = runAsync(sqlB);
  return Promise.all([a,b]);
}
function scalar(statement) {
  const out = ok(statement, "scalar query").trim().split(/\r?\n/).filter(Boolean);
  return out.at(-1) ?? "";
}
function checkSnapshot(expected) {
  const [claims, giftReserved, giftStock] = scalar(`
    SELECT (SELECT count(*) FROM public.store_gwp_claims WHERE state<>'released') || '|' ||
           (SELECT reserved FROM public.product_variants WHERE id='${giftVariant}') || '|' ||
           (SELECT stock FROM public.product_variants WHERE id='${giftVariant}');`).split("|").map(Number);
  assert.deepEqual({ claims, giftReserved, giftStock }, expected);
}
let count = 0;
function passed(message) { count++; process.stdout.write(`PASS ${count}: ${message}\n`); }
(async () => {
  try {
    setup();
    reset({giftStock: 2,campaignLimit: 1});
    let r = sql(`UPDATE public.orders SET commerce_quote=${dollar(quote)} WHERE id='${orderA}';`);
    assert.notEqual(r.exit, 0);
    assert.match(r.err, /GIFT_CLAIM_STOCK_POLICY_INVALID/);
    checkSnapshot({claims:0,giftReserved:0,giftStock:2});
    passed("direct gift quote without stock reservation is rejected atomically");

    reset({giftStock: 2,campaignLimit: 1});
    const raceCap = await concurrent(finalize(orderA, quote, 3),finalize(orderB));
    assert.equal(raceCap[0].code, 0, raceCap[0].error);
    assert.notEqual(raceCap[1].code, 0);
    assert.match(raceCap[1].error, /GIFT_CLAIM_CAMPAIGN_LIMIT/);
    checkSnapshot({claims:1,giftReserved:1,giftStock:2});
    passed("two native connections serialize campaign cap; rolled-back second reservation leaves stock intact");

    reset({giftStock: 1,campaignLimit: 2});
    const raceStock = await concurrent(finalize(orderA, quote, 3),finalize(orderB));
    assert.equal(raceStock[0].code,0,raceStock[0].error);
    assert.notEqual(raceStock[1].code,0);
    assert.match(raceStock[1].error,/INSUFFICIENT_STOCK/);
    checkSnapshot({claims:1,giftReserved:1,giftStock:1});
    passed("two native connections cannot oversell the last physical gift unit");

    ok(`UPDATE public.orders SET status='paid' WHERE id='${orderA}';`, "paid transition");
    assert.equal(scalar(`SELECT state FROM public.store_gwp_claims WHERE order_id='${orderA}';`),"committed");
    checkSnapshot({claims:1,giftReserved:0,giftStock:0});
    passed("paid stock movement sets reservation_released yet gift remains committed (no 22P02)");
    ok(`UPDATE public.orders SET status='paid' WHERE id='${orderA}';`, "payment replay");
    checkSnapshot({claims:1,giftReserved:0,giftStock:0});
    passed("paid replay does not decrement stock a second time");
    ok(`UPDATE public.orders SET status='refunded' WHERE id='${orderA}';`, "refund transition");
    assert.equal(scalar(`SELECT state FROM public.store_gwp_claims WHERE order_id='${orderA}';`),"committed");
    passed("refund does not silently reinstate campaign capacity");
    r = sql(`UPDATE public.orders SET status='cancelled' WHERE id='${orderA}';`);
    assert.notEqual(r.exit,0);assert.match(r.err,/PAID_ORDER_REQUIRES_REFUND_FLOW/);
    passed("paid-to-cancelled bypass is refused by canonical commerce lifecycle");

    reset({giftStock: 2,campaignLimit: 1});
    ok(finalize(orderA), "first reservation for abandoned test");
    ok(`UPDATE public.orders SET status='abandoned' WHERE id='${orderA}';`, "abandon reservation");
    checkSnapshot({claims:0,giftReserved:0,giftStock:2});
    ok(finalize(orderB), "new customer after released reservation");
    checkSnapshot({claims:1,giftReserved:1,giftStock:2});
    passed("abandoned order is a valid enum transition; stock and cap are released exactly once");

    reset({giftStock: 2,campaignLimit: 2});
    const preorder = JSON.stringify({lines: JSON.parse(quote).lines.map(line =>
      line.gift_offer_id ? { ...line, inventory_policy:"preorder",preorder:true } : line)});
    r = sql(finalize(orderA,preorder));
    assert.notEqual(r.exit,0);assert.match(r.err,/GIFT_CLAIM_STOCK_POLICY_INVALID/);
    checkSnapshot({claims:0,giftReserved:0,giftStock:2});
    passed("preorder physical gift cannot bypass stock and rolls back paid-line reservations");

    reset({giftStock: 2,campaignLimit: 2});
    ok(`UPDATE public.store_gwp_offers SET threshold_cents=300 WHERE id='${offerId}';`,
      "change qualifying spend threshold");
    r = sql(finalize(orderA));
    assert.notEqual(r.exit,0);assert.match(r.err,/GIFT_CLAIM_NOT_QUALIFIED/);
    checkSnapshot({claims:0,giftReserved:0,giftStock:2});
    passed("unqualified spend cannot mint a zero-price gift or reserve stock");

    reset({giftStock: 2,campaignLimit: 2});
    ok(`UPDATE public.store_gwp_offers SET trigger_product_ids=ARRAY['${giftProduct}'::uuid] WHERE id='${offerId}';`,
      "restrict qualifying products");
    r = sql(finalize(orderA));
    assert.notEqual(r.exit,0);assert.match(r.err,/GIFT_CLAIM_NOT_QUALIFIED/);
    checkSnapshot({claims:0,giftReserved:0,giftStock:2});
    passed("gift item cannot qualify itself when merchant requires a different product");

    reset({giftStock: 2,campaignLimit: 2});
    ok(`UPDATE public.store_gwp_offers SET membership_tiers=ARRAY['pro']::text[] WHERE id='${offerId}';`,
      "require eligible membership");
    r = sql(finalize(orderA));
    assert.notEqual(r.exit,0);assert.match(r.err,/GIFT_CLAIM_MEMBERSHIP_REQUIRED/);
    checkSnapshot({claims:0,giftReserved:0,giftStock:2});
    passed("member-only gift refuses free-tier order snapshot");

    reset({giftStock: 2,campaignLimit: 2,perCustomerLimit: 1});
    ok(`UPDATE public.orders SET user_id='${userA}' WHERE id='${orderB}';`,
      "same customer on two distinct orders");
    ok(finalize(orderA), "reserve per-customer cap");
    r = sql(finalize(orderB));
    assert.notEqual(r.exit,0);assert.match(r.err,/GIFT_CLAIM_CUSTOMER_LIMIT/);
    checkSnapshot({claims:1,giftReserved:1,giftStock:2});
    passed("per-customer claim cap cannot be exceeded by a second order");

    reset({giftStock: 2,campaignLimit: 2});
    ok(`UPDATE public.products SET is_active=false WHERE id='${giftProduct}';`,
      "archive gift product");
    r = sql(finalize(orderA));
    assert.notEqual(r.exit,0);assert.match(r.err,/GIFT_CLAIM_VARIANT_NOT_PERMITTED/);
    checkSnapshot({claims:0,giftReserved:0,giftStock:2});
    passed("unpublished or inactive gifts cannot consume reserved stock");

    reset({giftStock: 2,campaignLimit: 2});
    ok(`UPDATE public.orders SET reservation_expires_at=now()+interval '30 minutes' WHERE id='${orderA}';`,
      "simulate forged order expiry without stock reservation");
    r = sql(`UPDATE public.orders SET commerce_quote=${dollar(quote)} WHERE id='${orderA}';`);
    assert.notEqual(r.exit,0);assert.match(r.err,/GIFT_CLAIM_STOCK_NOT_RESERVED/);
    checkSnapshot({claims:0,giftReserved:0,giftStock:2});
    passed("forged reservation timestamp cannot mint a physical gift without reserved SKU units");

    process.stdout.write(`PASS native PostgreSQL 18: ${count} scenarios; no production DB touched\n`);
  } catch (error) {
    process.stderr.write(`FAIL native PostgreSQL: ${String(error?.stack ?? error)}\n`);
    process.exitCode = 1;
  }
})();

const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { PGlite } = require(process.env.ILWIR_PGLITE_MODULE || "@electric-sql/pglite");

const migration = readFileSync(path.join(__dirname, "..", "supabase", "migrations",
  "20260927100000_store_paid_delivery_outbox.sql"), "utf8");
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

async function count(db, where = "") {
  const result = await db.query(`SELECT count(*)::integer AS n FROM public.store_paid_delivery_jobs ${where}`);
  return result.rows[0].n;
}

async function main() {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role BYPASSRLS;
      CREATE TABLE public.orders(
        id uuid PRIMARY KEY, status text NOT NULL, commerce_quote jsonb,
        total_cents integer NOT NULL DEFAULT 0, currency text NOT NULL DEFAULT 'MYR'
      );
      CREATE TABLE public.user_roles(user_id uuid NOT NULL, role text NOT NULL);
      INSERT INTO public.user_roles VALUES
        ('${id(1)}','admin'), ('${id(1)}','super_admin'),
        ('${id(2)}','super_admin'), ('${id(3)}','member');
      INSERT INTO public.orders(id,status,commerce_quote) VALUES ('${id(10)}','pending',NULL);
      UPDATE public.orders SET status='paid' WHERE id='${id(10)}';
    `);
    assert.equal((await db.query("SELECT to_regclass('public.store_paid_delivery_jobs') AS t")).rows[0].t, null);

    await db.exec(migration);
    assert.equal(await count(db), 0, "old paid orders are not silently backfilled");
    await db.query("INSERT INTO public.orders(id,status,commerce_quote) VALUES ($1,'pending',NULL)", [id(11)]);
    assert.equal(await count(db), 0, "unpaid checkout is not announced as a sale");
    await db.query("UPDATE public.orders SET status='failed' WHERE id=$1", [id(11)]);
    assert.equal(await count(db), 0, "failed checkout does not enqueue");
    await db.query("UPDATE public.orders SET status='paid' WHERE id=$1", [id(11)]);
    assert.equal(await count(db), 0, "non-Store paid order without a commerce quote is not queued");

    await db.query("INSERT INTO public.orders(id,status,commerce_quote) VALUES ($1,'paid',NULL)", [id(12)]);
    assert.equal(await count(db), 0, "insert-already-paid non-Store order is not queued");

    const storeQuote = { quote_hash: "a".repeat(64), grand_total_cents: 7900, currency: "MYR" };
    const serializedStoreQuote = JSON.stringify(storeQuote);
    await db.query("INSERT INTO public.orders(id,status,commerce_quote) VALUES ($1,'paid',$2::jsonb)",
      [id(15), JSON.stringify({ quote_hash: "incomplete" })]);
    assert.equal(await count(db), 0, "incomplete quote is not enough to classify a Store order");
    await db.query("INSERT INTO public.orders(id,status,commerce_quote) VALUES ($1,'paid',$2::jsonb)",
      [id(16), JSON.stringify({ ...storeQuote, grand_total_cents: 1 })]);
    await db.query("INSERT INTO public.orders(id,status,commerce_quote) VALUES ($1,'paid',$2::jsonb)",
      [id(17), JSON.stringify({ ...storeQuote, currency: "USD" })]);
    assert.equal(await count(db), 0, "quote total and currency must match the order");

    await db.query("INSERT INTO public.orders(id,status,commerce_quote,total_cents,currency) VALUES ($1,'pending',$2::jsonb,7900,'MYR')",
      [id(13), serializedStoreQuote]);
    await db.query("UPDATE public.orders SET status='paid' WHERE id=$1", [id(13)]);
    assert.equal(await count(db), 3, "one buyer and two distinct admins queued atomically");
    assert.equal(await count(db, "WHERE kind='merchant_email'"), 2);
    assert.equal(await count(db, "WHERE kind='buyer_receipt'"), 1);
    await db.query("UPDATE public.orders SET status='packed' WHERE id=$1", [id(13)]);
    await db.query("UPDATE public.orders SET status='paid' WHERE id=$1", [id(13)]);
    assert.equal(await count(db), 3, "status replay cannot duplicate jobs");
    await db.query("INSERT INTO public.orders(id,status,commerce_quote,total_cents,currency) VALUES ($1,'paid',$2::jsonb,7900,'MYR')",
      [id(14), serializedStoreQuote]);
    assert.equal(await count(db), 6, "insert-already-paid uses the same queue boundary");

    await db.exec("SET ROLE anon");
    await assert.rejects(db.query("SELECT * FROM public.store_paid_delivery_jobs"), /permission denied/);
    await assert.rejects(db.query("SELECT * FROM public.claim_store_paid_deliveries()"), /permission denied/);
    await db.exec("RESET ROLE");
    await db.exec("SET ROLE authenticated");
    await assert.rejects(db.query("SELECT * FROM public.store_paid_delivery_jobs"), /permission denied/);
    await assert.rejects(db.query("SELECT * FROM public.claim_store_paid_deliveries()"), /permission denied/);
    await db.exec("RESET ROLE");

    await db.exec("SET ROLE service_role");
    assert.equal((await db.query("SELECT count(*)::integer AS n FROM public.claim_store_paid_deliveries()")).rows[0].n, 6);
    assert.equal((await db.query("SELECT count(*)::integer AS n FROM public.claim_store_paid_deliveries()")).rows[0].n, 0);
    await db.exec("RESET ROLE");
    await db.exec("UPDATE public.store_paid_delivery_jobs SET lease_until=now()-interval '1 second'");
    await db.exec("SET ROLE service_role");
    assert.equal((await db.query("SELECT count(*)::integer AS n FROM public.claim_store_paid_deliveries()")).rows[0].n, 6);
    await db.exec("RESET ROLE");
    assert.equal(await count(db, "WHERE attempts=2"), 6, "crash lease can be reclaimed without a second webhook");
    process.stdout.write("PASS store paid outbox predecessor, transition, fan-out, roles and lease replay\n");
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

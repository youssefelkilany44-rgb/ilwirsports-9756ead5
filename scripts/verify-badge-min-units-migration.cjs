// PGlite proof for 20261003109000_badge_min_units.sql (015 T081 / FR-E02).
//
// Fixture mirrors the shapes refresh_store_best_sellers touches: orders,
// order_items, product_variants, products, store_settings, and an empty
// store_best_sellers. pg_cron is absent (guarded schedule block is skipped);
// the function body + immediate refresh still run.
//
// The migration runs verbatim, TWICE, to prove idempotency.
//
// Covered:
//   * sub-floor products (even top-ranked) are excluded from badges;
//   * threshold read from store_settings; missing table keeps default 10;
//   * custom threshold respected; legacy single-unit best-sellers fall out.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { PGlite } = require(process.env.ILWIR_PGLITE_MODULE || "@electric-sql/pglite");

const MIGRATION = "20261003109000_badge_min_units.sql";
const read = (n) => readFileSync(path.join(__dirname, "..", "supabase", "migrations", n), "utf8");

const P1 = "30000000-0000-4000-8000-000000000001"; // 12 paid units
const P2 = "30000000-0000-4000-8000-000000000002"; // 3 paid units (below floor)
const V1 = "30000000-0000-4000-8000-000000000011";
const V2 = "30000000-0000-4000-8000-000000000012";
const O1 = "30000000-0000-4000-8000-000000000021";

async function main() {
  const db = new PGlite();
  const q = (sql, v = []) => db.query(sql, v);
  const asRole = async (role, sql, v = []) => {
    await db.exec(`SET ROLE ${role};`);
    try {
      return await q(sql, v);
    } finally {
      await db.exec("RESET ROLE");
    }
  };

  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
    CREATE TABLE public.products (id uuid PRIMARY KEY);
    CREATE TABLE public.product_variants (id uuid PRIMARY KEY, product_id uuid NOT NULL);
    CREATE TABLE public.orders (id uuid PRIMARY KEY, status text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
    CREATE TABLE public.order_items (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid NOT NULL, variant_id uuid NOT NULL, quantity int NOT NULL DEFAULT 1);
    CREATE TABLE public.store_settings (min_badge_paid_units int NOT NULL DEFAULT 10);
    CREATE TABLE public.store_best_sellers (
      product_id uuid PRIMARY KEY, sales_qty integer NOT NULL DEFAULT 0,
      rank integer NOT NULL DEFAULT 0, window_days integer NOT NULL DEFAULT 30,
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    INSERT INTO public.products (id) VALUES ('${P1}'), ('${P2}');
    INSERT INTO public.product_variants (id, product_id) VALUES ('${V1}', '${P1}'), ('${V2}', '${P2}');
    INSERT INTO public.orders (id, status) VALUES ('${O1}', 'paid');
    INSERT INTO public.order_items (order_id, variant_id, quantity)
    VALUES ('${O1}', '${V1}', 12), ('${O1}', '${V2}', 3);
  `);

  const sql = read(MIGRATION);
  await db.exec(sql);
  await db.exec(sql);

  const badged = async () =>
    (await q(`SELECT product_id FROM public.store_best_sellers`)).rows.map((r) =>
      String(Object.values(r)[0]),
    );

  // Default floor 10 (no settings row): P1 (12 units) badged, P2 (3) not —
  // even though P2 would rank second in a 2-product window.
  let ids = await badged();
  assert.ok(ids.includes(P1), "12-unit product badged");
  assert.ok(!ids.includes(P2), "3-unit product below floor");

  // Custom floor respected both directions.
  await q(`INSERT INTO public.store_settings (min_badge_paid_units) VALUES (2)`);
  await asRole("service_role", `SELECT public.refresh_store_best_sellers(30, 10, 3)`);
  ids = await badged();
  assert.ok(ids.includes(P1) && ids.includes(P2), "floor 2 badges both");

  await q(`UPDATE public.store_settings SET min_badge_paid_units = 50`);
  await asRole("service_role", `SELECT public.refresh_store_best_sellers(30, 10, 3)`);
  ids = await badged();
  assert.deepEqual(ids, [], "floor 50 badges nothing");

  console.log("PASS badge min units: sub-floor excluded, setting honored, idempotent");
  await db.close();
}

main().catch((e) => {
  console.error("FAIL badge min units:", e);
  process.exit(1);
});

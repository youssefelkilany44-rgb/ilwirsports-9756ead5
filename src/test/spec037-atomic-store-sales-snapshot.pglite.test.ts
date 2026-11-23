/**
 * Spec037 A17: execute the exact migration SQL on disposable PGlite.
 * This proves one-statement order/line/entitlement consistency and privilege
 * exclusions in a local PostgreSQL-compatible engine. It does NOT prove
 * parallel target-PostgreSQL MVCC acceptance or production installation.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const file = resolve(__dirname, "../../supabase/migrations/20261123130000_spec037_atomic_store_sales_snapshot.sql");
const FROM = "2026-11-01T00:00:00Z";
const TO = "2026-11-30T00:00:00Z";
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const id = { live: uuid(1), sandbox: uuid(2), entitlement: uuid(3), mixed: uuid(4) };
let pg: PGlite;

async function snapshot() {
  const r = await pg.query<{ snap: any }>(
    "SELECT public.store_merchandise_sales_snapshot_v1($1::timestamptz, $2::timestamptz) AS snap",
    [FROM, TO],
  );
  return r.rows[0].snap as { version: number; statement_at: string; complete: boolean; rows: any[] };
}
beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(`
    DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE service_role NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    CREATE TYPE public.order_status AS ENUM ('abandoned','paid','packed','shipped','delivered','pending_review');
    CREATE TABLE public.orders (
      id uuid PRIMARY KEY, created_at timestamptz NOT NULL,
      status public.order_status NOT NULL, total_cents integer NOT NULL,
      currency text NOT NULL, payment_mode text
    );
    CREATE TABLE public.order_items (
      id uuid PRIMARY KEY, order_id uuid NOT NULL REFERENCES public.orders(id),
      product_title text NOT NULL, quantity integer NOT NULL,
      unit_price_cents integer NOT NULL
    );
    CREATE TABLE public.order_entitlements (
      id uuid PRIMARY KEY, order_id uuid NOT NULL REFERENCES public.orders(id), kind text NOT NULL
    );
    GRANT USAGE ON SCHEMA public TO service_role;
    GRANT SELECT ON public.orders,public.order_items,public.order_entitlements TO service_role;
  `);
  await pg.exec(readFileSync(file, "utf8"));
  await pg.query(`
    INSERT INTO public.orders (id,created_at,status,total_cents,currency,payment_mode)
    VALUES ($1, '2026-11-20T02:00:00Z', 'paid', 2500, 'MYR','live'),
           ($2, '2026-11-20T02:00:00Z', 'paid', 5000, 'MYR','sandbox'),
           ($3, '2026-11-20T02:00:00Z', 'paid', 6000, 'MYR','live'),
           ($4, '2026-11-20T02:00:00Z', 'paid', 8500, 'MYR','live')
  `, [id.live,id.sandbox,id.entitlement,id.mixed]);
  await pg.query(`
    INSERT INTO public.order_items(id,order_id,product_title,quantity,unit_price_cents)
    VALUES ($1,$2,'Jersey',1,2000),
           ($3,$4,'Sandbox Shirt',1,4500),
           ($5,$6,'Mixed Jersey',1,2500)
  `, [uuid(11),id.live,uuid(12),id.sandbox,uuid(13),id.mixed]);
  await pg.query(`
    INSERT INTO public.order_entitlements(id,order_id,kind)
    VALUES ($1,$2,'flex_entry'),($3,$4,'flex_entry')
  `, [uuid(21),id.entitlement,uuid(22),id.mixed]);
}, 45_000);
afterAll(async () => { await pg?.close(); });

describe("Spec037 immutable within-statement Store sales snapshot", () => {
  it("reads order totals, item lines and entitlement count in one query without customer PII", async () => {
    const s = await snapshot();
    expect(s.version).toBe(1);
    expect(s.complete).toBe(true);
    expect(s.rows).toHaveLength(4);
    const byId = Object.fromEntries(s.rows.map((o) => [o.id,o]));
    expect(byId[id.live]).toMatchObject({ total_cents:2500,payment_mode:"live",entitlement_count:0 });
    expect(byId[id.live].order_items).toEqual([{product_title:"Jersey",quantity:1,unit_price_cents:2000}]);
    expect(byId[id.entitlement]).toMatchObject({entitlement_count:1,order_items:[]});
    expect(byId[id.mixed]).toMatchObject({entitlement_count:1});
    expect(byId[id.mixed].order_items).toHaveLength(1);
    expect(JSON.stringify(s)).not.toMatch(/guest_email|shipping_phone|shipping_name/);
  });
  it("is inaccessible to anon and authenticated, but callable by service_role", async () => {
    const r = await pg.query<{anon:boolean;authed:boolean;service:boolean}>(`
      SELECT has_function_privilege('anon','public.store_merchandise_sales_snapshot_v1(timestamptz,timestamptz)','EXECUTE') AS anon,
             has_function_privilege('authenticated','public.store_merchandise_sales_snapshot_v1(timestamptz,timestamptz)','EXECUTE') AS authed,
             has_function_privilege('service_role','public.store_merchandise_sales_snapshot_v1(timestamptz,timestamptz)','EXECUTE') AS service
    `);
    expect(r.rows[0]).toEqual({anon:false,authed:false,service:true});
    await pg.exec("SET ROLE service_role");
    try { expect((await snapshot()).rows).toHaveLength(4); }
    finally { await pg.exec("RESET ROLE"); }
  });
  it("sees each committed merchandise/entitlement state without a hybrid read", async () => {
    const before = await snapshot();
    const old = before.rows.find((o) => o.id === id.live);
    expect(old.entitlement_count).toBe(0);
    expect(old.order_items).toHaveLength(1);
    await pg.query("INSERT INTO public.order_entitlements(id,order_id,kind) VALUES ($1,$2,'flex_entry')", [uuid(23),id.live]);
    await pg.query("INSERT INTO public.order_items(id,order_id,product_title,quantity,unit_price_cents) VALUES ($1,$2,'Socks',2,200)", [uuid(14),id.live]);
    const after = await snapshot();
    const current = after.rows.find((o) => o.id === id.live);
    expect(current.entitlement_count).toBe(1);
    expect(current.order_items).toHaveLength(2);
    // The earlier statement remains a historical value, not a mutable cached relation.
    expect(old.entitlement_count).toBe(0);
    expect(old.order_items).toHaveLength(1);
  });
  it("caps the complete order window at 5000 without returning an apparently complete oversized report", async () => {
    await pg.exec(`
      INSERT INTO public.orders (id,created_at,status,total_cents,currency,payment_mode)
      SELECT md5('synthetic-order-' || i::text)::uuid, '2026-11-21T00:00:00Z', 'paid', 100, 'MYR', 'sandbox'
      FROM generate_series(1,5001) AS i
    `);
    const s = await snapshot();
    expect(s.complete).toBe(false);
    expect(s.rows).toHaveLength(5001);
  }, 45_000);
});

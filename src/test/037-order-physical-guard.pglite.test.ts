/** Disposable PostgreSQL acceptance for Spec 037's atomic parcel guard.
 * PGlite runs in memory. Never connects to ILWIR production or writes data.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const migration = readFileSync(
  "supabase/migrations/20261123003000_spec037_competition_physical_guard.sql",
  "utf8",
);

const FLEX = "11111111-1111-4111-8111-111111111111";
const PHYSICAL = "22222222-2222-4222-8222-222222222222";
const MIXED_DIGITAL = "33333333-3333-4333-8333-333333333333";
const MIXED_PHYSICAL = "44444444-4444-4444-8444-444444444444";
const LEGACY = "55555555-5555-4555-8555-555555555555";
const PRODUCT_PHYSICAL = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PRODUCT_DIGITAL = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const VARIANT_PHYSICAL = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const VARIANT_DIGITAL = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

let db: PGlite;
async function seedOrders() {
  for (const id of [FLEX, PHYSICAL, MIXED_DIGITAL, MIXED_PHYSICAL, LEGACY]) {
    await db.query("INSERT INTO public.orders(id,status) VALUES ($1,'paid')", [id]);
  }
  await db.query(
    "INSERT INTO public.products(id,product_kind) VALUES ($1,'physical'),($2,'digital_download')",
    [PRODUCT_PHYSICAL, PRODUCT_DIGITAL],
  );
  await db.query(
    "INSERT INTO public.product_variants(id,product_id) VALUES ($1,$2),($3,$4)",
    [VARIANT_PHYSICAL, PRODUCT_PHYSICAL, VARIANT_DIGITAL, PRODUCT_DIGITAL],
  );
  await db.query("INSERT INTO public.order_entitlements(order_id,kind) VALUES ($1,'flex_entry'),($2,'flex_entry'),($3,'flex_entry')", [FLEX,MIXED_DIGITAL,MIXED_PHYSICAL]);
  await db.query(
    "INSERT INTO public.order_items(order_id,variant_id) VALUES ($1,$2),($3,$4),($5,$2)",
    [PHYSICAL,VARIANT_PHYSICAL,MIXED_DIGITAL,VARIANT_DIGITAL,MIXED_PHYSICAL],
  );
}

describe("Spec 037 competition parcel atomic database constraint", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      CREATE TABLE public.orders (
        id uuid PRIMARY KEY,
        status text NOT NULL,
        production_locked_at timestamptz,
        tracking_number text,
        carrier text,
        tracking_url text
      );
      CREATE TABLE public.products (
        id uuid PRIMARY KEY,
        product_kind text NOT NULL
      );
      CREATE TABLE public.product_variants (
        id uuid PRIMARY KEY,
        product_id uuid NOT NULL REFERENCES public.products(id)
      );
      CREATE TABLE public.order_items (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
        variant_id uuid NOT NULL REFERENCES public.product_variants(id)
      );
      CREATE TABLE public.order_entitlements (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
        kind text NOT NULL
      );
    `);
    await db.exec(migration);
  });
  afterAll(async () => { await db?.close(); });
  beforeEach(async () => {
    await db.exec("TRUNCATE public.order_entitlements, public.order_items, public.product_variants, public.products, public.orders RESTART IDENTITY CASCADE");
    await seedOrders();
  });

  it("blocks Flex League entitlements from packing, shipment and production locking", async () => {
    await expect(db.query("UPDATE public.orders SET status='packed' WHERE id=$1",[FLEX])).rejects.toThrow(/SPEC037_COMPETITION_NOT_A_PARCEL/);
    await expect(db.query("UPDATE public.orders SET tracking_number='FAKE' WHERE id=$1",[FLEX])).rejects.toThrow(/SPEC037_COMPETITION_NOT_A_PARCEL/);
    await expect(db.query("UPDATE public.orders SET production_locked_at=now() WHERE id=$1",[FLEX])).rejects.toThrow(/SPEC037_COMPETITION_NOT_A_PARCEL/);
    const { rows } = await db.query<{status:string}>("SELECT status FROM public.orders WHERE id=$1",[FLEX]);
    expect(rows[0].status).toBe("paid");
  });

  it("blocks mixed competition purchase when its only line is a digital XP/download", async () => {
    await expect(db.query("UPDATE public.orders SET status='packed' WHERE id=$1",[MIXED_DIGITAL])).rejects.toThrow(/SPEC037_COMPETITION_NOT_A_PARCEL/);
  });

  it("allows physical merchandise and mixed orders with confirmed physical goods", async () => {
    await db.query("UPDATE public.orders SET status='packed' WHERE id=$1",[PHYSICAL]);
    await db.query("UPDATE public.orders SET status='packed' WHERE id=$1",[MIXED_PHYSICAL]);
    const { rows } = await db.query<{id:string,status:string}>("SELECT id,status FROM public.orders WHERE status='packed'");
    expect(rows).toHaveLength(2);
  });

  it("allows historically ambiguous orders and non-parcel cancellation", async () => {
    await db.query("UPDATE public.orders SET status='packed' WHERE id=$1",[LEGACY]);
    await db.query("UPDATE public.orders SET status='cancelled' WHERE id=$1",[FLEX]);
    const { rows } = await db.query<{status:string}>("SELECT status FROM public.orders WHERE id=$1",[FLEX]);
    expect(rows[0].status).toBe("cancelled");
  });

  it("blocks attaching competition entitlement after parcel shipping without physical stock", async () => {
    await db.query("UPDATE public.orders SET status='shipped' WHERE id=$1",[LEGACY]);
    await expect(db.query("INSERT INTO public.order_entitlements(order_id,kind) VALUES ($1,'flex_entry')",[LEGACY])).rejects.toThrow(/SPEC037_ENTITLEMENT_AFTER_PARCEL/);
  });

  it("blocks deleting the last physical line from a packed mixed competition order", async () => {
    await db.query("UPDATE public.orders SET status='packed' WHERE id=$1",[MIXED_PHYSICAL]);
    await expect(db.query("DELETE FROM public.order_items WHERE order_id=$1",[MIXED_PHYSICAL])).rejects.toThrow(/SPEC037_LAST_PHYSICAL_LINE_REMOVAL/);
  });

  it("keeps legacy production unlock and ordinary nonphysical notes working", async () => {
    await db.query("UPDATE public.orders SET status='paid', carrier=NULL WHERE id=$1",[FLEX]);
    const { rows } = await db.query<{status:string}>("SELECT status FROM public.orders WHERE id=$1",[FLEX]);
    expect(rows[0].status).toBe("paid");
  });
});

/** Spec037 A09: run the actual additive claim/limit SQL in disposable PostgreSQL. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const offerId = "11111111-1111-4111-8111-111111111111";
const productId = "22222222-2222-4222-8222-222222222222";
const variantId = "33333333-3333-4333-8333-333333333333";
const userId = "44444444-4444-4444-8444-444444444444";
const secondUserId = "55555555-5555-4555-8555-555555555555";
const orders = [
  "66666666-6666-4666-8666-666666666661",
  "66666666-6666-4666-8666-666666666662",
  "66666666-6666-4666-8666-666666666663",
  "66666666-6666-4666-8666-666666666664",
];
const quote = {
  lines: [
    {
      gift_offer_id: offerId,
      gift_offer_revision: "2026-11-23T00:00:00Z",
      inventory_policy: "stock",
      preorder: false,
      variant_id: variantId,
      unit_price_cents: 0,
      quantity: 1,
    },
  ],
};
const migration = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261123233000_spec037_gift_campaign_claims.sql"),
  "utf8",
);
let db: PGlite;

describe("Spec037 A09 gift claims and lifecycle (PGlite, no production writes)", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE SCHEMA auth;
      CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT 'service_role'::text $$;
      CREATE TABLE public.products (id uuid PRIMARY KEY, product_kind text DEFAULT 'physical');
      CREATE TABLE public.product_variants (id uuid PRIMARY KEY, product_id uuid REFERENCES public.products(id));
      CREATE TABLE public.orders (
        id uuid PRIMARY KEY,
        user_id uuid,
        status text NOT NULL DEFAULT 'pending',
        reservation_released boolean NOT NULL DEFAULT false,
        currency text NOT NULL DEFAULT 'MYR',
        commerce_quote jsonb
      );
      CREATE TABLE public.store_gwp_offers (
        id uuid PRIMARY KEY,
        active boolean NOT NULL DEFAULT true,
        reward_type text NOT NULL DEFAULT 'product',
        threshold_cents integer NOT NULL DEFAULT 100,
        currency text NOT NULL DEFAULT 'MYR',
        gift_product_id uuid REFERENCES public.products(id),
        gift_variant_id uuid REFERENCES public.product_variants(id),
        gift_variant_rotation uuid[] NOT NULL DEFAULT '{}',
        starts_at timestamptz,
        ends_at timestamptz,
        updated_at timestamptz NOT NULL DEFAULT '2026-11-23T00:00:00Z'
      );
    `);
    // Migration adds starts_at/ends_at with IF NOT EXISTS: the harness
    // retains them to exercise upgrade behaviour on an existing offer table.
    await db.exec(migration);
    await db.query("INSERT INTO public.products(id) VALUES ($1)", [productId]);
    await db.query("INSERT INTO public.product_variants(id,product_id) VALUES($1,$2)", [
      variantId,
      productId,
    ]);
    await db.query(
      "INSERT INTO public.store_gwp_offers(id,gift_product_id,campaign_limit,per_customer_limit) VALUES($1,$2,1,NULL)",
      [offerId, productId],
    );
    for (let i = 0; i < orders.length; i += 1) {
      await db.query("INSERT INTO public.orders(id,user_id) VALUES($1,$2)", [
        orders[i],
        i === 0 || i === 2 ? userId : secondUserId,
      ]);
    }
  }, 60000);
  afterAll(async () => {
    await db?.close();
  });

  it("inserts one durable reserved claim atomically with first quote", async () => {
    await db.query("UPDATE public.orders SET commerce_quote=$2::jsonb WHERE id=$1", [
      orders[0],
      JSON.stringify(quote),
    ]);
    const { rows } = await db.query<{ state: string; quantity: number }>(
      "SELECT state,quantity FROM public.store_gwp_claims WHERE order_id=$1",
      [orders[0]],
    );
    expect(rows).toEqual([{ state: "reserved", quantity: 1 }]);
  });
  it("prevents another order from consuming a global campaign cap", async () => {
    await expect(
      db.query("UPDATE public.orders SET commerce_quote=$2::jsonb WHERE id=$1", [
        orders[1],
        JSON.stringify(quote),
      ]),
    ).rejects.toThrow(/GIFT_CLAIM_CAMPAIGN_LIMIT/);
  });
  it("release on failure allows another genuine order to reserve", async () => {
    await db.query(
      "UPDATE public.orders SET status='failed',reservation_released=true WHERE id=$1",
      [orders[0]],
    );
    await db.query("UPDATE public.orders SET commerce_quote=$2::jsonb WHERE id=$1", [
      orders[1],
      JSON.stringify(quote),
    ]);
    const { rows } = await db.query<{ state: string }>(
      "SELECT state FROM public.store_gwp_claims WHERE order_id=$1",
      [orders[1]],
    );
    expect(rows[0].state).toBe("reserved");
  });
  it("commits claimed gifts on payment, not on preview", async () => {
    await db.query("UPDATE public.orders SET status='paid' WHERE id=$1", [orders[1]]);
    const { rows } = await db.query<{ state: string }>(
      "SELECT state FROM public.store_gwp_claims WHERE order_id=$1",
      [orders[1]],
    );
    expect(rows[0].state).toBe("committed");
  });
  it("rejects an out-of-pool gift and preserves claims", async () => {
    await db.query(
      "UPDATE public.store_gwp_offers SET campaign_limit=NULL,gift_variant_id=$2 WHERE id=$1",
      [offerId, variantId],
    );
    await expect(
      db.query("UPDATE public.orders SET commerce_quote=$2::jsonb WHERE id=$1", [
        orders[2],
        JSON.stringify({
          lines: [{ ...quote.lines[0], variant_id: "77777777-7777-4777-8777-777777777777" }],
        }),
      ]),
    ).rejects.toThrow(/GIFT_CLAIM_VARIANT_NOT_PERMITTED/);
  });
  it("refuses a second claim by one user with an explicit per-customer limit", async () => {
    await db.query(
      "UPDATE public.store_gwp_offers SET campaign_limit=NULL,per_customer_limit=1 WHERE id=$1",
      [offerId],
    );
    await db.query("UPDATE public.orders SET commerce_quote=$2::jsonb WHERE id=$1", [
      orders[2],
      JSON.stringify(quote),
    ]);
    await expect(
      db.query("UPDATE public.orders SET commerce_quote=$2::jsonb WHERE id=$1", [
        orders[3],
        JSON.stringify(quote),
      ]),
    ).rejects.toThrow(/GIFT_CLAIM_CUSTOMER_LIMIT/);
    const { rows } = await db.query<{ state: string }>(
      "SELECT state FROM public.store_gwp_claims WHERE order_id=$1",
      [orders[3]],
    );
    expect(rows).toHaveLength(0);
  });
  it("refuses a stale quote after a campaign configuration change", async () => {
    await db.query(
      "UPDATE public.store_gwp_offers SET updated_at='2026-11-23T01:00:00Z' WHERE id=$1",
      [offerId],
    );
    await expect(
      db.query("UPDATE public.orders SET commerce_quote=$2::jsonb WHERE id=$1", [
        orders[3],
        JSON.stringify(quote),
      ]),
    ).rejects.toThrow(/GIFT_CLAIM_STALE_CAMPAIGN/);
  });
  it("refuses unreserved physical preorder gifts even with stock in the listing", async () => {
    await db.query(
      "UPDATE public.store_gwp_offers SET updated_at='2026-11-23T00:00:00Z' WHERE id=$1",
      [offerId],
    );
    await expect(
      db.query("UPDATE public.orders SET commerce_quote=$2::jsonb WHERE id=$1", [
        orders[3],
        JSON.stringify({
          lines: [{ ...quote.lines[0], inventory_policy: "preorder", preorder: true }],
        }),
      ]),
    ).rejects.toThrow(/GIFT_CLAIM_STOCK_POLICY_INVALID/);
  });
});

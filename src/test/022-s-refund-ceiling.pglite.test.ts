/**
 * 022 / lane S / T016 — FR-012 refund ceiling, executed against PGlite.
 *
 * What is REAL here:
 *  - the shipped function body, read straight out of
 *    supabase/migrations/20261022091000_refund_ceiling.sql;
 *  - the real `order_status` members (pending, paid, packed, shipped, delivered,
 *    cancelled, refunded, failed, abandoned, pending_review);
 *  - the real `payments` / `refund_requests` columns the guard reads.
 *
 * What is STUBBED (stated so the evidence class stays honest):
 *  - the surrounding tables are a minimal copy of the live shape, not the full
 *    schema, and no RLS policy is exercised here.
 *  - PGlite is a single connection, so the FOR UPDATE lock cannot be proven by
 *    two live transactions. The cumulative ceiling is proven by sequencing a
 *    settled refund before the next request; the lock itself is asserted from
 *    the shipped SQL text.
 *
 * Evidence class: LOCAL_TESTED (PGlite). Not LIVE_DB_PROVEN.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const root = join(__dirname, "..", "..");
const MIGRATION = "supabase/migrations/20261022091000_refund_ceiling.sql";
const sql = readFileSync(join(root, MIGRATION), "utf8");

function extractFunction(source: string, name: string): string {
  const m = source.match(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\b[\\s\\S]*?\\$\\$;`));
  if (!m) throw new Error(`function ${name} not found in ${MIGRATION}`);
  return m[0];
}

const ORDER = "11111111-1111-4111-8111-111111111111";
const ORDER2 = "22222222-2222-4222-8222-222222222222";

let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE TYPE public.order_status AS ENUM
      ('pending','paid','shipped','delivered','cancelled','refunded','packed','pending_review','failed','abandoned','refund_requested');
    CREATE TYPE public.payment_status AS ENUM ('pending','succeeded','failed','refunded','partially_refunded');

    CREATE TABLE public.orders (
      id uuid PRIMARY KEY,
      status public.order_status NOT NULL DEFAULT 'pending',
      total_cents integer NOT NULL DEFAULT 0,
      currency text NOT NULL DEFAULT 'MYR'
    );
    CREATE TABLE public.payments (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      order_id uuid NOT NULL REFERENCES public.orders(id),
      amount_cents integer NOT NULL,
      status public.payment_status NOT NULL DEFAULT 'succeeded',
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE public.refund_requests (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      order_id uuid NOT NULL REFERENCES public.orders(id),
      amount_cents integer NOT NULL,
      status text NOT NULL,
      idempotency_key text
    );
  `);
  await db.exec(extractFunction(sql, "assert_refund_allowed"));
});

beforeEach(async () => {
  await db.exec(`DELETE FROM public.refund_requests; DELETE FROM public.payments; DELETE FROM public.orders;`);
});

async function seedOrder(status: string, total: number, captured: number | null) {
  await db.query(`INSERT INTO public.orders (id, status, total_cents) VALUES ($1, $2::public.order_status, $3)`, [
    ORDER,
    status,
    total,
  ]);
  if (captured !== null) {
    await db.query(`INSERT INTO public.payments (order_id, amount_cents, status) VALUES ($1, $2, 'succeeded')`, [
      ORDER,
      captured,
    ]);
  }
}

async function refund(orderId: string, amount: number) {
  return db.query<{ result: any }>(`SELECT public.assert_refund_allowed($1, $2) AS result`, [orderId, amount]);
}

async function expectRefusal(fn: () => Promise<unknown>, pattern: RegExp) {
  await expect(fn()).rejects.toThrow(pattern);
}

describe("refund ceiling", () => {
  it("refuses an order that was never paid", async () => {
    await seedOrder("pending", 19900, 19900);
    await expectRefusal(() => refund(ORDER, 5000), /refund_status_not_allowed/);
  });

  it("refuses a cancelled order even though money was captured", async () => {
    await seedOrder("cancelled", 19900, 19900);
    await expectRefusal(() => refund(ORDER, 1000), /refund_status_not_allowed/);
  });

  it("refuses a fully refunded order — refunded is terminal", async () => {
    await seedOrder("refunded", 19900, 19900);
    await expectRefusal(() => refund(ORDER, 1000), /refund_status_not_allowed/);
  });

  it("allows a paid order and reports the remaining ceiling", async () => {
    await seedOrder("paid", 19900, 19900);
    const { rows } = await refund(ORDER, 5000);
    expect(rows[0].result).toMatchObject({
      order_status: "paid",
      captured_cents: 19900,
      refunded_cents: 0,
      requested_cents: 5000,
      remaining_cents: 19900,
      fully_refunded_after: false,
    });
  });

  it("allows fulfilment states (packed, shipped, delivered)", async () => {
    for (const status of ["packed", "shipped", "delivered"]) {
      await db.exec(`DELETE FROM public.refund_requests; DELETE FROM public.payments; DELETE FROM public.orders;`);
      await seedOrder(status, 10000, 10000);
      const { rows } = await refund(ORDER, 1000);
      expect(rows[0].result.order_status).toBe(status);
    }
  });

  it("allows a customer-requested refund (refund_requested) and reports the ceiling", async () => {
    await seedOrder("refund_requested", 10000, 10000);
    const { rows } = await refund(ORDER, 2500);
    expect(rows[0].result).toMatchObject({ order_status: "refund_requested", requested_cents: 2500, remaining_cents: 10000 });
  });

  it("still refuses pending_review, which is not a fulfilment or refund-request state", async () => {
    await seedOrder("pending_review", 10000, 10000);
    await expectRefusal(() => refund(ORDER, 1000), /refund_status_not_allowed/);
  });

  it("is documented as an advisory pre-check, with guard_refund_claim as the authoritative ceiling", () => {
    expect(sql).toMatch(/early advisory pre-check/i);
    expect(sql).toMatch(/guard_refund_claim trigger \(20260926102000\)/);
  });

  it("caps the cumulative refund at the captured amount", async () => {
    await seedOrder("paid", 10000, 10000);
    await db.query(`INSERT INTO public.refund_requests (order_id, amount_cents, status) VALUES ($1, 6000, 'refunded')`, [
      ORDER,
    ]);
    await expectRefusal(() => refund(ORDER, 6000), /refund_exceeds_captured/);
    // Exactly the remainder is still allowed.
    const { rows } = await refund(ORDER, 4000);
    expect(rows[0].result).toMatchObject({ refunded_cents: 6000, remaining_cents: 4000, fully_refunded_after: true });
  });

  it("does not count an in-flight (processing) refund as returned money", async () => {
    await seedOrder("paid", 10000, 10000);
    await db.query(`INSERT INTO public.refund_requests (order_id, amount_cents, status) VALUES ($1, 9000, 'processing')`, [
      ORDER,
    ]);
    const { rows } = await refund(ORDER, 10000);
    expect(rows[0].result.refunded_cents).toBe(0);
  });

  it("refuses an order with no captured payment", async () => {
    await seedOrder("paid", 10000, null);
    await expectRefusal(() => refund(ORDER, 100), /refund_no_captured_payment/);
  });

  it("refuses a zero or negative amount", async () => {
    await seedOrder("paid", 10000, 10000);
    await expectRefusal(() => refund(ORDER, 0), /refund_invalid_amount/);
    await expectRefusal(() => refund(ORDER, -5), /refund_invalid_amount/);
  });

  it("refuses an unknown order", async () => {
    await expectRefusal(() => refund(ORDER2, 100), /refund_order_not_found/);
  });

  it("serializes concurrent refunds on the order row", () => {
    const body = extractFunction(sql, "assert_refund_allowed");
    // The lock is what makes the ceiling hold under two callers; without it the
    // check is a read-then-write race, which is exactly the defect.
    expect(body).toMatch(/FROM public\.orders WHERE id = p_order_id FOR UPDATE/);
  });

  it("is service-role only", () => {
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.assert_refund_allowed\(uuid, integer\) FROM PUBLIC, anon, authenticated/);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.assert_refund_allowed\(uuid, integer\) TO service_role/);
  });
});

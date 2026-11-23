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
    CREATE TYPE public.order_status AS ENUM ('abandoned','paid','packed','shipped','delivered','refunded','pending_review');
    CREATE TABLE public.orders (
      id uuid PRIMARY KEY, created_at timestamptz NOT NULL,
      status public.order_status NOT NULL, total_cents integer NOT NULL,
      subtotal_cents integer NOT NULL DEFAULT 0, shipping_cents integer NOT NULL DEFAULT 0,
      currency text NOT NULL, payment_mode text
    );
    CREATE TABLE public.product_variants (
      id uuid PRIMARY KEY, product_id uuid NOT NULL
    );
    CREATE TABLE public.order_items (
      id uuid PRIMARY KEY, order_id uuid NOT NULL REFERENCES public.orders(id),
      variant_id uuid NULL,
      product_title text NOT NULL, quantity integer NOT NULL,
      unit_price_cents integer NOT NULL
    );
    CREATE TABLE public.order_entitlements (
      id uuid PRIMARY KEY, order_id uuid NOT NULL REFERENCES public.orders(id), kind text NOT NULL
    );
    CREATE TABLE public.payments (
      id uuid PRIMARY KEY, order_id uuid NOT NULL REFERENCES public.orders(id),
      status text NOT NULL, amount_cents integer NOT NULL, currency text NOT NULL,
      provider text NOT NULL, provider_ref text, created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE public.refund_requests (
      id uuid PRIMARY KEY, order_id uuid NOT NULL REFERENCES public.orders(id),
      payment_id uuid NULL REFERENCES public.payments(id),
      rail_id text NOT NULL DEFAULT 'hitpay-online',
      status text NOT NULL, amount_cents integer NOT NULL, provider_ref text
    );
    GRANT USAGE ON SCHEMA public TO service_role;
    GRANT SELECT ON public.orders,public.product_variants,public.order_items,public.order_entitlements,
      public.payments,public.refund_requests TO service_role;
  `);
  // Simulate the earlier PR #178 function already deployed with an extra
  // executor. CREATE OR REPLACE retains that ACL unless migration revokes it.
  await pg.exec(`
    CREATE ROLE spec037_extra_executor NOLOGIN;
    CREATE ROLE spec037_downstream_executor NOLOGIN;
    CREATE ROLE "PUBLIC" NOLOGIN;
    CREATE FUNCTION public.store_merchandise_sales_snapshot_v1(timestamptz,timestamptz)
      RETURNS jsonb LANGUAGE sql AS $stub$ SELECT '{}'::jsonb $stub$;
    GRANT EXECUTE ON FUNCTION public.store_merchandise_sales_snapshot_v1(timestamptz,timestamptz)
      TO spec037_extra_executor WITH GRANT OPTION;
    SET ROLE spec037_extra_executor;
    GRANT EXECUTE ON FUNCTION public.store_merchandise_sales_snapshot_v1(timestamptz,timestamptz)
      TO spec037_downstream_executor;
    RESET ROLE;
    GRANT EXECUTE ON FUNCTION public.store_merchandise_sales_snapshot_v1(timestamptz,timestamptz)
      TO "PUBLIC";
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
    INSERT INTO public.product_variants(id,product_id)
    VALUES ($1,$2),($3,$4),($5,$6)
  `,[uuid(101),uuid(201),uuid(102),uuid(202),uuid(103),uuid(203)]);
  await pg.query("UPDATE public.order_items SET variant_id = $1 WHERE order_id = $2",
    [uuid(101),id.live]);
  await pg.query(`
    INSERT INTO public.order_entitlements(id,order_id,kind)
    VALUES ($1,$2,'flex_entry'),($3,$4,'flex_entry')
  `, [uuid(21),id.entitlement,uuid(22),id.mixed]);
  await pg.query(`
    INSERT INTO public.payments(id,order_id,status,amount_cents,currency,provider,provider_ref)
    VALUES ($1,$2,'succeeded',2500,'MYR','hitpay','hp_live_fixture'),
           ($3,$4,'succeeded',5000,'MYR','hitpay','hp_sandbox_fixture')
  `,[uuid(31),id.live,uuid(32),id.sandbox]);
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
    expect(byId[id.live]).toHaveProperty("payment_rows");
    expect(byId[id.live]).toHaveProperty("refund_rows");
    expect(byId[id.live].payment_rows).toMatchObject([{
      status:"succeeded",amount_cents:2500,currency:"MYR",provider:"hitpay",
      provider_ref:"hp_live_fixture",provider_ref_global_count:1,
    }]);
    expect(byId[id.live].refund_rows).toEqual([]);
    expect(byId[id.live].payment_count).toBe(1);
    expect(byId[id.live].refund_count).toBe(0);
    expect(byId[id.live].order_items).toEqual([{
      variant_id:uuid(101),product_id:uuid(201),
      product_title:"Jersey",quantity:1,unit_price_cents:2000,
    }]);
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
  it("revokes stale EXECUTE grants from a prior migration before granting only service_role", async () => {
    const acl = await pg.query<{stale:boolean;delegated:boolean;named_public_stale:boolean;admin:boolean}>(`
      SELECT
        has_function_privilege('spec037_extra_executor',
          'public.store_merchandise_sales_snapshot_v1(timestamptz,timestamptz)','EXECUTE') AS stale,
        has_function_privilege('spec037_downstream_executor',
          'public.store_merchandise_sales_snapshot_v1(timestamptz,timestamptz)','EXECUTE') AS delegated,
        EXISTS(
          SELECT 1 FROM pg_catalog.pg_proc fn
          CROSS JOIN LATERAL pg_catalog.aclexplode(fn.proacl) acl
          WHERE fn.oid='public.store_merchandise_sales_snapshot_v1(timestamptz,timestamptz)'::regprocedure
            AND acl.grantee=(SELECT oid FROM pg_catalog.pg_roles WHERE rolname='PUBLIC')
            AND acl.privilege_type='EXECUTE'
        ) AS named_public_stale,
        has_function_privilege('service_role',
          'public.store_merchandise_sales_snapshot_v1(timestamptz,timestamptz)','EXECUTE') AS admin
    `);
    expect(acl.rows[0]).toEqual({ stale: false, delegated: false, named_public_stale: false, admin: true });
  });
  it("reads provider capture and confirmed refund as one consistent financial statement", async () => {
    const before = await snapshot();
    const old = before.rows.find((o) => o.id === id.live);
    expect(old.payment_rows).toHaveLength(1);
    expect(old.refund_rows).toHaveLength(0);
    await pg.query("INSERT INTO public.refund_requests(id,order_id,payment_id,rail_id,status,amount_cents,provider_ref) VALUES ($1,$2,$3,'hitpay-online','refunded',200,'rf_fixture')", [uuid(41),id.live,uuid(31)]);
    const after = await snapshot();
    expect(after.rows.find((o) => o.id === id.live).refund_rows).toMatchObject([
      {status:"refunded",amount_cents:200,provider_ref:"rf_fixture",
       payment_id:uuid(31),rail_id:"hitpay-online",provider_ref_global_count:1},
    ]);
    expect(old.refund_rows).toEqual([]);
  });

  it("exposes a reused provider capture reference outside the report cohort in the SAME snapshot", async () => {
    // An old order cannot contribute to this month, but its provider ref
    // still prohibits counting the same charge as two separate captures
    // even when the out-of-cohort provider_ref has tabs at both edges.
    const outOfWindowOrder = uuid(5);
    const outOfWindowPayment = uuid(35);
    await pg.query(
      "INSERT INTO public.orders(id,created_at,status,total_cents,currency,payment_mode) VALUES ($1,'2025-11-20T02:00:00Z','paid',2500,'MYR','live')",
      [outOfWindowOrder],
    );
    await pg.query(
      "INSERT INTO public.payments(id,order_id,status,amount_cents,currency,provider,provider_ref) VALUES ($1,$2,'succeeded',2500,'MYR','hitpay',$3)",
      [outOfWindowPayment,outOfWindowOrder,"\thp_live_fixture\t"],
    );
    try {
      const s = await snapshot();
      expect(s.rows).toHaveLength(4);
      const current = s.rows.find((o) => o.id === id.live);
      expect(current.payment_rows[0].provider_ref_global_count).toBe(2);
    } finally {
      await pg.query("DELETE FROM public.payments WHERE id=$1",[outOfWindowPayment]);
      await pg.query("DELETE FROM public.orders WHERE id=$1",[outOfWindowOrder]);
    }
  });

  it("flags a confirmed refund stored under a DIFFERENT order but bound to this capture", async () => {
    const otherOrder = uuid(8);
    const crossRefund = uuid(48);
    await pg.query(
      "INSERT INTO public.orders(id,created_at,status,total_cents,currency,payment_mode) VALUES ($1,'2025-01-20T02:00:00Z','paid',100,'MYR','live')",
      [otherOrder],
    );
    await pg.query(
      "INSERT INTO public.refund_requests(id,order_id,payment_id,rail_id,status,amount_cents,provider_ref) VALUES ($1,$2,$3,'hitpay-online','refunded',500,'rf_cross_order')",
      [crossRefund,otherOrder,uuid(31)],
    );
    try {
      const s = await snapshot();
      expect(s.complete).toBe(true);
      expect(s.rows.find((o) => o.id === id.live).refund_cross_order_conflict).toBe(true);
    } finally {
      await pg.query("DELETE FROM public.refund_requests WHERE id=$1",[crossRefund]);
      await pg.query("DELETE FROM public.orders WHERE id=$1",[otherOrder]);
    }
  });

  it("finds same-rail trimmed duplicate refund references in another financial cohort", async () => {
    const outsideOrder = uuid(7);
    const outsideRefund = uuid(47);
    await pg.query(
      "INSERT INTO public.orders(id,created_at,status,total_cents,currency,payment_mode) VALUES ($1,'2025-11-20T02:00:00Z','paid',100,'MYR','live')",
      [outsideOrder],
    );
    await pg.query(
      "INSERT INTO public.refund_requests(id,order_id,rail_id,status,amount_cents,provider_ref) VALUES ($1,$2,'hitpay-online','refunded',100,$3)",
      [outsideRefund,outsideOrder,"\trf_fixture\t"],
    );
    try {
      const s = await snapshot();
      const live = s.rows.find((o) => o.id === id.live);
      expect(live.refund_rows[0].provider_ref_global_count).toBe(2);
    } finally {
      await pg.query("DELETE FROM public.refund_requests WHERE id=$1",[outsideRefund]);
      await pg.query("DELETE FROM public.orders WHERE id=$1",[outsideOrder]);
    }
  });

  it("uses half-open date windows so adjacent reports cannot count one boundary order twice", async () => {
    const exactBoundary = "2026-11-21T00:00:00Z";
    const boundaryOrder = uuid(6);
    await pg.query(
      "INSERT INTO public.orders(id,created_at,status,total_cents,currency,payment_mode) VALUES ($1,$2,'paid',100,'MYR','sandbox')",
      [boundaryOrder,exactBoundary],
    );
    try {
      const before = await pg.query<{snap:any}>(
        "SELECT public.store_merchandise_sales_snapshot_v1($1::timestamptz,$2::timestamptz) AS snap",
        [FROM,exactBoundary],
      );
      const after = await pg.query<{snap:any}>(
        "SELECT public.store_merchandise_sales_snapshot_v1($1::timestamptz,$2::timestamptz) AS snap",
        [exactBoundary,TO],
      );
      expect(before.rows[0].snap.rows.some((o:any) => o.id===boundaryOrder)).toBe(false);
      expect(after.rows[0].snap.rows.some((o:any) => o.id===boundaryOrder)).toBe(true);
    } finally {
      await pg.query("DELETE FROM public.orders WHERE id=$1",[boundaryOrder]);
    }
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
  it("rejects NULL or reversed timestamps at SQL RPC boundary instead of returning an apparently complete empty total", async () => {
    const missing = await pg.query<{snap: any}>(
      "SELECT public.store_merchandise_sales_snapshot_v1(NULL::timestamptz,NULL::timestamptz) AS snap",
    );
    expect(missing.rows[0].snap).toMatchObject({version:1,complete:false,rows:[]});
    const reversed = await pg.query<{snap: any}>(
      "SELECT public.store_merchandise_sales_snapshot_v1($1::timestamptz,$2::timestamptz) AS snap",
      [TO,FROM],
    );
    expect(reversed.rows[0].snap).toMatchObject({version:1,complete:false,rows:[]});
  });
  it("refuses silent RLS-clipped refund receipts instead of a complete but overstated net", async () => {
    // Negative authorization: service_role has SELECT yet is NOT BYPASSRLS in
    // this disposable PGlite fixture. Without row_security=off, the RPC
    // silently returns [] refund_rows and can overstate captured net.
    await pg.exec("ALTER TABLE public.refund_requests ENABLE ROW LEVEL SECURITY");
    try {
      await pg.exec("SET ROLE service_role");
      try {
        await expect(snapshot()).rejects.toThrow(/row-level security|row_security|query would be affected/i);
      } finally {
        await pg.exec("RESET ROLE");
      }
    } finally {
      await pg.exec("ALTER TABLE public.refund_requests DISABLE ROW LEVEL SECURITY");
    }
  });

  it("holds entire payload out when a child relation has more than 100 rows", async () => {
    await pg.query(`
      INSERT INTO public.payments(id,order_id,status,amount_cents,currency,provider,provider_ref)
      SELECT md5('extra-payment-' || i::text)::uuid,$1,'pending',0,'MYR','hitpay','extra-' || i::text
      FROM generate_series(1,101) AS i
    `,[id.live]);
    try {
      const s = await snapshot();
      expect(s.complete).toBe(false);
      expect(s.rows).toEqual([]); // no partial money/transaction identifiers returned
    } finally {
      await pg.query("DELETE FROM public.payments WHERE provider_ref LIKE 'extra-%'");
    }
  },45_000);
  it("caps the complete order window at 5000 without returning an apparently complete oversized report", async () => {
    await pg.exec(`
      INSERT INTO public.orders (id,created_at,status,total_cents,currency,payment_mode)
      SELECT md5('synthetic-order-' || i::text)::uuid, '2026-11-21T00:00:00Z', 'paid', 100, 'MYR', 'sandbox'
      FROM generate_series(1,5001) AS i
    `);
    const s = await snapshot();
    expect(s.complete).toBe(false);
    expect(s.rows).toHaveLength(0); // no partial customer/money data on overflow
  }, 45_000);
});

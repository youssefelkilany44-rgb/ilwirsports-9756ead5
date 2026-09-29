const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { PGlite } = require(process.env.ILWIR_PGLITE_MODULE || "@electric-sql/pglite");

const migration = readFileSync(path.join(__dirname, "..", "supabase", "migrations",
  "20260926102000_refund_local_settlement.sql"), "utf8");
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

async function main() {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role BYPASSRLS;
      CREATE SCHEMA auth;
      CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$
        SELECT current_setting('request.jwt.claim.role', true) $$;
      CREATE TABLE public.orders(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        status text NOT NULL, total_cents integer NOT NULL, currency text NOT NULL,
        user_id uuid, notes text, organizer_user_id uuid, commission_rate_bps_snapshot integer,
        commission_cents integer DEFAULT 0, net_to_organizer_cents integer DEFAULT 0,
        stock_restored boolean NOT NULL DEFAULT false, refund_of_order_id uuid UNIQUE);
      CREATE TABLE public.payments(id uuid PRIMARY KEY, order_id uuid REFERENCES public.orders(id),
        status text NOT NULL, amount_cents integer NOT NULL, provider_ref text,
        created_at timestamptz DEFAULT now());
      CREATE TABLE public.refund_requests(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        order_id uuid REFERENCES public.orders(id), idempotency_key text UNIQUE,
        rail_id text, amount_cents integer, reason text, status text, provider_ref text,
        response_payload jsonb, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
      CREATE FUNCTION public.create_order_refund_reversal(_order_id uuid)
        RETURNS TABLE(id uuid, was_created boolean) LANGUAGE plpgsql SECURITY DEFINER AS $$
        DECLARE v_orig public.orders%ROWTYPE;
        BEGIN
          SELECT * INTO v_orig FROM public.orders WHERE id = _order_id;
          IF NOT FOUND THEN RAISE EXCEPTION 'order missing'; END IF;
          RETURN QUERY SELECT NULL::uuid, false;
        END $$;
      CREATE FUNCTION public.restock_order_items(_order_id uuid)
        RETURNS integer LANGUAGE plpgsql SECURITY DEFINER AS $$
        BEGIN
          UPDATE public.orders SET stock_restored = true WHERE id = _order_id
            AND NOT stock_restored;
          IF FOUND THEN RETURN 1; END IF;
          RETURN 0;
        END $$;
      INSERT INTO public.orders(id,status,total_cents,currency) VALUES
        ('${id(1)}','paid',1000,'MYR'), ('${id(2)}','paid',1000,'MYR'),
        ('${id(3)}','paid',1000,'MYR'), ('${id(4)}','paid',1000,'MYR');
      INSERT INTO public.payments(id,order_id,status,amount_cents,provider_ref) VALUES
        ('${id(11)}','${id(1)}','succeeded',1000,'PROVIDER-1'),
        ('${id(12)}','${id(2)}','succeeded',1000,'PROVIDER-2'),
        ('${id(13)}','${id(3)}','succeeded',1000,'PROVIDER-3'),
        ('${id(14)}','${id(4)}','succeeded',1000,'PROVIDER-4');
    `);
    // Negative control: the predecessor permits direct authenticated claims.
    await db.exec("GRANT USAGE ON SCHEMA public TO authenticated, service_role");
    await db.exec("GRANT SELECT ON public.orders, public.payments, public.refund_requests TO service_role");
    await db.exec("GRANT INSERT ON public.refund_requests TO authenticated");
    await db.exec("SET ROLE authenticated");
    await db.query(`INSERT INTO public.refund_requests(order_id,idempotency_key,amount_cents,status)
      VALUES ($1,'predecessor-claim',1,'processing')`, [id(1)]);
    await db.exec("RESET ROLE");
    await db.exec("DELETE FROM public.refund_requests WHERE idempotency_key='predecessor-claim'");

    await db.exec(migration);
    const patched = (await db.query("SELECT pg_get_functiondef('public.create_order_refund_reversal(uuid)'::regprocedure) AS body")).rows[0].body;
    assert.match(patched, /WHERE o\.id = _order_id FOR UPDATE/);
    await db.exec("SET ROLE authenticated");
    await assert.rejects(db.query(`INSERT INTO public.refund_requests(order_id,idempotency_key,amount_cents,status)
      VALUES ($1,'forged-claim',1,'processing')`, [id(1)]), /permission denied/);
    await db.exec("RESET ROLE");

    await db.exec("SET ROLE service_role");
    await db.exec("SET request.jwt.claim.role='service_role'");
    let result = (await db.query("SELECT public.record_hitpay_refund_snapshot($1,400) AS result", [id(11)])).rows[0].result;
    assert.equal(result.inserted, true);
    assert.equal((await db.query("SELECT status FROM public.payments WHERE id=$1", [id(11)])).rows[0].status, "succeeded");
    await assert.rejects(db.query("SELECT public.record_hitpay_refund_snapshot($1,1200)", [id(11)]), /refund_snapshot_invalid/);
    assert.equal((await db.query("SELECT sum(amount_cents)::integer AS n FROM public.refund_requests WHERE order_id=$1", [id(1)])).rows[0].n, 400);
    result = (await db.query("SELECT public.record_hitpay_refund_snapshot($1,1000) AS result", [id(11)])).rows[0].result;
    assert.equal(result.inserted, true);
    result = (await db.query("SELECT public.record_hitpay_refund_snapshot($1,1000) AS result", [id(11)])).rows[0].result;
    assert.equal(result.inserted, false);
    assert.equal((await db.query("SELECT sum(amount_cents)::integer AS n FROM public.refund_requests WHERE order_id=$1", [id(1)])).rows[0].n, 1000);
    assert.equal((await db.query("SELECT status FROM public.payments WHERE id=$1", [id(11)])).rows[0].status, "refunded");
    assert.equal((await db.query("SELECT stock_restored AS restored FROM public.orders WHERE id=$1", [id(1)])).rows[0].restored, false);
    await db.exec("RESET ROLE");

    await assert.rejects(db.query(`INSERT INTO public.refund_requests(order_id,payment_id,idempotency_key,rail_id,
      amount_cents,status,restock_requested) VALUES ($1,$2,'over-capture','hitpay-online',1001,'processing',true)`,
      [id(2), id(12)]), /EXCEEDS_CAPTURED_AMOUNT/);
    await db.query(`INSERT INTO public.refund_requests(order_id,payment_id,idempotency_key,rail_id,
      amount_cents,status,restock_requested) VALUES ($1,$2,'app-claim','hitpay-online',1000,'processing',true)`, [id(2), id(12)]);
    await db.exec("UPDATE public.refund_requests SET status='refunded',provider_ref='PROVIDER-REFUND' WHERE idempotency_key='app-claim'");
    await db.exec("SET ROLE service_role");
    await db.exec("SET request.jwt.claim.role='service_role'");
    result = (await db.query("SELECT public.settle_order_refund('app-claim') AS result")).rows[0].result;
    assert.equal(result.settled, true);
    assert.equal(result.restored, 1);
    result = (await db.query("SELECT public.settle_order_refund('app-claim') AS result")).rows[0].result;
    assert.equal(result.already, true);
    assert.equal((await db.query("SELECT stock_restored AS restored FROM public.orders WHERE id=$1", [id(2)])).rows[0].restored, true);
    await db.exec("RESET ROLE");

    // SQL-03: legacy-shaped app claim (no payment_id / restock_requested) binds
    // the captured payment and defaults to no restock.
    await db.query(`INSERT INTO public.refund_requests(order_id,idempotency_key,rail_id,amount_cents,status)
      VALUES ($1,'legacy-claim','hitpay-online',300,'processing')`, [id(3)]);
    let row = (await db.query("SELECT payment_id, restock_requested FROM public.refund_requests WHERE idempotency_key='legacy-claim'")).rows[0];
    assert.equal(row.payment_id, id(13));
    assert.equal(row.restock_requested, false);
    await assert.rejects(db.query(`INSERT INTO public.refund_requests(order_id,idempotency_key,rail_id,amount_cents,status)
      VALUES ($1,'legacy-second','hitpay-online',1,'processing')`, [id(3)]), /REFUND_ALREADY_IN_FLIGHT/);

    // SQL-03: legacy webhook-shaped provider refund (status refunded, provider_ref,
    // no payment_id, no GUC) as service_role is recorded, never restocks.
    await db.exec("GRANT INSERT ON public.refund_requests TO service_role");
    await db.exec("SET ROLE service_role");
    await db.exec("SET request.jwt.claim.role='service_role'");
    await db.query(`INSERT INTO public.refund_requests(order_id,idempotency_key,rail_id,amount_cents,status,provider_ref)
      VALUES ($1,'hitpay:snapshot:PROVIDER-4:600','hitpay-online',600,'refunded','PROVIDER-4')`, [id(4)]);
    row = (await db.query("SELECT payment_id, restock_requested FROM public.refund_requests WHERE order_id=$1", [id(4)])).rows[0];
    assert.equal(row.payment_id, id(14));
    assert.equal(row.restock_requested, false);
    // A second unsettled provider refund is still recorded (money already moved).
    await db.query(`INSERT INTO public.refund_requests(order_id,idempotency_key,rail_id,amount_cents,status,provider_ref)
      VALUES ($1,'hitpay:snapshot:PROVIDER-4:1000','hitpay-online',400,'refunded','PROVIDER-4')`, [id(4)]);
    // Over-refund protection is kept on the provider path.
    await assert.rejects(db.query(`INSERT INTO public.refund_requests(order_id,idempotency_key,rail_id,amount_cents,status,provider_ref)
      VALUES ($1,'hitpay:snapshot:PROVIDER-4:1001','hitpay-online',1,'refunded','PROVIDER-4')`, [id(4)]), /EXCEEDS_CAPTURED_AMOUNT/);
    // A provider-confirmed row may never request restock.
    await assert.rejects(db.query(`INSERT INTO public.refund_requests(order_id,idempotency_key,rail_id,amount_cents,status,provider_ref,restock_requested)
      VALUES ($1,'forged-restock','hitpay-online',1,'refunded','PROVIDER-3',true)`, [id(3)]), /refund_claim_invalid/);
    await db.exec("RESET ROLE");
    await db.exec("RESET request.jwt.claim.role");
    // Non-service callers without the snapshot GUC cannot pre-settle a refund.
    await assert.rejects(db.query(`INSERT INTO public.refund_requests(order_id,idempotency_key,rail_id,amount_cents,status,provider_ref)
      VALUES ($1,'unauth-settled','hitpay-online',1,'refunded','X')`, [id(3)]), /refund_claim_invalid/);
    process.stdout.write("PASS refund settlement partial/full replay, app claim, legacy claim/webhook compat and role boundary\n");
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

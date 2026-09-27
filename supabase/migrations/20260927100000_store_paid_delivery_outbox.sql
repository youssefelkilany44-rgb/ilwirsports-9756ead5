BEGIN;
SET LOCAL lock_timeout = '5s';

-- These jobs are created in the same transaction that first marks an order paid.
-- No old orders are backfilled, and no customer or admin can read the queue.
CREATE TABLE public.store_paid_delivery_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('merchant_email', 'buyer_receipt')),
  recipient_user_id uuid,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'sending', 'accepted', 'suppressed', 'failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  lease_id uuid,
  lease_until timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT store_paid_delivery_recipient_shape CHECK (
    (kind = 'merchant_email' AND recipient_user_id IS NOT NULL) OR
    (kind = 'buyer_receipt' AND recipient_user_id IS NULL)
  ),
  UNIQUE (order_id, kind, recipient_user_id)
);
CREATE UNIQUE INDEX store_paid_one_buyer_receipt
  ON public.store_paid_delivery_jobs(order_id) WHERE kind = 'buyer_receipt';
CREATE INDEX store_paid_delivery_due
  ON public.store_paid_delivery_jobs(next_attempt_at, id)
  WHERE status IN ('queued', 'sending');
ALTER TABLE public.store_paid_delivery_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_paid_delivery_jobs FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.store_paid_delivery_jobs TO service_role;

CREATE OR REPLACE FUNCTION public.enqueue_store_paid_delivery()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.status::text <> 'paid' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status::text = 'paid' THEN RETURN NEW; END IF;
  END IF;
  -- orders is shared with sports entry fees. Only a complete, server-priced
  -- Store quote identifies an order eligible for Store delivery messages.
  IF jsonb_typeof(NEW.commerce_quote) IS DISTINCT FROM 'object'
     OR COALESCE(NEW.commerce_quote->>'quote_hash', '') !~ '^[a-f0-9]{64}$'
     OR NEW.commerce_quote->>'grand_total_cents' IS DISTINCT FROM NEW.total_cents::text
     OR NEW.commerce_quote->>'currency' IS DISTINCT FROM NEW.currency THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.store_paid_delivery_jobs(order_id, kind, recipient_user_id)
    SELECT NEW.id, 'merchant_email', staff.user_id
      FROM (SELECT DISTINCT user_id FROM public.user_roles
            WHERE role IN ('admin', 'super_admin')) staff
    ON CONFLICT (order_id, kind, recipient_user_id) DO NOTHING;
  INSERT INTO public.store_paid_delivery_jobs(order_id, kind)
    VALUES (NEW.id, 'buyer_receipt')
    ON CONFLICT (order_id) WHERE kind = 'buyer_receipt' DO NOTHING;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.enqueue_store_paid_delivery() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS enqueue_store_paid_delivery ON public.orders;
CREATE TRIGGER enqueue_store_paid_delivery
AFTER INSERT OR UPDATE OF status ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.enqueue_store_paid_delivery();

CREATE OR REPLACE FUNCTION public.claim_store_paid_deliveries()
RETURNS SETOF public.store_paid_delivery_jobs LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public AS $$
BEGIN
  UPDATE public.store_paid_delivery_jobs
     SET status = 'failed', last_error = 'attempt_limit', lease_id = NULL, lease_until = NULL
   WHERE attempts >= 5 AND status IN ('queued', 'sending')
     AND coalesce(lease_until, now()) <= now();
  RETURN QUERY
    WITH due AS (
      SELECT id FROM public.store_paid_delivery_jobs
       WHERE attempts < 5 AND next_attempt_at <= now()
         AND (status = 'queued' OR (status = 'sending' AND lease_until < now()))
       ORDER BY next_attempt_at, id FOR UPDATE SKIP LOCKED LIMIT 10
    )
    UPDATE public.store_paid_delivery_jobs j
       SET status = 'sending', attempts = attempts + 1,
           lease_id = gen_random_uuid(), lease_until = now() + interval '5 minutes'
      FROM due WHERE j.id = due.id RETURNING j.*;
END $$;
REVOKE ALL ON FUNCTION public.claim_store_paid_deliveries() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_store_paid_deliveries() TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;

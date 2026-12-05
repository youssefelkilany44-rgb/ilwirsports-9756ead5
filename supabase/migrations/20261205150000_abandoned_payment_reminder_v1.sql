-- Abandoned HitPay payment: ONE reminder email ~25 minutes into the 30-minute
-- reservation window. ADDITIVE ONLY: new table, new functions, new cron job.
-- It never touches orders, payments, store_payment_attempts or any payment function.
-- Idempotent: safe to run more than once in the SQL editor.
SET lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.store_payment_reminders (
  order_id uuid PRIMARY KEY REFERENCES public.orders(id) ON DELETE CASCADE,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'claimed' CHECK (status IN ('claimed','sent','failed','skipped')),
  settled_at timestamptz
);
ALTER TABLE public.store_payment_reminders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_payment_reminders FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.store_payment_reminders TO service_role;

-- Due = LIVE order still pending, reservation not released, a HitPay page exists
-- (attempt ready) and its payment is still pending, and 2-5 minutes of the
-- reservation remain (i.e. 25-28 minutes after it started). Never mailed before.
CREATE OR REPLACE FUNCTION public.store_payment_reminder_due_v1(p_limit integer DEFAULT 50)
RETURNS TABLE(order_id uuid, user_id uuid, guest_email text, shipping_name text, pay_url text,
              total_cents integer, currency text, reservation_expires_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT o.id, o.user_id, o.guest_email, o.shipping_name, a.url,
         o.total_cents, o.currency, o.reservation_expires_at
  FROM public.orders o
  JOIN public.store_payment_attempts a ON a.order_id = o.id AND a.mode = o.payment_mode
  JOIN public.payments p ON p.id = a.payment_id
  WHERE o.status::text = 'pending'
    AND o.payment_mode = 'live'
    AND o.reservation_released IS DISTINCT FROM true
    AND o.reservation_expires_at >  pg_catalog.now() + interval '2 minutes'
    AND o.reservation_expires_at <= pg_catalog.now() + interval '5 minutes'
    AND a.state = 'ready' AND a.url ~ '^https://'
    AND p.status::text = 'pending'
    AND NOT EXISTS (SELECT 1 FROM public.payments q WHERE q.order_id = o.id
                    AND q.status::text IN ('succeeded','refunded'))
    AND NOT EXISTS (SELECT 1 FROM public.store_payment_reminders r WHERE r.order_id = o.id)
  ORDER BY o.reservation_expires_at
  LIMIT greatest(1, least(coalesce(p_limit, 50), 200));
$$;

-- Claim BEFORE sending: the primary key makes a second claim a no-op (at most once).
CREATE OR REPLACE FUNCTION public.store_payment_reminder_claim_v1(p_order uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  WITH c AS (
    INSERT INTO public.store_payment_reminders(order_id) VALUES (p_order)
    ON CONFLICT (order_id) DO NOTHING RETURNING 1)
  SELECT EXISTS (SELECT 1 FROM c);
$$;

CREATE OR REPLACE FUNCTION public.store_payment_reminder_settle_v1(p_order uuid, p_status text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  UPDATE public.store_payment_reminders SET status = p_status, settled_at = pg_catalog.now()
   WHERE order_id = p_order AND p_status IN ('sent','failed','skipped');
$$;

REVOKE ALL ON FUNCTION public.store_payment_reminder_due_v1(integer),
  public.store_payment_reminder_claim_v1(uuid),
  public.store_payment_reminder_settle_v1(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.store_payment_reminder_due_v1(integer),
  public.store_payment_reminder_claim_v1(uuid),
  public.store_payment_reminder_settle_v1(uuid, text) TO service_role;

-- Every 2 minutes; the 3-minute due window means each order is seen at least once.
DO $$
DECLARE j record;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    FOR j IN SELECT jobid FROM cron.job WHERE jobname = 'abandoned-payment-reminder' LOOP
      PERFORM cron.unschedule(j.jobid);
    END LOOP;
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net')
       AND EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'cron_secret') THEN
      PERFORM cron.schedule('abandoned-payment-reminder', '*/2 * * * *', $cmd$
        select net.http_post(
          url := 'https://ilwirsports.app/api/public/hooks/abandoned-payment-reminders',
          headers := jsonb_build_object('Content-Type','application/json',
            'Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='cron_secret')),
          body := '{}'::jsonb) as request_id;
      $cmd$);
    ELSE
      RAISE WARNING 'pg_net or vault cron_secret missing: abandoned-payment-reminder NOT scheduled';
    END IF;
  END IF;
END $$;
NOTIFY pgrst, 'reload schema';

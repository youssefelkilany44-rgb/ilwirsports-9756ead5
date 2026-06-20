-- Part A: webhook idempotency table
CREATE TABLE IF NOT EXISTS public.hitpay_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_request_id text NOT NULL,
  event_type text NOT NULL,
  raw_payload jsonb,
  received_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT hitpay_webhook_events_uniq UNIQUE (payment_request_id, event_type)
);

GRANT ALL ON public.hitpay_webhook_events TO service_role;

ALTER TABLE public.hitpay_webhook_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "hitpay_webhook_events admin read"
  ON public.hitpay_webhook_events
  FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- Part B: extend order_status enum with 'failed' and 'abandoned'
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumtypid = 'public.order_status'::regtype AND enumlabel = 'failed') THEN
    ALTER TYPE public.order_status ADD VALUE 'failed';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumtypid = 'public.order_status'::regtype AND enumlabel = 'abandoned') THEN
    ALTER TYPE public.order_status ADD VALUE 'abandoned';
  END IF;
END$$;
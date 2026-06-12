CREATE TABLE IF NOT EXISTS public.webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  event_type text,
  order_id uuid,
  payment_id uuid,
  signature_valid boolean,
  http_status integer,
  payload jsonb,
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS webhook_events_order_idx ON public.webhook_events (order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS webhook_events_provider_idx ON public.webhook_events (provider, created_at DESC);

GRANT SELECT ON public.webhook_events TO authenticated;
GRANT ALL ON public.webhook_events TO service_role;

ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "webhook_events admin read" ON public.webhook_events;
CREATE POLICY "webhook_events admin read"
  ON public.webhook_events
  FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
CREATE TABLE IF NOT EXISTS public.refund_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
    idempotency_key text NOT NULL,
    rail_id text NOT NULL,
    amount_cents integer NOT NULL,
    reason text,
    status text NOT NULL DEFAULT 'processing',
    provider_ref text,
    response_payload jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT refund_requests_idempotency_key_uniq UNIQUE (idempotency_key)
);

GRANT SELECT, INSERT, UPDATE ON public.refund_requests TO authenticated;
GRANT ALL ON public.refund_requests TO service_role;

CREATE INDEX IF NOT EXISTS idx_refund_requests_order_id ON public.refund_requests(order_id);

ALTER TABLE public.refund_requests ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'refund_requests' AND policyname = 'refund_requests_admin_all'
    ) THEN
        CREATE POLICY refund_requests_admin_all ON public.refund_requests
            FOR ALL
            TO authenticated
            USING (public.has_role(auth.uid(), 'admin'))
            WITH CHECK (public.has_role(auth.uid(), 'admin'));
    END IF;
END $$;

CREATE OR REPLACE FUNCTION public.refund_requests_touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_refund_requests_updated_at ON public.refund_requests;
CREATE TRIGGER trg_refund_requests_updated_at
BEFORE UPDATE ON public.refund_requests
FOR EACH ROW EXECUTE FUNCTION public.refund_requests_touch_updated_at();
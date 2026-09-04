-- Migration: 20260904050000_refund_idempotency_ledger.sql
-- Description: Idempotency ledger for refund requests (FR-046, SC-014)
-- Unique constraint on idempotency_key guarantees exactly-once refund execution.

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

-- Index on order_id for fast reconciliation and status checks
CREATE INDEX IF NOT EXISTS idx_refund_requests_order_id ON public.refund_requests(order_id);

-- RLS: Admins and service role only (FR-044)
ALTER TABLE public.refund_requests ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies 
        WHERE tablename = 'refund_requests' AND policyname = 'refund_requests_admin_all'
    ) THEN
        CREATE POLICY refund_requests_admin_all ON public.refund_requests
            FOR ALL
            TO authenticated
            USING (
                EXISTS (
                    SELECT 1 FROM public.user_roles
                    WHERE user_roles.user_id = auth.uid()
                      AND user_roles.role = 'admin'
                )
            )
            WITH CHECK (
                EXISTS (
                    SELECT 1 FROM public.user_roles
                    WHERE user_roles.user_id = auth.uid()
                      AND user_roles.role = 'admin'
                )
            );
    END IF;
END $$;

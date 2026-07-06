
-- STORE PASS H hardening: lock down audit reads, force RLS, and add
-- idempotency guarantees for checkout replays.

-- 1) Force RLS + revoke any Data-API SELECT from anon on the audit tables.
ALTER TABLE public.store_offer_evaluations FORCE ROW LEVEL SECURITY;
ALTER TABLE public.store_banner_events FORCE ROW LEVEL SECURITY;

REVOKE SELECT ON public.store_offer_evaluations FROM anon;
REVOKE SELECT ON public.store_banner_events FROM anon;

-- Restrictive belt-and-braces: even if a future permissive policy is added,
-- non-admins can never read these audit rows.
DROP POLICY IF EXISTS offer_evals_admin_only_restrictive ON public.store_offer_evaluations;
CREATE POLICY offer_evals_admin_only_restrictive
  ON public.store_offer_evaluations
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS banner_events_admin_only_restrictive ON public.store_banner_events;
CREATE POLICY banner_events_admin_only_restrictive
  ON public.store_banner_events
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role));

-- 2) Idempotency for audit rows written during checkout replays.
ALTER TABLE public.store_offer_evaluations
  ADD COLUMN IF NOT EXISTS idempotency_key text;

CREATE UNIQUE INDEX IF NOT EXISTS store_offer_evaluations_idem_uidx
  ON public.store_offer_evaluations (order_id, idempotency_key)
  WHERE order_id IS NOT NULL AND idempotency_key IS NOT NULL;

-- 3) Idempotency for free-gift order items. A free-gift row is marked by
--    unit_price_cents = 0 AND product_title LIKE '🎁 Free gift:%'. Prevent
--    duplicate free gifts for the same (order, variant) if checkout is retried.
CREATE UNIQUE INDEX IF NOT EXISTS order_items_free_gift_uidx
  ON public.order_items (order_id, variant_id)
  WHERE unit_price_cents = 0 AND product_title LIKE '🎁 Free gift:%';

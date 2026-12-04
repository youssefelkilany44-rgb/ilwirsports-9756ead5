-- R172: Harden release_expired_reservations() against abandoning orders that have
-- succeeded/pending_review payments, valid webhook_events, or active store_payment_attempts,
-- and broaden staff SELECT/Realtime RLS on public.orders to include super_admin & store_manager.
SET lock_timeout = '8s';

CREATE OR REPLACE FUNCTION public.release_expired_reservations()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  _caller_role text := COALESCE(current_setting('request.jwt.claim.role', true), '');
BEGIN
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);

  UPDATE public.orders o
     SET status = 'abandoned'
   WHERE o.status = 'pending'
     AND o.reservation_expires_at IS NOT NULL
     AND o.reservation_expires_at < now()
     AND NOT EXISTS (
       SELECT 1
         FROM public.payments p
        WHERE p.order_id = o.id
          AND p.status IN ('succeeded', 'pending_review')
     )
     AND NOT EXISTS (
       SELECT 1
         FROM public.webhook_events w
        WHERE w.order_id = o.id
          AND w.signature_valid IS TRUE
     )
     AND NOT EXISTS (
       SELECT 1
         FROM public.store_payment_attempts a
        WHERE a.order_id = o.id
          AND a.state = 'ready'
          AND a.updated_at > now() - interval '60 minutes'
     );

  PERFORM set_config('request.jwt.claim.role', _caller_role, true);
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('request.jwt.claim.role', _caller_role, true);
  RAISE;
END $$;

REVOKE ALL ON FUNCTION public.release_expired_reservations() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_expired_reservations() TO service_role;

DROP POLICY IF EXISTS "orders_staff_realtime_select_v1" ON public.orders;
CREATE POLICY "orders_staff_realtime_select_v1"
  ON public.orders
  FOR SELECT
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR public.has_role(auth.uid(), 'store_manager'::public.app_role)
  );

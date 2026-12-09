-- LES payment attempts: service-role grants.
-- The table shipped with RLS enabled and no policies (correct: only server
-- functions touch it), but zero table grants too, so the server-side insert of
-- a payment attempt failed and checkout surfaced "Payment could not be
-- prepared". Applied by hand on 2026-12-09 after Yusuf's go-ahead; recorded
-- here so a rebuilt environment matches. Additive only: no revokes, RLS and
-- the absence of policies are what keep anon/auth out.
GRANT SELECT, INSERT, UPDATE ON public.les_payment_attempts TO service_role;

-- Verified present on the same pass (no change needed):
--   public.les_shipping_rates   service_role SELECT, INSERT
--   public.les_store_settings   service_role SELECT, INSERT

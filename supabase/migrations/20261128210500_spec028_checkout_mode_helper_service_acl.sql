-- R120: quote guard is SECURITY INVOKER and runs on service-role order updates.
-- Preserve the R112 checkout-mode continuity rules and private rebinding data.
-- Only the trusted backend may execute this boolean helper.
GRANT EXECUTE ON FUNCTION public.store_checkout_mode_matches_v1(uuid,text,text) TO service_role;
REVOKE EXECUTE ON FUNCTION public.store_checkout_mode_matches_v1(uuid,text,text) FROM PUBLIC, anon, authenticated;

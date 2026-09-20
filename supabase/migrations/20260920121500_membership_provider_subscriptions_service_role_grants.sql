-- Service-role access for the Issue #5 provider-subscription ledger.
-- The ledger is intentionally denied to anon/authenticated under RLS, but
-- server-side membership switching uses supabaseAdmin directly and therefore
-- requires explicit table privileges in addition to service_role BYPASSRLS.
GRANT SELECT, INSERT, UPDATE, DELETE
ON TABLE public.membership_provider_subscriptions
TO service_role;

NOTIFY pgrst, 'reload schema';

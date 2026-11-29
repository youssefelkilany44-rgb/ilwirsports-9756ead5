-- Spec 038 R143: SECURITY DEFINER read helper for ready() in startMembershipCheckout.
-- Preserves zero direct table grants on public.membership_provider_subscriptions and
-- public.membership_cancel_operations_v2 while allowing service_role checkout verification.

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

CREATE OR REPLACE FUNCTION public.verify_membership_checkout_ready_v2(
  p_user_id uuid,
  p_intent_id uuid,
  p_tier public.membership_tier,
  p_recurring_billing_id text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $fn$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_user_id IS NULL OR p_intent_id IS NULL OR p_tier IS NULL OR nullif(p_recurring_billing_id, '') IS NULL THEN
    RETURN false;
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.membership_cancel_operations_v2 c
    WHERE c.user_id = p_user_id
      AND c.state = 'pending'
  ) THEN
    RETURN false;
  END IF;
  RETURN EXISTS (
    SELECT 1
    FROM public.membership_provider_subscriptions s
    WHERE s.recurring_billing_id = p_recurring_billing_id
      AND s.intent_id = p_intent_id
      AND s.user_id = p_user_id
      AND s.tier = p_tier
      AND s.status = 'active'
  );
END
$fn$;

REVOKE ALL ON FUNCTION public.verify_membership_checkout_ready_v2(uuid, uuid, public.membership_tier, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_membership_checkout_ready_v2(uuid, uuid, public.membership_tier, text) TO service_role;

COMMIT;

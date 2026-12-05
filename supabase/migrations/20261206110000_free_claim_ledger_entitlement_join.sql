-- Forward-only fix. The ledger joined entitlements on free_claim_id, but the
-- live free-claim orders carry their entitlement on the order line, so the
-- ledger read "Active entitlements 0 / Allowed downloads 0" while every order
-- page showed an active entitlement and real download counts. Join on order_id.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
CREATE OR REPLACE FUNCTION public.admin_free_claim_summary_v1(p_actor uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 IF p_actor IS NULL OR NOT coalesce(public.has_role(p_actor,'admin'::public.app_role) OR public.has_role(p_actor,'super_admin'::public.app_role) OR public.has_role(p_actor,'store_manager'::public.app_role),false) THEN RAISE EXCEPTION 'PRODUCT_STAFF_REQUIRED' USING ERRCODE='42501'; END IF;
 WITH claims AS (
  SELECT c.id,c.user_id,c.email_hash,c.order_id,o.status::text AS status,
  o.payment_mode='free' AND o.total_cents=0 AND EXISTS(SELECT 1 FROM public.order_items i WHERE i.order_id=o.id) AND NOT EXISTS(SELECT 1 FROM public.order_entitlements e WHERE e.order_id=o.id) AS verified
  FROM public.free_claims c JOIN public.orders o ON o.id=c.order_id
 ), grants AS (
  SELECT e.id,e.status FROM public.product_entitlements e JOIN claims c ON c.order_id=e.order_id WHERE c.verified
 ), attempts AS (
  SELECT d.allowed FROM public.product_download_events d JOIN grants g ON g.id=d.entitlement_id
 )
 SELECT jsonb_build_object(
 'committed_claim_records',(SELECT count(*) FROM claims),
 'verified_free_claims',(SELECT count(*) FROM claims WHERE verified),
 'verified_free_orders',(SELECT count(DISTINCT order_id) FROM claims WHERE verified),
 'review_claim_records',(SELECT count(*) FROM claims WHERE verified IS DISTINCT FROM true),
 'distinct_account_holders',(SELECT count(DISTINCT user_id) FROM claims WHERE verified),
 'distinct_guest_hashes',(SELECT count(DISTINCT email_hash) FROM claims WHERE verified AND user_id IS NULL),
 'accepted_claim_orders',(SELECT count(DISTINCT order_id) FROM claims WHERE verified AND status IN ('paid','packed','shipped','delivered')),
 'delivered_order_records',(SELECT count(DISTINCT order_id) FROM claims WHERE verified AND status='delivered'),
 'active_entitlements',(SELECT count(*) FROM grants WHERE status='active'),
 'revoked_entitlements',(SELECT count(*) FROM grants WHERE status='revoked'),
 'allowed_download_attempts',(SELECT count(*) FROM attempts WHERE allowed),
 'denied_download_attempts',(SELECT count(*) FROM attempts WHERE NOT allowed)
 ) INTO result;
 RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_free_claim_summary_v1(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admin_free_claim_summary_v1(uuid) TO service_role;
COMMIT;

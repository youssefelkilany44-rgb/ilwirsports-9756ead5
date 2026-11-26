-- Forward review proposal. Requires the existing core, immutable-issued-terms
-- and scope authority. No replacement of the checkout quote RPC or its parser.
-- The authenticated JWT is the sole account identity; there is no p_user input.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
DO $$
BEGIN
  IF pg_catalog.to_regclass('public.commerce_free_reward_grants') IS NULL
    OR pg_catalog.to_regclass('public.commerce_welcome_blocking_orders_v1') IS NULL
    OR pg_catalog.to_regprocedure('public.commerce_free_reward_scope_shape_v1(jsonb,jsonb)') IS NULL
    OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_trigger
      WHERE tgrelid = 'public.commerce_free_reward_grants'::regclass
        AND tgname = 'guard_commerce_free_reward_grant_terms_v1'
        AND NOT tgisinternal AND tgenabled IN ('O','A')) THEN
    RAISE EXCEPTION 'FREE_REWARD_RECEIPT_DEPENDENCY_MISSING';
  END IF;
END $$;

CREATE FUNCTION public.commerce_my_free_reward_receipt_v1(p_claim_order_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  g public.commerce_free_reward_grants%ROWTYPE;
  requested_claim uuid;
  source_order uuid;
  source_status text;
  source_mode text;
  source_total integer;
  ledger_status text;
  reward_status text;
  as_of timestamptz := pg_catalog.statement_timestamp();
  unavailable jsonb := '{"state":"unavailable","cart_eligibility":"not_evaluated"}'::jsonb;
BEGIN
  IF auth.role() IS DISTINCT FROM 'authenticated' OR actor IS NULL THEN
    RAISE EXCEPTION 'FREE_REWARD_RECEIPT_FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  -- The optional order is context, never identity/authorization. Unknown,
  -- foreign, guest, non-claim or ambiguous orders all have the same outcome.
  IF p_claim_order_id IS NOT NULL THEN
    SELECT f.id INTO requested_claim
    FROM public.free_claims f JOIN public.orders o ON o.id = f.order_id
    WHERE f.order_id = p_claim_order_id AND f.user_id = actor
      AND f.email_hash IS NULL AND o.user_id = actor
      AND (SELECT count(*) FROM public.free_claims x WHERE x.order_id = f.order_id) = 1;
    IF NOT FOUND THEN RETURN unavailable; END IF;
  END IF;

  SELECT * INTO g FROM public.commerce_free_reward_grants WHERE user_id = actor;
  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('state','none','claim_order_id',p_claim_order_id,
      'cart_eligibility','not_evaluated');
  END IF;

  -- Verify the original grant's source relation before exposing its order ID.
  -- The STABLE function uses one statement snapshot for every ownership/state
  -- read. No row locks, current-policy read, event append or mutation is needed.
  SELECT f.order_id, o.status::text, o.payment_mode, o.total_cents
    INTO source_order, source_status, source_mode, source_total
  FROM public.free_claims f JOIN public.orders o ON o.id = f.order_id
  WHERE f.id = g.source_claim_id AND f.user_id = actor AND f.email_hash IS NULL
    AND f.product_id = g.source_product_id AND o.user_id = actor
    AND (SELECT count(*) FROM public.free_claims x WHERE x.order_id = f.order_id) = 1;
  IF NOT FOUND THEN RETURN unavailable; END IF;

  -- Same non-cart state precedence as the current issued-terms quote authority.
  -- This projection never claims cart eligibility or returns discount cents.
  SELECT o.status::text INTO ledger_status
  FROM public.commerce_welcome_claims c JOIN public.orders o ON o.id = c.order_id
  WHERE c.user_id = actor;
  IF FOUND THEN
    reward_status := CASE
      WHEN ledger_status IN ('paid','packed','shipped','delivered','refund_requested','refunded') THEN 'redeemed'
      WHEN ledger_status IN ('pending','pending_review') THEN 'reserved'
      ELSE 'reservation_review' END;
  ELSIF g.expires_at <= as_of THEN
    reward_status := 'expired';
  ELSIF EXISTS (SELECT 1 FROM public.commerce_welcome_blocking_orders_v1 WHERE user_id = actor) THEN
    reward_status := 'not_first_purchase';
  ELSIF source_status IS NULL OR source_status NOT IN ('paid','packed','shipped','delivered')
    OR source_mode IS DISTINCT FROM 'free' OR source_total IS DISTINCT FROM 0
    OR (g.issued_scope IS NOT NULL AND
      public.commerce_free_reward_scope_shape_v1(g.issued_scope,g.issued_targets) IS NOT TRUE) THEN
    reward_status := 'source_unavailable';
  ELSE
    reward_status := 'available';
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'state','grant','status',reward_status,
    'grant_id',g.id,'source_claim_id',g.source_claim_id,'source_order_id',source_order,
    'source_product_id',g.source_product_id,'issued_at',g.issued_at,'expires_at',g.expires_at,
    'percent',g.percent,'code','IFR-' || upper(replace(g.id::text,'-','')),
    'currency',g.currency,'policy_revision',g.policy_revision,
    'claim_order_id',p_claim_order_id,
    'claim_relation',CASE WHEN p_claim_order_id IS NULL THEN 'not_requested'
      WHEN requested_claim = g.source_claim_id THEN 'source_claim' ELSE 'other_claim' END,
    'cart_eligibility','not_evaluated');
END $$;
-- Grant only this read projection. Do not grant private-table access, expose a
-- service actor parameter, change existing ACLs, or grant issuance capability.
REVOKE ALL ON FUNCTION public.commerce_my_free_reward_receipt_v1(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.commerce_my_free_reward_receipt_v1(uuid) TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;

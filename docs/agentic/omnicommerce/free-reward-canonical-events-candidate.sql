-- Forward review proposal. Agent05 allocates a migration after Agent04 agrees
-- the exact event contract and unsupported-event/reconciliation deployment gate.
-- Requires the existing free-reward core, immutable-issued-terms follow-up and
-- 20261124223200 canonical producer. No historical event synthesis or new queue.
--
-- These are business-row creation facts, not successful RPC invocations, reward
-- redemption eligibility, customer receipts, consent or provider delivery.
-- An AFTER INSERT ROW trigger does not fire for ON CONFLICT DO NOTHING.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- Match the business write order before changing the audit CHECK. Taking the
-- audit lock first could deadlock a claim that already holds its source locks.
LOCK TABLE public.free_claims IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE public.commerce_free_reward_grants IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE public.store_audit_log IN ACCESS EXCLUSIVE MODE;

DO $migration$
DECLARE previous_shape text;
BEGIN
  IF pg_catalog.to_regprocedure('public.omni_append_event_v1(text,uuid,text,jsonb)') IS NULL
    OR pg_catalog.to_regclass('public.store_omni_events_v1') IS NULL
    OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_trigger
      WHERE tgrelid = 'public.store_audit_log'::regclass
        AND tgname = 'omni_event_immutable_v1' AND NOT tgisinternal AND tgenabled IN ('O','A'))
    OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_trigger
      WHERE tgrelid = 'public.commerce_free_reward_grants'::regclass
        AND tgname = 'guard_commerce_free_reward_grant_terms_v1'
        AND NOT tgisinternal AND tgenabled IN ('O','A')) THEN
    RAISE EXCEPTION 'OMNI_REWARD_EVENTS_DEPENDENCY_MISSING';
  END IF;
  SELECT pg_catalog.pg_get_expr(conbin, conrelid) INTO previous_shape
  FROM pg_catalog.pg_constraint
  WHERE conrelid = 'public.store_audit_log'::regclass
    AND conname = 'store_audit_omni_v1_shape' AND contype = 'c' AND convalidated;
  IF previous_shape IS NULL THEN
    RAISE EXCEPTION 'OMNI_REWARD_EVENTS_DEPENDENCY_MISSING';
  END IF;

  -- Preserve the entire installed CHECK expression mechanically. Re-listing the
  -- old categories here could accidentally remove another approved producer.
  -- previous_shape is PostgreSQL's deparsed catalog expression, not caller input.
  ALTER TABLE public.store_audit_log DROP CONSTRAINT store_audit_omni_v1_shape;
  EXECUTE pg_catalog.format($ddl$
    ALTER TABLE public.store_audit_log ADD CONSTRAINT store_audit_omni_v1_shape CHECK (
      (%s) OR (
        event_type IS NOT NULL AND schema_version IS NOT DISTINCT FROM 1
        AND aggregate_kind IS NOT NULL AND aggregate_id IS NOT NULL
        AND aggregate_revision IS NOT NULL AND aggregate_revision > 0
        AND transaction_identity IS NOT NULL AND occurred_at IS NOT NULL
        AND event_payload IS NOT NULL AND jsonb_typeof(event_payload) = 'object'
        AND idempotency_key IS NOT NULL AND action IS NOT DISTINCT FROM 'omni.event.v1'
        AND entity_id IS NOT DISTINCT FROM aggregate_id
        AND entity IS NOT DISTINCT FROM aggregate_kind
        AND idempotency_key = ('omni:v1:' || aggregate_kind || ':' || aggregate_id::text || ':' || aggregate_revision::text)
        AND ((aggregate_kind = 'free_claim' AND event_type = 'free_claim.created')
          OR (aggregate_kind = 'reward_grant' AND event_type = 'reward.issued'))
      )
    ) NOT VALID
  $ddl$, previous_shape);
END $migration$;
ALTER TABLE public.store_audit_log VALIDATE CONSTRAINT store_audit_omni_v1_shape;

CREATE FUNCTION public.omni_free_claim_created_event_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public.omni_append_event_v1('free_claim', NEW.id, 'free_claim.created',
    pg_catalog.jsonb_build_object(
      'claim_id', NEW.id,
      'order_id', NEW.order_id,
      'product_id', NEW.product_id,
      'variant_id', NEW.variant_id,
      'claimed_at', NEW.created_at));
  RETURN NEW;
END $$;
CREATE TRIGGER omni_free_claim_created_event_v1
AFTER INSERT ON public.free_claims
FOR EACH ROW EXECUTE FUNCTION public.omni_free_claim_created_event_v1();

CREATE FUNCTION public.omni_reward_issued_event_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE source_order uuid;
BEGIN
  -- A grant's existing FK supplies the claim identity. Lock the source row while
  -- copying its order binding; a contradictory account/product binding cannot
  -- be advertised as a reward receipt source. The existing issuer already
  -- creates exactly this account-bound relation in the same transaction.
  SELECT f.order_id INTO source_order FROM public.free_claims f
  WHERE f.id = NEW.source_claim_id AND f.user_id = NEW.user_id
    AND f.product_id = NEW.source_product_id AND f.email_hash IS NULL
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'OMNI_REWARD_EVENT_SOURCE_INVALID' USING ERRCODE = '23514';
  END IF;
  PERFORM public.omni_append_event_v1('reward_grant', NEW.id, 'reward.issued',
    pg_catalog.jsonb_build_object(
      'grant_id', NEW.id,
      'source_claim_id', NEW.source_claim_id,
      'source_order_id', source_order,
      'source_product_id', NEW.source_product_id,
      'policy_revision', NEW.policy_revision,
      'issued_at', NEW.issued_at,
      'expires_at', NEW.expires_at));
  RETURN NEW;
END $$;
CREATE TRIGGER omni_reward_issued_event_v1
AFTER INSERT ON public.commerce_free_reward_grants
FOR EACH ROW EXECUTE FUNCTION public.omni_reward_issued_event_v1();

REVOKE ALL ON FUNCTION public.omni_free_claim_created_event_v1(),
  public.omni_reward_issued_event_v1() FROM PUBLIC, anon, authenticated, service_role;
-- Existing append/view ACLs, producer functions, claim/issuance helpers, grant
-- immutability, welcome reservation/consumption/refund and workers are unchanged.
COMMIT;

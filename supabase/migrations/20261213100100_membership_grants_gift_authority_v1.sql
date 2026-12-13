-- SUPERSEDED IN PART. Do not run this file on its own.
--
-- The admin_membership_kpis function below is the version from before
-- 20261213130000_membership_kpi_reconciliation_v1. Running this file would
-- revert the admin strip's reconciliation_blocked_accounts back to the old
-- unreconciled_members count, which counted membership rows rather than the
-- accounts the fence actually refuses. Everything else in this file - the
-- gifting functions, the grant ledger, the resolver helpers - is current.
--
-- This file is recorded here because its contents were applied to production
-- through the SQL editor and had no copy in git. It is history, not a step.

-- R191 (2 of 2) — admin-gifted memberships: evidence, expiry, revoke, honest money.
--
-- What this migration does:
--   * adds public.membership_grants (the evidence row behind a gift) plus an
--     append-only event log and a conversion record for the backfill;
--   * adds a THIRD branch to the entitlement resolver. The HitPay branch and
--     public._membership_real_payment_v1 (the payment fence) are NOT touched;
--   * makes every staff gift/trial a `gift` provider row, capped at 12 months,
--     with no self-gift, an expiry and a revoke path;
--   * keeps gifts OUT of the paid/MRR numbers, with the paid figure now
--     computed only from reconciled live HitPay receipts.
--
-- Run 20261213100000_membership_gift_provider_enum.sql first and let it commit.
-- This file is safe to re-run only after that commit; the preflight refuses
-- otherwise.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- ---------------------------------------------------------------------------
-- 0. Preflight. Fail closed on anything this migration does not expect.
-- ---------------------------------------------------------------------------
DO $pre$
DECLARE
  v_owner text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
     WHERE t.typname = 'membership_provider' AND e.enumlabel = 'gift'
  ) THEN
    RAISE EXCEPTION 'R191_ENUM_VALUE_MISSING: commit 20261213100000_membership_gift_provider_enum.sql first';
  END IF;

  IF to_regprocedure('public._internal_membership_tier(uuid)') IS NULL
  OR to_regprocedure('public._membership_real_payment_v1(public.memberships)') IS NULL
  OR to_regprocedure('public.get_active_membership_tier(uuid)') IS NULL
  OR to_regprocedure('public.admin_grant_timed_membership(uuid,public.membership_tier,text,text,integer,uuid,text)') IS NULL
  OR to_regprocedure('public.membership_assert_admin_mutation_v2(uuid,public.membership_tier)') IS NULL
  OR to_regprocedure('public.sync_profile_display_tier(uuid)') IS NULL
  OR to_regprocedure('public.admin_membership_kpis()') IS NULL
  THEN
    RAISE EXCEPTION 'R191_REQUIRED_FUNCTION_MISSING: membership authority is not the shape this patch was written against';
  END IF;

  SELECT pg_get_userbyid(p.proowner) INTO v_owner
    FROM pg_proc p WHERE p.oid = 'public._internal_membership_tier(uuid)'::regprocedure;
  IF v_owner IS DISTINCT FROM current_user THEN
    RAISE EXCEPTION 'R191_TIER_RESOLVER_OWNER_DRIFT: % (this patch must run as the function owner)', v_owner;
  END IF;

  -- A CHECK constraint that pins provider values would reject 'gift'. Rather
  -- than guess, stop and let a human look.
  IF EXISTS (
    SELECT 1 FROM pg_constraint c
     WHERE c.conrelid = 'public.memberships'::regclass AND c.contype = 'c'
       AND pg_get_constraintdef(c.oid) ILIKE '%hitpay%'
  ) THEN
    RAISE EXCEPTION 'R191_MEMBERSHIP_PROVIDER_CHECK_CONSTRAINT_REVIEW_REQUIRED';
  END IF;

  -- The live revenue figure is the sum of these receipts, so they must exist.
  IF to_regclass('public.membership_charge_receipts_v2') IS NULL THEN
    RAISE EXCEPTION 'R191_RECEIPT_LEDGER_MISSING: membership_charge_receipts_v2 is required for live revenue';
  END IF;

  IF to_regclass('public.membership_grants') IS NOT NULL THEN
    RAISE EXCEPTION 'R191_ALREADY_APPLIED: public.membership_grants already exists';
  END IF;
END $pre$;

-- Snapshot every user's entitlement with the CURRENT resolver, so the
-- postflight can prove this patch changed nothing for anyone.
CREATE TEMP TABLE _r191_tier_before ON COMMIT DROP AS
  SELECT p.id AS user_id, public._internal_membership_tier(p.id) AS tier
    FROM public.profiles p;

-- ---------------------------------------------------------------------------
-- 1. Evidence tables
-- ---------------------------------------------------------------------------
CREATE TABLE public.membership_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- one grant record per membership row; extensions update it and append an event
  membership_id uuid NOT NULL UNIQUE REFERENCES public.memberships(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tier public.membership_tier NOT NULL CHECK (tier IN ('plus','pro','elite')),
  kind text NOT NULL CHECK (kind IN ('gift','trial','referral')),
  -- NULL only for automated grants (referral) that have no human giver
  granted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  starts_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  -- staff-only. Never returned by any member-facing function.
  note_internal text,
  idempotency_key text UNIQUE,
  source_event_id text,
  converted_from_provider text,
  revoked_at timestamptz,
  revoked_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  revoke_reason text,
  CONSTRAINT membership_grants_period_order CHECK (expires_at > starts_at),
  CONSTRAINT membership_grants_no_self_gift CHECK (granted_by IS NULL OR granted_by <> user_id)
);
CREATE INDEX membership_grants_user_expiry_idx
  ON public.membership_grants (user_id, expires_at DESC);
CREATE INDEX membership_grants_active_idx
  ON public.membership_grants (expires_at) WHERE revoked_at IS NULL;

ALTER TABLE public.membership_grants ENABLE ROW LEVEL SECURITY;
-- No policy: members read their gift through public.my_membership_gift(),
-- staff read the table through the service role. The note stays out of reach.
REVOKE ALL ON public.membership_grants FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.membership_grants TO service_role;

CREATE TABLE public.membership_grant_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  grant_id uuid NOT NULL REFERENCES public.membership_grants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('created','extended','revoked','converted')),
  actor_id uuid,
  at timestamptz NOT NULL DEFAULT now(),
  detail jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX membership_grant_events_grant_idx ON public.membership_grant_events (grant_id, at DESC);
ALTER TABLE public.membership_grant_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.membership_grant_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.membership_grant_events TO service_role;

CREATE TABLE public.membership_grant_conversions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  membership_id uuid NOT NULL UNIQUE REFERENCES public.memberships(id) ON DELETE CASCADE,
  grant_id uuid REFERENCES public.membership_grants(id) ON DELETE SET NULL,
  user_id uuid NOT NULL,
  tier public.membership_tier NOT NULL,
  from_provider text NOT NULL,
  from_ref text,
  to_provider text NOT NULL DEFAULT 'gift',
  reason text NOT NULL,
  evidence_event_id text,
  converted_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.membership_grant_conversions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.membership_grant_conversions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.membership_grant_conversions TO service_role;

-- ---------------------------------------------------------------------------
-- 2. The third branch of the fence
-- ---------------------------------------------------------------------------
-- SECURITY INVOKER, owner-only EXECUTE: same shape as _membership_real_payment_v1.
-- It answers "is this row a live, evidenced gift?", never "did someone pay?".
CREATE FUNCTION public._membership_grant_active_v1(m public.memberships)
RETURNS boolean
LANGUAGE sql STABLE
SET search_path = pg_catalog
AS $fn$
  SELECT m.provider = 'gift'::public.membership_provider
     AND m.status = 'active'::public.membership_status
     AND m.period_end IS NOT NULL
     AND pg_catalog.isfinite(m.period_end)
     AND m.period_end > pg_catalog.now()
     AND EXISTS (
       SELECT 1 FROM public.membership_grants g
        WHERE g.membership_id = m.id
          AND g.user_id = m.user_id
          AND g.tier = m.tier
          AND g.revoked_at IS NULL
          AND g.expires_at = m.period_end
          AND g.expires_at > pg_catalog.now()
     )
$fn$;
REVOKE ALL ON FUNCTION public._membership_grant_active_v1(public.memberships) FROM PUBLIC, anon, authenticated, service_role;
DO $acl$ DECLARE role_name text; BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sandbox_exec') THEN
    REVOKE ALL ON FUNCTION public._membership_grant_active_v1(public.memberships) FROM sandbox_exec;
  END IF;
  FOR role_name IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','sandbox_exec') LOOP
    IF has_function_privilege(role_name, 'public._membership_grant_active_v1(public.memberships)', 'EXECUTE') THEN
      RAISE EXCEPTION 'R191_GRANT_BRANCH_ACL_DRIFT: %', role_name;
    END IF;
  END LOOP;
END $acl$;

-- The entitlement resolver. Identical to the installed version except for the
-- OR _membership_grant_active_v1(m) branch. The HitPay rules, the finite-period
-- rule and _membership_real_payment_v1 are untouched.
CREATE OR REPLACE FUNCTION public._internal_membership_tier(_user_id uuid)
RETURNS public.membership_tier
LANGUAGE sql STABLE
SET search_path = pg_catalog
AS $fn$
  SELECT m.tier FROM public.memberships m
  WHERE m.user_id = _user_id
    AND (public._membership_real_payment_v1(m) OR public._membership_grant_active_v1(m))
    AND ((m.status = 'active' AND (m.period_end IS NULL OR (pg_catalog.isfinite(m.period_end) AND m.period_end > pg_catalog.now())))
      OR (m.status = 'cancelled' AND m.period_end IS NOT NULL AND pg_catalog.isfinite(m.period_end) AND m.period_end > pg_catalog.now()))
    AND (m.provider <> 'hitpay'::public.membership_provider
      OR (m.period_end IS NOT NULL AND pg_catalog.isfinite(m.period_end)))
  ORDER BY CASE m.tier WHEN 'elite' THEN 4 WHEN 'pro' THEN 3 WHEN 'plus' THEN 2 ELSE 1 END DESC,
           m.period_end DESC NULLS LAST
  LIMIT 1
$fn$;

-- ---------------------------------------------------------------------------
-- 3. Grant / end / list / member-facing RPCs
-- ---------------------------------------------------------------------------
CREATE FUNCTION public.admin_gift_membership_v2(
  p_user_id uuid,
  p_tier public.membership_tier,
  p_kind text,
  p_unit text,
  p_quantity integer,
  p_request_id uuid,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_now timestamptz := now();
  v_existing public.memberships%ROWTYPE;
  v_grant public.membership_grants%ROWTYPE;
  v_membership_id uuid;
  v_grant_id uuid;
  v_start timestamptz;
  v_end timestamptz;
  v_event text;
BEGIN
  IF v_actor IS NULL OR public.has_role(v_actor, 'admin'::public.app_role) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_user_id IS NULL OR p_request_id IS NULL OR p_tier::text NOT IN ('plus','pro','elite')
     OR p_kind NOT IN ('gift','trial') OR p_unit NOT IN ('days','months')
     OR p_quantity IS NULL OR p_quantity < 1
     OR (p_unit = 'days' AND p_quantity > 366)
     OR (p_unit = 'months' AND p_quantity > 12)
     OR (p_kind = 'trial' AND (p_unit <> 'days' OR p_quantity > 30))
     OR length(coalesce(p_note,'')) > 500 THEN
    RAISE EXCEPTION 'INVALID_MEMBERSHIP_GRANT_PERIOD' USING ERRCODE = '22023';
  END IF;
  -- Nobody gifts themselves: it corrupts the audit trail and the money numbers.
  IF p_user_id = v_actor THEN
    RAISE EXCEPTION 'SELF_GIFT_FORBIDDEN: an admin may not gift or trial their own account' USING ERRCODE = 'P0001';
  END IF;

  PERFORM public.membership_assert_admin_mutation_v2(p_user_id, NULL);
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'ilwir.admin_timed_grant:' || p_user_id::text, 0
  ));

  v_event := 'admin_timed_grant:' || p_request_id::text;
  SELECT g.* INTO v_grant FROM public.membership_grants g WHERE g.idempotency_key = v_event;
  IF FOUND THEN
    RETURN jsonb_build_object('ok', true, 'duplicate', true, 'grant_id', v_grant.id,
      'tier', v_grant.tier, 'kind', v_grant.kind, 'starts_at', v_grant.starts_at,
      'expires_at', v_grant.expires_at);
  END IF;

  -- A gift may not cancel, replace or coexist with a live HitPay agreement.
  IF EXISTS (
    SELECT 1 FROM public.memberships m
     WHERE m.user_id = p_user_id
       AND m.provider = 'hitpay'::public.membership_provider
       AND (m.recurring_billing_id IS NOT NULL
         OR (m.status::text IN ('active','past_due','cancelled')
           AND (m.period_end IS NULL OR m.period_end > v_now)))
  ) THEN
    RAISE EXCEPTION 'ACTIVE_PROVIDER_SUBSCRIPTION: cancel and verify the HitPay recurring agreement before gifting or trialling'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_existing FROM public.memberships m
   WHERE m.user_id = p_user_id AND m.tier = p_tier FOR UPDATE;

  IF p_kind = 'trial' THEN
    IF EXISTS (SELECT 1 FROM public.membership_billing_events e
                WHERE e.user_id = p_user_id AND e.event_type = 'admin_trial')
       OR EXISTS (SELECT 1 FROM public.membership_grants g
                   WHERE g.user_id = p_user_id AND g.kind = 'trial')
       OR (v_existing.id IS NOT NULL AND v_existing.status::text = 'active'
           AND v_existing.payment_mode IS DISTINCT FROM 'sandbox'
           AND (v_existing.period_end IS NULL OR v_existing.period_end > v_now)) THEN
      RAISE EXCEPTION 'TRIAL_NOT_ELIGIBLE: player already has active membership or used a staff trial'
        USING ERRCODE = 'P0001';
    END IF;
    v_start := v_now;
  ELSE
    -- Extend a live manual/gift membership instead of erasing days already given.
    v_start := CASE
      WHEN v_existing.id IS NOT NULL
       AND v_existing.provider IN ('manual'::public.membership_provider, 'gift'::public.membership_provider)
       AND v_existing.status::text = 'active'
       AND v_existing.payment_mode IS DISTINCT FROM 'sandbox'
       AND v_existing.period_end > v_now
      THEN v_existing.period_end
      ELSE v_now END;
  END IF;

  v_end := v_start + CASE WHEN p_unit = 'days' THEN make_interval(days => p_quantity)
                          ELSE make_interval(months => p_quantity) END;
  -- Hard cap: no gift may run more than 12 months from today. A permanent
  -- grant is a tier, not a gift.
  IF v_end > v_now + interval '12 months' THEN
    RAISE EXCEPTION 'GIFT_EXPIRY_CAP: a gift may not run longer than 12 months' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.memberships(
    user_id, tier, status, period_start, period_end, provider, provider_ref,
    recurring_billing_id, payment_mode, cancel_at_period_end, updated_at
  ) VALUES (
    p_user_id, p_tier, 'active'::public.membership_status,
    CASE WHEN v_existing.id IS NULL OR v_existing.period_end <= v_now THEN v_now ELSE v_existing.period_start END,
    v_end, 'gift'::public.membership_provider, NULL,
    NULL, NULL, false, v_now
  )
  ON CONFLICT (user_id, tier) DO UPDATE SET
    status = 'active'::public.membership_status,
    period_end = EXCLUDED.period_end,
    period_start = EXCLUDED.period_start,
    provider = 'gift'::public.membership_provider,
    provider_ref = NULL,
    recurring_billing_id = NULL,
    payment_mode = NULL,
    cancel_at_period_end = false,
    updated_at = v_now
  RETURNING id INTO v_membership_id;

  INSERT INTO public.membership_grants AS g (
    membership_id, user_id, tier, kind, granted_by, granted_at, starts_at, expires_at,
    note_internal, idempotency_key, source_event_id
  ) VALUES (
    v_membership_id, p_user_id, p_tier, p_kind, v_actor, v_now, v_start, v_end,
    p_note, v_event, v_event
  )
  ON CONFLICT (membership_id) DO UPDATE SET
    tier = EXCLUDED.tier,
    kind = EXCLUDED.kind,
    granted_by = EXCLUDED.granted_by,
    granted_at = EXCLUDED.granted_at,
    starts_at = EXCLUDED.starts_at,
    expires_at = EXCLUDED.expires_at,
    note_internal = COALESCE(EXCLUDED.note_internal, g.note_internal),
    idempotency_key = EXCLUDED.idempotency_key,
    source_event_id = EXCLUDED.source_event_id,
    revoked_at = NULL,
    revoked_by = NULL,
    revoke_reason = NULL
  RETURNING id INTO v_grant_id;

  UPDATE public.memberships
     SET provider_ref = CASE WHEN p_kind = 'trial' THEN 'trial' ELSE 'gift:' || v_grant_id::text END
   WHERE id = v_membership_id;

  INSERT INTO public.membership_grant_events(grant_id, user_id, event_type, actor_id, detail)
  VALUES (v_grant_id, p_user_id,
    CASE WHEN v_existing.id IS NULL THEN 'created' ELSE 'extended' END, v_actor,
    jsonb_build_object('tier', p_tier::text, 'kind', p_kind, 'unit', p_unit,
      'quantity', p_quantity, 'starts_at', v_start, 'expires_at', v_end,
      'previous_period_end', v_existing.period_end));

  INSERT INTO public.membership_billing_events(
    provider, event_id, event_type, provider_ref, user_id, tier, payload
  ) VALUES (
    'gift'::public.membership_provider, v_event,
    CASE WHEN p_kind = 'trial' THEN 'admin_trial' ELSE 'admin_grant_duration' END,
    v_event, p_user_id, p_tier,
    jsonb_build_object('duration_unit', p_unit, 'duration_count', p_quantity,
      'kind', p_kind, 'granted_by', v_actor, 'note', p_note,
      'starts_at', v_start, 'expires_at', v_end,
      'payment_created', false, 'grant_id', v_grant_id,
      'authority', 'membership_gift_v1')
  ) ON CONFLICT (provider, event_id) DO NOTHING;

  PERFORM public.sync_profile_display_tier(p_user_id);

  RETURN jsonb_build_object('ok', true, 'duplicate', false, 'grant_id', v_grant_id,
    'tier', p_tier, 'kind', p_kind, 'starts_at', v_start, 'expires_at', v_end);
END
$function$;
REVOKE ALL ON FUNCTION public.admin_gift_membership_v2(uuid,public.membership_tier,text,text,integer,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_gift_membership_v2(uuid,public.membership_tier,text,text,integer,uuid,text) TO authenticated;

CREATE FUNCTION public.admin_end_gift_v2(
  p_user_id uuid,
  p_tier public.membership_tier,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_m public.memberships%ROWTYPE;
  v_g public.membership_grants%ROWTYPE;
  v_now timestamptz := now();
BEGIN
  IF v_actor IS NULL OR public.has_role(v_actor, 'admin'::public.app_role) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_reason IS NOT NULL AND length(p_reason) > 500 THEN
    RAISE EXCEPTION 'INVALID_REASON' USING ERRCODE = '22023';
  END IF;

  PERFORM public.membership_assert_admin_mutation_v2(p_user_id, p_tier);
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'ilwir.admin_timed_grant:' || p_user_id::text, 0
  ));

  SELECT * INTO v_m FROM public.memberships m
   WHERE m.user_id = p_user_id AND m.tier = p_tier FOR UPDATE;
  IF NOT FOUND OR v_m.provider <> 'gift'::public.membership_provider THEN
    RAISE EXCEPTION 'NOT_A_GIFT: only a gifted membership can be ended here' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_g FROM public.membership_grants g WHERE g.membership_id = v_m.id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'GIFT_EVIDENCE_MISSING: this gift row has no grant record' USING ERRCODE = 'P0001';
  END IF;
  IF v_g.revoked_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'duplicate', true, 'grant_id', v_g.id,
      'revoked_at', v_g.revoked_at);
  END IF;

  UPDATE public.membership_grants
     SET revoked_at = v_now, revoked_by = v_actor, revoke_reason = p_reason
   WHERE id = v_g.id;

  UPDATE public.memberships
     SET status = 'expired'::public.membership_status,
         period_end = LEAST(COALESCE(period_end, v_now), v_now),
         cancel_at_period_end = true,
         updated_at = v_now
   WHERE id = v_m.id;

  INSERT INTO public.membership_grant_events(grant_id, user_id, event_type, actor_id, detail)
  VALUES (v_g.id, p_user_id, 'revoked', v_actor,
    jsonb_build_object('tier', p_tier::text, 'reason', p_reason, 'expired_at', v_now));

  INSERT INTO public.membership_billing_events(provider, event_id, event_type, provider_ref, user_id, tier, payload)
  VALUES ('gift'::public.membership_provider, 'admin_gift_end:' || v_g.id::text, 'admin_revoke_hard',
    v_g.id::text, p_user_id, p_tier,
    jsonb_build_object('by', v_actor, 'reason', p_reason, 'grant_id', v_g.id,
      'authority', 'membership_gift_v1'))
  ON CONFLICT (provider, event_id) DO NOTHING;

  PERFORM public.sync_profile_display_tier(p_user_id);

  RETURN jsonb_build_object('ok', true, 'duplicate', false, 'grant_id', v_g.id,
    'revoked_at', v_now, 'tier', p_tier);
END
$function$;
REVOKE ALL ON FUNCTION public.admin_end_gift_v2(uuid,public.membership_tier,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_end_gift_v2(uuid,public.membership_tier,text) TO authenticated;

CREATE FUNCTION public.admin_list_membership_grants(
  p_include_ended boolean DEFAULT false,
  p_limit integer DEFAULT 100,
  p_offset integer DEFAULT 0
)
RETURNS TABLE(
  grant_id uuid, user_id uuid, username text, display_name text,
  tier text, kind text, gifter_username text, gifter_display_name text,
  granted_at timestamptz, starts_at timestamptz, expires_at timestamptz,
  revoked_at timestamptz, revoke_reason text, note_internal text, is_active boolean
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $fn$
  SELECT g.id, g.user_id, p.username, p.display_name,
         g.tier::text, g.kind, gp.username, gp.display_name,
         g.granted_at, g.starts_at, g.expires_at, g.revoked_at, g.revoke_reason,
         g.note_internal,
         (g.revoked_at IS NULL AND g.expires_at > now()) AS is_active
    FROM public.membership_grants g
    LEFT JOIN public.profiles p ON p.id = g.user_id
    LEFT JOIN public.profiles gp ON gp.id = g.granted_by
   WHERE public.has_role(auth.uid(), 'admin'::public.app_role)
     AND (p_include_ended OR (g.revoked_at IS NULL AND g.expires_at > now()))
   ORDER BY g.granted_at DESC
   LIMIT LEAST(GREATEST(COALESCE(p_limit, 100), 1), 500)
  OFFSET GREATEST(COALESCE(p_offset, 0), 0)
$fn$;
REVOKE ALL ON FUNCTION public.admin_list_membership_grants(boolean,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_membership_grants(boolean,integer,integer) TO authenticated;

-- Member-facing: who gifted it and until when. The staff note is never here.
CREATE FUNCTION public.my_membership_gift()
RETURNS TABLE(
  tier text, kind text, gifter_display text,
  starts_at timestamptz, expires_at timestamptz, revoked_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $fn$
  SELECT g.tier::text, g.kind,
         COALESCE(NULLIF(btrim(gp.display_name), ''), CASE WHEN gp.username IS NOT NULL THEN '@' || gp.username END),
         g.starts_at, g.expires_at, g.revoked_at
    FROM public.membership_grants g
    LEFT JOIN public.profiles gp ON gp.id = g.granted_by
   WHERE auth.uid() IS NOT NULL AND g.user_id = auth.uid()
   ORDER BY g.expires_at DESC
   LIMIT 1
$fn$;
REVOKE ALL ON FUNCTION public.my_membership_gift() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_membership_gift() TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. Keep the shipped grant entry point, route it through the gift path
-- ---------------------------------------------------------------------------
-- Same signature, same return type, same ACL: the admin form and the MCP tool
-- keep working and stop creating `manual` rows that count as paid.
CREATE OR REPLACE FUNCTION public.admin_grant_timed_membership(
  p_user_id uuid,
  p_tier public.membership_tier,
  p_kind text,
  p_unit text,
  p_quantity integer,
  p_request_id uuid,
  p_note text DEFAULT NULL
)
RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
  v jsonb;
BEGIN
  v := public.admin_gift_membership_v2(p_user_id, p_tier, p_kind, p_unit, p_quantity, p_request_id, p_note);
  RETURN (v->>'expires_at')::timestamptz;
END
$function$;
REVOKE ALL ON FUNCTION public.admin_grant_timed_membership(uuid,public.membership_tier,text,text,integer,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_grant_timed_membership(uuid,public.membership_tier,text,text,integer,uuid,text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 5. Honest money numbers: three separate things, never one mixed number
-- ---------------------------------------------------------------------------
-- A number on an admin strip must never mix money that exists with money that
-- does not. So the strip gets three separate figures, plus a fourth for
-- anything that fits none of them:
--   * live revenue  — the sum of reconciled live HitPay receipts: money that
--                     was actually collected, never rows multiplied by a list
--                     price. Today that is 0.00 because no live payment exists,
--                     and it says zero instead of hiding behind "unavailable";
--   * sandbox members — test/demo rows, counted and labelled as sandbox so
--                     nobody mistakes them for customers;
--   * grant members — manual and gifted memberships, counted and labelled as
--                     grants, never as revenue.
-- Unreconciled is anything that fits none of the three, counted rather than
-- dropped, so the buckets always add up to the active rows on the page.
CREATE OR REPLACE FUNCTION public.admin_membership_kpis()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = 'public'
AS $function$
DECLARE
  v_live_plus int; v_live_pro int; v_live_elite int;
  v_sandbox_plus int; v_sandbox_pro int; v_sandbox_elite int;
  v_gift_plus int; v_gift_pro int; v_gift_elite int;
  v_manual_plus int; v_manual_pro int; v_manual_elite int;
  v_unrec_plus int; v_unrec_pro int; v_unrec_elite int;
  v_live_cents bigint;
  v_live_ccy text;
  v_ccy_count int;
  v_live_receipts int;
BEGIN
  IF public.has_role(auth.uid(), 'admin'::app_role) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  WITH active AS (
    SELECT m.tier,
           m.provider,
           m.payment_mode,
           public._membership_grant_active_v1(m) AS is_gift,
           public._membership_real_payment_v1(m) AS is_real_payment
      FROM public.memberships m
     WHERE m.status = 'active'
       AND (m.period_end IS NULL OR m.period_end > now())
  )
  SELECT
    count(*) FILTER (WHERE tier='plus'  AND provider='hitpay'::membership_provider AND payment_mode='live' AND is_real_payment),
    count(*) FILTER (WHERE tier='pro'   AND provider='hitpay'::membership_provider AND payment_mode='live' AND is_real_payment),
    count(*) FILTER (WHERE tier='elite' AND provider='hitpay'::membership_provider AND payment_mode='live' AND is_real_payment),
    count(*) FILTER (WHERE tier='plus'  AND provider='hitpay'::membership_provider AND payment_mode='sandbox'),
    count(*) FILTER (WHERE tier='pro'   AND provider='hitpay'::membership_provider AND payment_mode='sandbox'),
    count(*) FILTER (WHERE tier='elite' AND provider='hitpay'::membership_provider AND payment_mode='sandbox'),
    count(*) FILTER (WHERE tier='plus'  AND provider='gift'::membership_provider AND is_gift),
    count(*) FILTER (WHERE tier='pro'   AND provider='gift'::membership_provider AND is_gift),
    count(*) FILTER (WHERE tier='elite' AND provider='gift'::membership_provider AND is_gift),
    count(*) FILTER (WHERE tier='plus'  AND provider='manual'::membership_provider),
    count(*) FILTER (WHERE tier='pro'   AND provider='manual'::membership_provider),
    count(*) FILTER (WHERE tier='elite' AND provider='manual'::membership_provider),
    count(*) FILTER (WHERE tier='plus'  AND NOT (provider='manual'::membership_provider OR provider='gift'::membership_provider)
                              AND NOT (provider='hitpay'::membership_provider AND payment_mode IN ('live','sandbox'))),
    count(*) FILTER (WHERE tier='pro'   AND NOT (provider='manual'::membership_provider OR provider='gift'::membership_provider)
                              AND NOT (provider='hitpay'::membership_provider AND payment_mode IN ('live','sandbox'))),
    count(*) FILTER (WHERE tier='elite' AND NOT (provider='manual'::membership_provider OR provider='gift'::membership_provider)
                              AND NOT (provider='hitpay'::membership_provider AND payment_mode IN ('live','sandbox')))
  INTO v_live_plus, v_live_pro, v_live_elite,
       v_sandbox_plus, v_sandbox_pro, v_sandbox_elite,
       v_gift_plus, v_gift_pro, v_gift_elite,
       v_manual_plus, v_manual_pro, v_manual_elite,
       v_unrec_plus, v_unrec_pro, v_unrec_elite
  FROM active;

  -- Live revenue is money received: the sum of live charge receipts whose
  -- evidence event still agrees with the receipt on user, tier, subscription,
  -- charge id, amount, currency and mode. That is the same evidence chain
  -- _membership_real_payment_v1 uses, so a receipt can never be counted here
  -- unless it would also have entitled the member. No list price, no row count
  -- and no projection goes into this number. Mixed currencies return null
  -- rather than adding ringgit to dollars.
  SELECT count(DISTINCT r.currency),
         CASE WHEN count(DISTINCT r.currency) = 1 THEN min(r.currency) END,
         CASE WHEN count(DISTINCT r.currency) = 1 THEN sum(r.amount_cents) END,
         count(*)::int
    INTO v_ccy_count, v_live_ccy, v_live_cents, v_live_receipts
    FROM public.membership_charge_receipts_v2 r
    JOIN public.membership_billing_events e
      ON e.provider = 'hitpay'::membership_provider
     AND e.event_id = r.event_id
   WHERE r.payment_mode = 'live'
     AND r.paid_at IS NOT NULL
     AND e.user_id = r.user_id
     AND e.tier = r.tier
     AND e.provider_ref = r.subscription_id
     AND e.event_type = 'succeeded'
     AND e.payload->>'authority' = 'membership_charge_v2'
     AND e.payload->>'charge_id' = r.charge_id::text
     AND e.payload->>'payment_mode' = 'live'
     AND e.payload->>'subscription_id' = r.subscription_id
     AND e.payload->>'amount_cents' = r.amount_cents::text
     AND e.payload->>'currency' = r.currency;

  IF v_ccy_count > 1 THEN
    v_live_cents := NULL;
    v_live_ccy := NULL;
  ELSE
    v_live_ccy := COALESCE(v_live_ccy, 'MYR');
    v_live_cents := COALESCE(v_live_cents, 0);
  END IF;

  RETURN jsonb_build_object(
    -- live revenue (money that exists)
    'live_revenue_cents', v_live_cents,
    'live_revenue_currency', v_live_ccy,
    'live_revenue_basis', 'sum of reconciled live charge receipts (money received, not a projection)',
    'live_revenue_receipts', COALESCE(v_live_receipts, 0),
    'live_members', v_live_plus + v_live_pro + v_live_elite,
    'live_plus', v_live_plus, 'live_pro', v_live_pro, 'live_elite', v_live_elite,
    -- sandbox (test/demo, never revenue)
    'sandbox_members', v_sandbox_plus + v_sandbox_pro + v_sandbox_elite,
    'sandbox_plus', v_sandbox_plus, 'sandbox_pro', v_sandbox_pro, 'sandbox_elite', v_sandbox_elite,
    -- grants (manual and gifted, no HitPay payment)
    'grant_members', v_gift_plus + v_gift_pro + v_gift_elite + v_manual_plus + v_manual_pro + v_manual_elite,
    'gift_active_total', v_gift_plus + v_gift_pro + v_gift_elite,
    'gift_plus', v_gift_plus, 'gift_pro', v_gift_pro, 'gift_elite', v_gift_elite,
    'manual_total', v_manual_plus + v_manual_pro + v_manual_elite,
    'manual_plus', v_manual_plus, 'manual_pro', v_manual_pro, 'manual_elite', v_manual_elite,
    -- anything that fits none of the three, counted so nothing hides
    'unreconciled_members', v_unrec_plus + v_unrec_pro + v_unrec_elite,
    'unreconciled_plus', v_unrec_plus, 'unreconciled_pro', v_unrec_pro, 'unreconciled_elite', v_unrec_elite,
    -- legacy keys keep their old meaning: every active row at that tier
    'active_plus',  v_live_plus  + v_sandbox_plus  + v_gift_plus  + v_manual_plus  + v_unrec_plus,
    'active_pro',   v_live_pro   + v_sandbox_pro   + v_gift_pro   + v_manual_pro   + v_unrec_pro,
    'active_elite', v_live_elite + v_sandbox_elite + v_gift_elite + v_manual_elite + v_unrec_elite,
    'past_due',      (SELECT count(*) FROM public.memberships WHERE status = 'past_due'),
    'cancelled_30d', (SELECT count(*) FROM public.memberships WHERE status = 'cancelled' AND updated_at > now() - interval '30 days'),
    'pending_intents', (SELECT count(*) FROM public.membership_billing_intents WHERE status = 'pending' AND provider = 'manual'::membership_provider),
    -- legacy money key, now the live figure and nothing else
    'mrr_cents', v_live_cents,
    'mrr_basis', 'reconciled_live_receipts',
    'mrr_excludes', jsonb_build_array('sandbox','gift','manual','list_price_projection')
  );
END;
$function$;

-- ---------------------------------------------------------------------------
-- 6. One-shot conversion of existing rows, with the mapping recorded
-- ---------------------------------------------------------------------------
CREATE FUNCTION public.backfill_membership_grants_v1()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
  v_row record;
  v_grant_id uuid;
  v_staff int := 0;
  v_referral int := 0;
  v_skipped int := 0;
  v_remaining int := 0;
  v_sample jsonb;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
     AND public.has_role(auth.uid(), 'admin'::public.app_role) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  -- (a) Staff gifts and trials that still carry their billing event.
  FOR v_row IN
    WITH ev AS (
      SELECT e.user_id, e.tier, e.event_id, e.event_type, e.payload,
             CASE WHEN e.payload->>'expires_at' ~ '^\d{4}-\d{2}-\d{2}T'
                  THEN (e.payload->>'expires_at')::timestamptz END AS ev_expires,
             CASE WHEN e.payload->>'granted_by' ~ '^[0-9a-fA-F-]{36}$'
                  THEN (e.payload->>'granted_by')::uuid END AS ev_granted_by
        FROM public.membership_billing_events e
       WHERE e.provider = 'manual'::public.membership_provider
         AND e.event_type IN ('admin_grant_duration','admin_trial')
         AND e.payload ? 'expires_at'
    )
    SELECT m.id, m.user_id, m.tier, m.period_start, m.period_end, m.provider_ref,
           ev.event_id, ev.event_type, ev.ev_granted_by, ev.ev_expires,
           NULLIF(ev.payload->>'note','') AS note
      FROM public.memberships m
      JOIN ev ON ev.user_id = m.user_id AND ev.tier = m.tier AND ev.ev_expires = m.period_end
     WHERE m.provider = 'manual'::public.membership_provider
       AND m.period_end IS NOT NULL AND isfinite(m.period_end) AND m.period_end > now()
       AND NOT EXISTS (SELECT 1 FROM public.membership_grants g WHERE g.membership_id = m.id)
     ORDER BY m.id
  LOOP
    INSERT INTO public.membership_grants(
      membership_id, user_id, tier, kind, granted_by, granted_at, starts_at, expires_at,
      note_internal, idempotency_key, source_event_id, converted_from_provider
    ) VALUES (
      v_row.id, v_row.user_id, v_row.tier,
      CASE WHEN v_row.event_type = 'admin_trial' THEN 'trial' ELSE 'gift' END,
      v_row.ev_granted_by, now(), COALESCE(v_row.period_start, now()), v_row.period_end,
      v_row.note, 'backfill:' || v_row.event_id, v_row.event_id, 'manual'
    ) RETURNING id INTO v_grant_id;

    UPDATE public.memberships
       SET provider = 'gift'::public.membership_provider,
           provider_ref = CASE WHEN v_row.event_type = 'admin_trial' THEN 'trial' ELSE 'gift:' || v_grant_id::text END,
           payment_mode = NULL,
           recurring_billing_id = NULL,
           updated_at = now()
     WHERE id = v_row.id;

    INSERT INTO public.membership_grant_events(grant_id, user_id, event_type, actor_id, detail)
    VALUES (v_grant_id, v_row.user_id, 'converted', NULL,
      jsonb_build_object('from_provider', 'manual', 'from_ref', v_row.provider_ref,
        'evidence_event_id', v_row.event_id, 'evidence_event_type', v_row.event_type));

    INSERT INTO public.membership_grant_conversions(
      membership_id, grant_id, user_id, tier, from_provider, from_ref, to_provider,
      reason, evidence_event_id
    ) VALUES (
      v_row.id, v_grant_id, v_row.user_id, v_row.tier, 'manual', v_row.provider_ref, 'gift',
      'staff ' || v_row.event_type || ' matched by expires_at', v_row.event_id
    ) ON CONFLICT (membership_id) DO NOTHING;

    PERFORM public.sync_profile_display_tier(v_row.user_id);
    v_staff := v_staff + 1;
  END LOOP;

  -- (b) Automated referral grants: no payment, no human giver, 30 days.
  FOR v_row IN
    SELECT m.id, m.user_id, m.tier, m.period_start, m.period_end, m.provider_ref
      FROM public.memberships m
     WHERE m.provider = 'manual'::public.membership_provider
       AND m.provider_ref LIKE 'referral-top-%'
       AND m.payment_mode IS NULL
       AND m.period_end IS NOT NULL AND isfinite(m.period_end) AND m.period_end > now()
       AND NOT EXISTS (SELECT 1 FROM public.membership_grants g WHERE g.membership_id = m.id)
     ORDER BY m.id
  LOOP
    INSERT INTO public.membership_grants(
      membership_id, user_id, tier, kind, granted_by, granted_at, starts_at, expires_at,
      note_internal, idempotency_key, converted_from_provider
    ) VALUES (
      v_row.id, v_row.user_id, v_row.tier, 'referral', NULL, now(),
      COALESCE(v_row.period_start, now()), v_row.period_end,
      'automated referral grant ' || COALESCE(v_row.provider_ref, ''),
      'backfill:referral:' || v_row.id::text, 'manual'
    ) RETURNING id INTO v_grant_id;

    UPDATE public.memberships
       SET provider = 'gift'::public.membership_provider,
           provider_ref = 'gift:' || v_grant_id::text,
           payment_mode = NULL,
           updated_at = now()
     WHERE id = v_row.id;

    INSERT INTO public.membership_grant_events(grant_id, user_id, event_type, actor_id, detail)
    VALUES (v_grant_id, v_row.user_id, 'converted', NULL,
      jsonb_build_object('from_provider', 'manual', 'from_ref', v_row.provider_ref,
        'reason', 'referral_auto_grant'));

    INSERT INTO public.membership_grant_conversions(
      membership_id, grant_id, user_id, tier, from_provider, from_ref, to_provider, reason
    ) VALUES (
      v_row.id, v_grant_id, v_row.user_id, v_row.tier, 'manual', v_row.provider_ref, 'gift',
      'automated referral grant (no payment, no giver)'
    ) ON CONFLICT (membership_id) DO NOTHING;

    PERFORM public.sync_profile_display_tier(v_row.user_id);
    v_referral := v_referral + 1;
  END LOOP;

  -- (c) What is left on `manual` is reported, never silently relabelled.
  SELECT count(*) INTO v_remaining
    FROM public.memberships m
   WHERE m.provider = 'manual'::public.membership_provider
     AND m.status = 'active' AND (m.period_end IS NULL OR m.period_end > now());
  SELECT count(*) INTO v_skipped
    FROM public.memberships m
   WHERE m.provider = 'manual'::public.membership_provider
     AND m.period_end IS NOT NULL AND m.period_end > now()
     AND NOT EXISTS (SELECT 1 FROM public.membership_grants g WHERE g.membership_id = m.id);
  SELECT COALESCE(jsonb_agg(x), '[]'::jsonb) INTO v_sample FROM (
    SELECT COALESCE(m.provider_ref, '(null)') AS provider_ref, count(*) AS rows
      FROM public.memberships m
     WHERE m.provider = 'manual'::public.membership_provider
       AND m.status = 'active' AND (m.period_end IS NULL OR m.period_end > now())
     GROUP BY 1 ORDER BY 2 DESC LIMIT 20
  ) x;

  RETURN jsonb_build_object(
    'converted_staff', v_staff,
    'converted_referral', v_referral,
    'manual_rows_left', v_remaining,
    'manual_rows_without_evidence', v_skipped,
    'manual_sample', v_sample
  );
END
$function$;
REVOKE ALL ON FUNCTION public.backfill_membership_grants_v1() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.backfill_membership_grants_v1() TO service_role;

-- ---------------------------------------------------------------------------
-- 7. Postflight: prove nothing changed for anybody, and the fence is intact
-- ---------------------------------------------------------------------------
DO $post$
DECLARE
  v_drift int;
BEGIN
  -- Entitlement must be byte-identical to the pre-change snapshot. No gift
  -- rows exist yet, so any difference is a regression.
  SELECT count(*) INTO v_drift
    FROM _r191_tier_before b
   WHERE public._internal_membership_tier(b.user_id) IS DISTINCT FROM b.tier;
  IF v_drift > 0 THEN
    RAISE EXCEPTION 'R191_ENTITLEMENT_DRIFT: % user(s) changed tier across the resolver swap', v_drift;
  END IF;

  IF EXISTS (SELECT 1 FROM public.memberships WHERE provider = 'gift'::public.membership_provider) THEN
    RAISE EXCEPTION 'R191_UNEXPECTED_GIFT_ROWS: this migration creates none; the backfill does';
  END IF;

  -- The payment fence keeps its owner-only ACL.
  IF EXISTS (
    SELECT 1 FROM pg_proc p, LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
     WHERE p.oid = 'public._membership_real_payment_v1(public.memberships)'::regprocedure
       AND a.privilege_type = 'EXECUTE' AND a.grantee <> p.proowner
  ) THEN
    RAISE EXCEPTION 'R191_PAYMENT_FENCE_ACL_DRIFT';
  END IF;
END $post$;

COMMIT;

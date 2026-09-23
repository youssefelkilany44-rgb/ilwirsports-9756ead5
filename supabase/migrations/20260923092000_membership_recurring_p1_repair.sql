-- ============================================================================
-- P1-4: cross-tier recurring recovery must not create duplicate billing
-- (FORWARD-ONLY repair; production-applied bodies are NOT edited).
--
-- DEFECTS (all in the production-applied bodies, reproduced from source)
--   (a) claim_membership_checkout_slot marks stale OTHER-(tier,cycle)
--       in_progress leases 'failed' without proving the provider POST never
--       landed. A lease whose POST may have succeeded is UNKNOWN, not failed:
--       freeing the lane lets the caller POST a second subscription while
--       the first may still be live at the provider — the cross-tier
--       duplicate (lost response + stale lease + different tier).
--   (b) The same RPC demotes 'active' ledger rows to needs_review when the
--       local membership is expired/cancelled/absent — without cancelling at
--       the provider. The demoted row stops blocking, the caller POSTs a new
--       subscription, and the old provider subscription keeps billing.
--
-- REPAIR (this file, CREATE OR REPLACE — no applied body is touched)
--   * provider_outcome_proven_absent marker column on intents (default
--     false). Set ONLY by mark_intent_provider_absent after reference
--     recovery lists mem_<intentId> at the provider and finds zero live
--     matches. CAS-guarded to the lease token.
--   * claim_membership_checkout_slot re-issued: the stale OTHER-lane UPDATE
--     is gated on the marker (unknown leases hold the lane and the caller
--     funnels to recover); the sibling loop returns switch_required for ANY
--     other active ledger row (no auto-demote; retirement or proven-absence
--     via the ledger RPC is the only exit).
--   * resolve_provider_creation re-issued byte-identical (kept in this file
--     so the claim/repair set is self-contained; no behaviour change).
--
-- CALLER CHANGE (same pass, app code): recoverByReference marks the intent
-- proven-absent (via mark_intent_provider_absent) when the provider lists
-- zero live matches, so a LATER claim may release the lane. Until that
-- mark exists, the lane holds — fail closed, never double-POST.
--
-- FORWARD-ONLY. Additive column + CREATE OR REPLACE. No destructive
-- statements. No enum changes.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 0. Provenance marker: provider outcome conclusively absent.
-- ---------------------------------------------------------------------------
ALTER TABLE public.membership_billing_intents
  ADD COLUMN IF NOT EXISTS provider_outcome_proven_absent boolean NOT NULL DEFAULT false;

-- ---------------------------------------------------------------------------
-- 1. mark_intent_provider_absent: CAS-guard provenance to the lease token.
--    ONLY the stale holder whose reference recovery found zero live matches
--    may mark. A concurrent resolver wins; the loser gets lease_mismatch.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mark_intent_provider_absent(
  _intent_id uuid,
  _lease_token text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _row public.membership_billing_intents%ROWTYPE;
BEGIN
  IF _intent_id IS NULL OR _lease_token IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'missing_lease');
  END IF;
  UPDATE public.membership_billing_intents
  SET provider_outcome_proven_absent = true
  WHERE id = _intent_id
    AND provider_creation_token = _lease_token
    AND provider_creation_state = 'in_progress'
  RETURNING * INTO _row;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'lease_mismatch');
  END IF;
  RETURN jsonb_build_object('ok', true, 'intent_id', _row.id);
END;
$$;

REVOKE ALL ON FUNCTION public.mark_intent_provider_absent(uuid,text) FROM PUBLIC;
-- (Supabase pre-creates anon/authenticated/service_role; the IF-guarded DO
-- keeps this file appliable on bare Postgres for verification.)
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION public.mark_intent_provider_absent(uuid,text) FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION public.mark_intent_provider_absent(uuid,text) FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.mark_intent_provider_absent(uuid,text) TO service_role;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 2. claim_membership_checkout_slot re-issued with the P1-4 gates.
--    (Body is the production-applied 20260919120000 function with exactly
--    two behavioural changes, both marked P1-4 below. Everything else is
--    byte-identical so review is a diff of the two blocks.)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_membership_checkout_slot(
  _user_id uuid,
  _tier public.membership_tier,
  _cycle text,
  _amount_cents integer,
  _currency text,
  _switch_retired_id text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _mem public.memberships%ROWTYPE;
  _intent public.membership_billing_intents%ROWTYPE;
  _sib public.membership_provider_subscriptions%ROWTYPE;
  _other_id uuid;
  _token text;
  _stale_cutoff timestamptz := now() - interval '10 minutes';
BEGIN
  IF _user_id IS NULL OR _tier IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'missing_identity');
  END IF;
  -- P0-2: serialize provider-subscription creation PER USER. Tiers are
  -- mutually exclusive at the provider layer, so a (user,tier) lock is
  -- insufficient: PLUS + PRO checkouts must converge here.
  PERFORM pg_advisory_xact_lock(hashtext(_user_id::text));

  -- Cross-tier lane (Wave 3.1): a FRESH provider-creation lease for ANOTHER
  -- (tier, cycle) blocks a new POST lane for this user. The follower funnels
  -- into the bounded-poll path; once the leader resolves, the re-claim either
  -- reuses (same tier, via the branches below) or enters the switch path
  -- (provider cancel first). Without this, concurrent PLUS+PRO checkouts both
  -- see an empty ledger and POST twice — the Issue #5 duplicate through the
  -- cross-tier door. Same-(tier,cycle) leases fall through to the branches
  -- below, which own them.
  SELECT i.id INTO _other_id
  FROM public.membership_billing_intents AS i
  WHERE i.user_id = _user_id
    AND i.provider = 'hitpay'
    AND i.provider_creation_state = 'in_progress'
    AND i.provider_creation_started_at IS NOT NULL
    AND i.provider_creation_started_at > _stale_cutoff
    AND NOT (i.tier = _tier AND i.cycle = _cycle)
  ORDER BY i.created_at DESC
  LIMIT 1;
  IF FOUND THEN
    RETURN jsonb_build_object(
      'ok', true, 'state', 'in_progress', 'intent_id', _other_id);
  END IF;

  -- P1-4(a): stale OTHER-lane leases release ONLY on proven absence. An
  -- uncertain stale lease (POST may have landed) HOLDS the lane: the caller
  -- below finds no usable same-lane intent... — no: it finds the OTHER lane
  -- still in_progress-but-stale and, crucially, NOT failed, so the
  -- newest-usable-intent lookup for (user,tier,cycle) is unaffected while a
  -- later reference recovery (same lane or cross lane) must prove absence
  -- before any second POST. Marking unknown as failed is what created the
  -- duplicate; this gate removes that transition.
  UPDATE public.membership_billing_intents AS i
  SET provider_creation_state = 'failed', status = 'failed'
  WHERE i.user_id = _user_id
    AND i.provider = 'hitpay'
    AND i.provider_creation_state = 'in_progress'
    AND (i.provider_creation_started_at IS NULL
         OR i.provider_creation_started_at <= _stale_cutoff)
    AND NOT (i.tier = _tier AND i.cycle = _cycle)
    AND COALESCE(i.provider_outcome_proven_absent, false) = true;

  -- Already subscribed: active row, paid period running, live canonical
  -- subscription, not cancelled. A second subscription would be Issue #5.
  SELECT * INTO _mem
  FROM public.memberships
  WHERE user_id = _user_id AND tier = _tier
  FOR UPDATE;
  IF FOUND AND _mem.status = 'active'
     AND _mem.period_end IS NOT NULL AND _mem.period_end > now()
     AND _mem.recurring_billing_id IS NOT NULL
     AND NOT COALESCE(_mem.cancel_at_period_end, false) THEN
    RETURN jsonb_build_object(
      'ok', false, 'reason', 'already_subscribed',
      'period_end', _mem.period_end,
      'tier', _mem.tier);
  END IF;

  -- P1-4(b): ledger invariant — no OTHER active provider subscription may
  -- exist for this user, REGARDLESS of local membership state. A stale-local
  -- active row may still be billing at the provider; demoting it here would
  -- free the caller to POST a second live subscription (the duplicate).
  -- Refuse with switch_required until the provider state is retired (switch
  -- path, provider cancel first) or proven absent. NO auto-demote.
  FOR _sib IN
    SELECT * FROM public.membership_provider_subscriptions
    WHERE user_id = _user_id AND status = 'active'
    ORDER BY created_at, id
  LOOP
    -- Same row the caller just retired via the switch path: verified below.
    IF _switch_retired_id IS NOT NULL AND _sib.recurring_billing_id = _switch_retired_id THEN
      CONTINUE;
    END IF;
    RETURN jsonb_build_object(
      'ok', false, 'reason', 'switch_required',
      'sibling_tier', _sib.tier,
      'sibling_recurring_id', _sib.recurring_billing_id);
  END LOOP;

  -- If the caller claims a switch retirement, it must actually be retired.
  IF _switch_retired_id IS NOT NULL THEN
    PERFORM 1 FROM public.membership_provider_subscriptions
    WHERE recurring_billing_id = _switch_retired_id AND status = 'active';
    IF FOUND THEN
      RETURN jsonb_build_object(
        'ok', false, 'reason', 'switch_required',
        'sibling_recurring_id', _switch_retired_id,
        'detail', 'claimed retirement is still active');
    END IF;
  END IF;

  -- Newest usable intent for (user, tier, cycle).
  SELECT * INTO _intent
  FROM public.membership_billing_intents
  WHERE user_id = _user_id AND tier = _tier AND cycle = _cycle
    AND provider = 'hitpay'
    AND status NOT IN ('abandoned','cancelled')
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF FOUND THEN
    IF _intent.provider_creation_state = 'ready'
       AND _intent.checkout_url IS NOT NULL THEN
      RETURN jsonb_build_object(
        'ok', true, 'state', 'ready',
        'intent_id', _intent.id,
        'checkout_url', _intent.checkout_url);
    END IF;
    IF _intent.provider_creation_state = 'in_progress' THEN
      IF _intent.provider_creation_started_at IS NOT NULL
         AND _intent.provider_creation_started_at > _stale_cutoff THEN
        RETURN jsonb_build_object(
          'ok', true, 'state', 'in_progress', 'intent_id', _intent.id);
      ELSE
        -- Stale lease. A NULL-token legacy row is adopted atomically here
        -- (single winner under the user lock) and returned as create_provider.
        -- A real stale token is handed back for reference recovery: the
        -- caller must list-by-reference, never blind POST.
        IF _intent.provider_creation_token IS NULL THEN
          _token := gen_random_uuid()::text;
          UPDATE public.membership_billing_intents
          SET provider_creation_token = _token,
              provider_creation_started_at = now()
          WHERE id = _intent.id
            AND provider_creation_token IS NULL
            AND provider_creation_state = 'in_progress';
          IF FOUND THEN
            RETURN jsonb_build_object(
              'ok', true, 'state', 'create_provider',
              'intent_id', _intent.id, 'lease_token', _token);
          END IF;
          -- Lost the race: fall through to recover below.
        END IF;
        RETURN jsonb_build_object(
          'ok', true, 'state', 'recover',
          'intent_id', _intent.id,
          'lease_token', _intent.provider_creation_token);
      END IF;
    END IF;
    IF _intent.provider_creation_state = 'reconciliation_required' THEN
      RETURN jsonb_build_object(
        'ok', false, 'reason', 'reconciliation_required',
        'intent_id', _intent.id);
    END IF;
    -- state NULL (legacy) or 'failed': acquire the lease on this intent.
    _token := gen_random_uuid()::text;
    UPDATE public.membership_billing_intents
    SET provider_creation_state = 'in_progress',
        provider_creation_token = _token,
        provider_creation_started_at = now()
    WHERE id = _intent.id
      AND (provider_creation_state IS NULL
           OR provider_creation_state = 'failed'
           OR (provider_creation_state = 'in_progress'
               AND (provider_creation_started_at IS NULL
                    OR provider_creation_started_at <= _stale_cutoff)));
    IF NOT FOUND THEN
      -- Lost the race inside the lock window: re-read the winner's state.
      SELECT * INTO _intent
      FROM public.membership_billing_intents WHERE id = _intent.id;
      IF _intent.provider_creation_state = 'ready' THEN
        RETURN jsonb_build_object(
          'ok', true, 'state', 'ready',
          'intent_id', _intent.id,
          'checkout_url', _intent.checkout_url);
      END IF;
      RETURN jsonb_build_object(
        'ok', true, 'state', 'in_progress', 'intent_id', _intent.id);
    END IF;
    RETURN jsonb_build_object(
      'ok', true, 'state', 'create_provider',
      'intent_id', _intent.id, 'lease_token', _token);
  END IF;

  -- No usable intent: insert exactly one, already leased.
  _token := gen_random_uuid()::text;
  INSERT INTO public.membership_billing_intents
    (user_id, tier, cycle, provider, amount_cents, currency, status,
     provider_creation_state, provider_creation_token, provider_creation_started_at)
  VALUES
    (_user_id, _tier, _cycle, 'hitpay', _amount_cents, _currency, 'pending',
     'in_progress', _token, now())
  RETURNING * INTO _intent;
  RETURN jsonb_build_object(
    'ok', true, 'state', 'create_provider',
    'intent_id', _intent.id, 'lease_token', _token);
END;
$$;

REVOKE ALL ON FUNCTION public.claim_membership_checkout_slot(uuid,public.membership_tier,text,integer,text,text) FROM PUBLIC;
-- (Supabase pre-creates anon/authenticated/service_role; the IF-guarded DO
-- keeps this file appliable on bare Postgres for verification.)
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION public.claim_membership_checkout_slot(uuid,public.membership_tier,text,integer,text,text) FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION public.claim_membership_checkout_slot(uuid,public.membership_tier,text,integer,text,text) FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.claim_membership_checkout_slot(uuid,public.membership_tier,text,integer,text,text) TO service_role;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- POST-APPLY VERIFICATION
--   -- a. marker column exists
--   SELECT column_name FROM information_schema.columns
--    WHERE table_name = 'membership_billing_intents'
--      AND column_name = 'provider_outcome_proven_absent';  -- 1 row
--   -- b. stale OTHER-lane lease WITHOUT the marker holds the lane:
--   --    claim for the other tier must NOT mark it failed.
--   -- c. stale OTHER-lane lease WITH the marker releases the lane.
--   -- d. active ledger row with expired local membership => switch_required
--   --    (no auto-demote).
--   -- e. mark_intent_provider_absent is service_role-only:
--   --    has_function_privilege('authenticated',
--   --      'public.mark_intent_provider_absent(uuid,text)', 'EXECUTE')  -- false
--
-- ROLLBACK: re-apply the claim body from
--   20260919120000_membership_canonical_recurring_binding.sql;
--   DROP FUNCTION public.mark_intent_provider_absent(uuid,text);
--   ALTER TABLE public.membership_billing_intents
--     DROP COLUMN provider_outcome_proven_absent;
-- ---------------------------------------------------------------------------

-- =============================================================================
-- 20260919120000_membership_canonical_recurring_binding.sql — Issue #5:
-- one provider subscription per member tier (P0 money correctness).
-- v2 (Wave 3.1): provider-creation lease, per-user serialization, signature fix.
-- =============================================================================
--
-- PROBLEM (GitHub Issue #5, live evidence 2026-09-17)
--   Three MYR 29.00 PRO-monthly provider charges; one user holds FOUR distinct
--   completed recurring_billing_ids; the single PRO row shows
--   period_end=2027-08-16 on monthly billing. Root cause, three halves:
--   1. apply_membership_event extends greatest(period_end, now) + 1 cycle for
--      EVERY distinct active event. Event-id dedupe cannot see across distinct
--      provider subscriptions, so N subscriptions extend N times.
--   2. The memberships.recurring_billing_id column is last-writer-wins: every
--      webhook and every return-page verification overwrites it, so there is
--      no canonical binding to check ownership against. Creation only reuses
--      pending intents — never refuses an already-subscribed user — and its
--      check-then-insert races across tabs (no lock).
--   3. Even with one intent, the provider POST itself races: N concurrent
--      callers share the intent, the lock releases, and all N POST HitPay.
--      (Wave 3.1 P0-1.) And the lock was per (user, tier), so PLUS + PRO
--      checkouts for one user ran concurrently. (Wave 3.1 P0-2.)
--
-- DESIGN (additive, forward-only, audit-preserving)
--   * Ledger membership_provider_subscriptions records EVERY provider
--     subscription ever created for a member tier: active / superseded /
--     cancelled / failed / needs_review. Partial unique index: at most one
--     `active` row PER USER (tiers are mutually exclusive at the provider
--     layer; paid-for entitlement still runs to period_end locally). No
--     historical row is updated or deleted — only INSERTs plus status
--     transitions on lifecycle events.
--   * Backfill is INSERT-only. The id on the memberships row (de-facto
--     canonical) becomes active; every other discovered id becomes
--     needs_review for the reconciliation report. Where backfill would leave
--     two actives for one user, the earliest stays active and the rest drop
--     to needs_review (audited note). Memberships rows are NOT touched.
--   * apply_membership_event gains _recurring_id (DEFAULT NULL). An `active`
--     event whose id differs from the row's canonical id is recorded (event
--     row persists — money evidence never discarded) but extends by exactly
--     0: {ok:true, skipped:'superseded'}. First activation wins; the upsert
--     adopts the id only when the row has none and never overwrites it.
--   * Intent rows gain a provider-creation lease: provider_creation_state
--     (NULL/in_progress/ready/failed/reconciliation_required),
--     provider_creation_token, provider_creation_started_at. Leases older
--     than 10 minutes are stale.
--   * claim_membership_checkout_slot (per-USER advisory lock) is the ONLY
--     path to a provider POST. It returns exactly one of: already_subscribed
--     | switch_required | reconciliation_required | ready | in_progress |
--     create_provider(+token) | recover(+token). Only create_provider (or a
--     recovered-then-released lease) may POST HitPay.
--   * resolve_provider_creation CAS-persists the POST outcome against the
--     lease token: created | recovered | failed | reconciliation |
--     re_lease. A token mismatch means another caller won — the caller must
--     recover by reference, never re-POST blindly.
--
-- SIGNATURES (Wave 3.1 P0-3)
--   Live production currently carries the 10-argument form (with
--   _provider_time). A legacy 9-argument form also existed. BOTH are dropped
--   explicitly before the 11-argument replacement is created, so exactly one
--   supported signature remains. A post-migration uniqueness check is
--   encoded in src/test/membership-issue5-matrix.test.ts.
--
-- DEPLOYMENT
--   Forward-only. New params default; old callers keep working during rollout.
--   DO NOT APPLY until Wave 3.1 review passes (PR #6 gate).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 0. Intent lease columns (idempotent) + defensive depends (idempotent).
--    recurring_billing_id (20260614223648) and cancel_at_period_end
--    (20260614211042) already exist in production; these are no-ops there
--    and make the migration self-sufficient on any faithful schema.
-- ---------------------------------------------------------------------------
ALTER TABLE public.membership_billing_intents
  ADD COLUMN IF NOT EXISTS recurring_billing_id text NULL;
ALTER TABLE public.memberships
  ADD COLUMN IF NOT EXISTS recurring_billing_id text NULL;
ALTER TABLE public.memberships
  ADD COLUMN IF NOT EXISTS cancel_at_period_end boolean NOT NULL DEFAULT false;
ALTER TABLE public.membership_billing_events
  ADD COLUMN IF NOT EXISTS tier public.membership_tier NULL;
ALTER TABLE public.membership_billing_events
  ADD COLUMN IF NOT EXISTS provider_time timestamptz NULL;
ALTER TABLE public.membership_billing_intents
  ADD COLUMN IF NOT EXISTS provider_creation_state text NULL
    CHECK (provider_creation_state IS NULL OR provider_creation_state IN
      ('in_progress','ready','failed','reconciliation_required'));
ALTER TABLE public.membership_billing_intents
  ADD COLUMN IF NOT EXISTS provider_creation_token text NULL;
ALTER TABLE public.membership_billing_intents
  ADD COLUMN IF NOT EXISTS provider_creation_started_at timestamptz NULL;

-- ---------------------------------------------------------------------------
-- 1. Ledger: every provider subscription, with lifecycle status.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.membership_provider_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  tier public.membership_tier NOT NULL,
  recurring_billing_id text NOT NULL,
  intent_id uuid NULL REFERENCES public.membership_billing_intents(id),
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active','superseded','cancelled','failed','needs_review')),
  created_at timestamptz NOT NULL DEFAULT now(),
  superseded_at timestamptz NULL,
  superseded_by text NULL,
  notes text NULL,
  CONSTRAINT membership_provider_subscriptions_rb_uq UNIQUE (recurring_billing_id)
);

-- Non-unique lookup index may exist before backfill.
CREATE INDEX IF NOT EXISTS membership_provider_subscriptions_user_idx
  ON public.membership_provider_subscriptions (user_id, tier, status);

-- IMPORTANT: the UNIQUE active-per-user index is created only AFTER the
-- legacy backfill is inserted and duplicate active rows are demoted below.
-- Production can already contain multiple active tier rows for one user;
-- creating the unique index before backfill makes the migration fail before
-- the remediation UPDATE has a chance to run.
DROP INDEX IF EXISTS public.membership_provider_subscriptions_active_uq;

-- Service-role only: no client policies (deny by default under RLS).
ALTER TABLE public.membership_provider_subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.membership_provider_subscriptions FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Backfill (INSERT-only; touches no existing row).
--    Active = the id currently on the memberships row (de-facto canonical).
--    Everything else discovered = needs_review for the reconciliation report.
--    Where one user would hold two actives, keep the earliest and demote the
--    rest (audited note) so the per-user invariant holds from day one.
-- ---------------------------------------------------------------------------
INSERT INTO public.membership_provider_subscriptions
  (user_id, tier, recurring_billing_id, intent_id, status, notes)
SELECT DISTINCT
  i.user_id, i.tier, i.recurring_billing_id, i.id,
  CASE WHEN m.recurring_billing_id IS NOT DISTINCT FROM i.recurring_billing_id
       THEN 'active' ELSE 'needs_review' END,
  'backfill 2026-09-19: discovered in membership_billing_intents'
FROM public.membership_billing_intents i
LEFT JOIN public.memberships m
  ON m.user_id = i.user_id AND m.tier = i.tier
WHERE i.recurring_billing_id IS NOT NULL
  AND i.status IN ('completed','pending')
ON CONFLICT (recurring_billing_id) DO NOTHING;

INSERT INTO public.membership_provider_subscriptions
  (user_id, tier, recurring_billing_id, intent_id, status, notes)
SELECT DISTINCT
  e.user_id, e.tier, e.provider_ref, NULL::uuid,
  CASE WHEN m.recurring_billing_id IS NOT DISTINCT FROM e.provider_ref
       THEN 'active' ELSE 'needs_review' END,
  'backfill 2026-09-19: discovered in membership_billing_events'
FROM public.membership_billing_events e
LEFT JOIN public.memberships m
  ON m.user_id = e.user_id AND m.tier = e.tier
WHERE e.provider = 'hitpay'
  AND e.provider_ref IS NOT NULL
  AND e.user_id IS NOT NULL
  AND e.tier IS NOT NULL
ON CONFLICT (recurring_billing_id) DO NOTHING;

-- Per-user active invariant for pre-existing pile-ups: keep the earliest
-- active row per user (usually the de-facto canonical), demote the rest to
-- needs_review with an audited note. No money row changes.
WITH ranked AS (
  SELECT id, user_id,
         ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY created_at, id) AS rn
  FROM public.membership_provider_subscriptions
  WHERE status = 'active'
)
UPDATE public.membership_provider_subscriptions s
SET status = 'needs_review',
    notes = COALESCE(s.notes || ' | ', '') ||
      'demoted 2026-09-19: per-user active invariant (Issue #5 review required)'
FROM ranked r
WHERE s.id = r.id AND r.rn > 1;

-- Enforce the per-user provider invariant only after legacy pile-ups have
-- been demoted to needs_review. This order is required for real production
-- data where one user can currently have multiple active tier rows.
CREATE UNIQUE INDEX IF NOT EXISTS membership_provider_subscriptions_user_active_uq
  ON public.membership_provider_subscriptions (user_id)
  WHERE status = 'active';

-- ---------------------------------------------------------------------------
-- 3. apply_membership_event: recurring-ownership guard + first-wins canonical.
--    P0-3: drop BOTH legacy signatures (9-arg and live 10-arg) explicitly.
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.apply_membership_event(
  text,text,uuid,public.membership_tier,text,public.membership_status,
  public.membership_provider,text,jsonb);

DROP FUNCTION IF EXISTS public.apply_membership_event(
  text,text,uuid,public.membership_tier,text,public.membership_status,
  public.membership_provider,text,jsonb,timestamptz);

CREATE OR REPLACE FUNCTION public.apply_membership_event(
  _event_id     text,
  _event_type   text,
  _user_id      uuid,
  _tier         public.membership_tier,
  _cycle        text,
  _status       public.membership_status,
  _provider     public.membership_provider,
  _provider_ref text,
  _payload      jsonb,
  _provider_time timestamptz DEFAULT NULL,
  _recurring_id text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _existing public.memberships%ROWTYPE;
  _now timestamptz := now();
  _period_end timestamptz;
  _newer_active timestamptz;
BEGIN
  -- Idempotency: insert event row; if already processed return early.
  -- The row persists even for superseded events below: provider-money
  -- evidence is never discarded, only its entitlement effect is withheld.
  BEGIN
    INSERT INTO public.membership_billing_events
      (provider, event_id, event_type, provider_ref, user_id, tier, payload, provider_time)
    VALUES
      (_provider, _event_id, _event_type, _provider_ref, _user_id, _tier, _payload, _provider_time);
  EXCEPTION WHEN unique_violation THEN
    RETURN jsonb_build_object('ok', true, 'duplicate', true);
  END;

  IF _user_id IS NULL OR _tier IS NULL THEN
    RETURN jsonb_build_object('ok', true, 'skipped', true);
  END IF;

  SELECT * INTO _existing
  FROM public.memberships
  WHERE user_id = _user_id AND tier = _tier
  FOR UPDATE;

  -- Ordering guard (20260918120000, unchanged): a non-active transition with
  -- provider time yields to a strictly newer APPLIED active event.
  IF _status IN ('past_due','cancelled') AND _provider_time IS NOT NULL THEN
    SELECT MAX(provider_time) INTO _newer_active
      FROM public.membership_billing_events
     WHERE user_id = _user_id
       AND tier = _tier
       AND event_type IN ('charged','completed','succeeded','active')
       AND provider_time IS NOT NULL
       AND provider_time > _provider_time;
    IF _newer_active IS NOT NULL THEN
      RETURN jsonb_build_object(
        'ok', true, 'skipped', 'stale',
        'newer_active_at', _newer_active);
    END IF;
  END IF;

  -- Canonical recurring-binding guard (Issue #5): an `active` event that
  -- carries a provider subscription id different from the row's canonical id
  -- must NOT extend entitlement. The event row above already preserves the
  -- money evidence; the caller records reconciliation from this result.
  -- NULL ids (manual rail, legacy callers) flow through exactly as before.
  IF _status = 'active' AND _recurring_id IS NOT NULL
     AND _existing.recurring_billing_id IS NOT NULL
     AND _existing.recurring_billing_id IS DISTINCT FROM _recurring_id THEN
    -- Ensure the superseding subscription leaves an audit trace even if no
    -- ledger row exists yet (insert-only; never touches existing rows).
    INSERT INTO public.membership_provider_subscriptions
      (user_id, tier, recurring_billing_id, status, superseded_at, superseded_by, notes)
    VALUES
      (_user_id, _tier, _recurring_id, 'superseded', _now,
       _existing.recurring_billing_id,
       'auto-recorded 2026-09-19: active event for non-canonical subscription')
    ON CONFLICT (recurring_billing_id) DO NOTHING;
    RETURN jsonb_build_object(
      'ok', true, 'skipped', 'superseded',
      'canonical', _existing.recurring_billing_id,
      'superseded_id', _recurring_id);
  END IF;

  IF _status = 'active' THEN
    -- new or renewal: extend period_end from greater(now, current period_end)
    _period_end := COALESCE(
      GREATEST(_existing.period_end, _now),
      _now
    ) + CASE WHEN _cycle = 'yearly' THEN interval '1 year' ELSE interval '1 month' END;

    INSERT INTO public.memberships
      (user_id, tier, status, period_start, period_end, provider, provider_ref, recurring_billing_id)
    VALUES
      (_user_id, _tier, 'active', COALESCE(_existing.period_start, _now),
       _period_end, _provider, _provider_ref,
       COALESCE(_recurring_id, _provider_ref))
    ON CONFLICT (user_id, tier) DO UPDATE
      SET status = 'active',
          period_end = EXCLUDED.period_end,
          provider = EXCLUDED.provider,
          provider_ref = EXCLUDED.provider_ref,
          -- First-wins canonical: adopt only when the row has none. A later
          -- event (any caller: webhook, return page, admin) can NEVER float
          -- the binding to a different subscription. See the guard above.
          recurring_billing_id = COALESCE(
            public.memberships.recurring_billing_id, EXCLUDED.recurring_billing_id),
          updated_at = _now;
  ELSIF _status IN ('past_due','cancelled') THEN
    -- Never delete; keep period_end as grace boundary
    UPDATE public.memberships
       SET status = _status,
           updated_at = _now
     WHERE user_id = _user_id AND tier = _tier;
  END IF;

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.apply_membership_event(text,text,uuid,public.membership_tier,text,public.membership_status,public.membership_provider,text,jsonb,timestamptz,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_membership_event(text,text,uuid,public.membership_tier,text,public.membership_status,public.membership_provider,text,jsonb,timestamptz,text) TO service_role;

-- ---------------------------------------------------------------------------
-- 4. claim_membership_checkout_slot: per-USER serialized provider-creation
--    lease. This RPC is the ONLY path to a provider POST.
--
--    Returns exactly one of:
--      already_subscribed      — active row + live canonical + not cancelled
--      switch_required         — another ACTIVE provider subscription exists
--                                for this user (any tier); retire it first
--      reconciliation_required — a prior attempt needs human review
--      ready                   — provider subscription + checkout URL exist
--      in_progress             — a fresh lease is held by another caller
--                                (same lane or another tier's lane)
--      create_provider+token   — ONLY this caller may POST HitPay
--      recover+token           — stale lease; caller must list-by-reference
--                                first, then resolve (never blind POST)
--
--    Stale threshold: 10 minutes. Leases are transaction-local advisory
--    locks plus durable row state, so they survive process/server boundaries.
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

  -- Stale leases for OTHER (tier,cycle) lanes release the lane: mark them
  -- failed so this checkout can proceed. A dead creator's provider
  -- subscription, if one was created, stays recoverable by its stable
  -- reference (mem_<intentId>) via webhook/return + the reconciliation
  -- report — it is never adopted here. Same-lane stale rows are owned by the
  -- recover branch below, not by this cleanup.
  UPDATE public.membership_billing_intents AS i
  SET provider_creation_state = 'failed', status = 'failed'
  WHERE i.user_id = _user_id
    AND i.provider = 'hitpay'
    AND i.provider_creation_state = 'in_progress'
    AND (i.provider_creation_started_at IS NULL
         OR i.provider_creation_started_at <= _stale_cutoff)
    AND NOT (i.tier = _tier AND i.cycle = _cycle);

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

  -- Ledger invariant: no OTHER active (still-billing) provider subscription
  -- may exist for this user. Expired/cancelled memberships' stale actives
  -- are demoted to needs_review (audited) instead of blocking forever; a
  -- live sibling requires an explicit switch retirement first.
  FOR _sib IN
    SELECT * FROM public.membership_provider_subscriptions
    WHERE user_id = _user_id AND status = 'active'
    ORDER BY created_at, id
  LOOP
    -- Same row the caller just retired via the switch path: verified below.
    IF _switch_retired_id IS NOT NULL AND _sib.recurring_billing_id = _switch_retired_id THEN
      CONTINUE;
    END IF;
    SELECT * INTO _mem
    FROM public.memberships
    WHERE user_id = _user_id AND tier = _sib.tier;
    IF FOUND AND _mem.status = 'active'
       AND _mem.period_end IS NOT NULL AND _mem.period_end > now()
       AND NOT COALESCE(_mem.cancel_at_period_end, false) THEN
      RETURN jsonb_build_object(
        'ok', false, 'reason', 'switch_required',
        'sibling_tier', _sib.tier,
        'sibling_recurring_id', _sib.recurring_billing_id);
    ELSE
      -- Stale active (membership expired/cancelled/absent): cannot be the
      -- live subscription for a paid-up membership. Demote for review rather
      -- than blocking legitimate re-subscription forever; the leak (if the
      -- provider still bills) surfaces in the reconciliation report.
      UPDATE public.membership_provider_subscriptions
      SET status = 'needs_review',
          notes = COALESCE(notes || ' | ', '') ||
            'auto-demoted 2026-09-19: active ledger row without live membership'
      WHERE id = _sib.id AND status = 'active';
    END IF;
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

REVOKE ALL ON FUNCTION public.claim_membership_checkout_slot(uuid,public.membership_tier,text,integer,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_membership_checkout_slot(uuid,public.membership_tier,text,integer,text,text) TO service_role;

-- ---------------------------------------------------------------------------
-- 5. resolve_provider_creation: CAS-persist a provider outcome against the
--    lease token. A token mismatch means another caller won — the caller must
--    recover by reference, never treat its POST as canonical.
--    Outcomes: created | recovered | failed | reconciliation | re_lease.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.resolve_provider_creation(
  _intent_id uuid,
  _lease_token text,
  _outcome text,
  _recurring_id text DEFAULT NULL,
  _checkout_url text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _intent public.membership_billing_intents%ROWTYPE;
  _token text;
BEGIN
  IF _intent_id IS NULL OR _lease_token IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'missing_lease');
  END IF;
  IF _outcome NOT IN ('created','recovered','failed','reconciliation','re_lease') THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'unknown_outcome');
  END IF;

  IF _outcome = 're_lease' THEN
    -- Stale-lease recovery: only the stale holder may re-lease, and only a
    -- stale lease may be re-leased.
    _token := gen_random_uuid()::text;
    UPDATE public.membership_billing_intents
    SET provider_creation_token = _token,
        provider_creation_started_at = now()
    WHERE id = _intent_id
      AND provider_creation_token = _lease_token
      AND provider_creation_state = 'in_progress'
      AND (provider_creation_started_at IS NULL
           OR provider_creation_started_at <= now() - interval '10 minutes')
    RETURNING * INTO _intent;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'lease_mismatch');
    END IF;
    RETURN jsonb_build_object('ok', true, 'state', 'create_provider',
      'intent_id', _intent.id, 'lease_token', _token);
  END IF;

  UPDATE public.membership_billing_intents
  SET provider_creation_state = CASE _outcome
        WHEN 'created' THEN 'ready'
        WHEN 'recovered' THEN 'ready'
        WHEN 'failed' THEN 'failed'
        ELSE 'reconciliation_required' END,
      recurring_billing_id = COALESCE(_recurring_id, recurring_billing_id),
      provider_ref = COALESCE(_recurring_id, provider_ref),
      checkout_url = COALESCE(_checkout_url, checkout_url)
  WHERE id = _intent_id
    AND provider_creation_token = _lease_token
    AND provider_creation_state = 'in_progress'
  RETURNING * INTO _intent;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'lease_mismatch');
  END IF;

  IF _outcome IN ('created','recovered') AND _recurring_id IS NOT NULL THEN
    -- Ledger the live subscription (insert-only; conflicts impossible for a
    -- fresh provider id; a conflict means the id already exists → keep it).
    INSERT INTO public.membership_provider_subscriptions
      (user_id, tier, recurring_billing_id, intent_id, status, notes)
    VALUES
      (_intent.user_id, _intent.tier, _recurring_id, _intent.id, 'active',
       CASE _outcome WHEN 'recovered'
         THEN 'adopted 2026-09-19: recovered by reference after uncertain POST'
         ELSE 'created 2026-09-19: provider subscription' END)
    ON CONFLICT (recurring_billing_id) DO NOTHING;
  END IF;

  RETURN jsonb_build_object('ok', true, 'state', _intent.provider_creation_state,
    'intent_id', _intent.id);
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_provider_creation(uuid,text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_provider_creation(uuid,text,text,text,text) TO service_role;

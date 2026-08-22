-- Golden Session tier bonus — ILWIR+ / Pro / Elite attendees earn 1.5× XP on
-- golden sessions.
--
-- Design (grounded in the live XP machinery):
--   * The base +60 'golden_session' award (golden-session-award hook) is left
--     UNTOUCHED. This adds a SEPARATE +50% bonus for members only, so total =
--     1.5× for plus/pro/elite, and exactly the base for free hosts.
--   * Idempotent: awarded with a distinct reason 'golden_tier_bonus' so the
--     UNIQUE xp_events_dedupe_idx (user_id, reason, ref_type, ref_id) makes a
--     re-run a no-op — the daily hook's 14-day look-back never double-pays.
--   * Kept OUT of the store-boost multiplier (xp_events_apply_boost), mirroring
--     the existing golden_session / boost_bonus exclusions, so a purchased store
--     boost can never compound the membership golden bonus.
--
-- NOTE: applying this migration is OWNER-GATED. Until it is applied to prod the
-- golden bonus does not pay out, so keep any "Coming soon" perk markers as-is.

-- 1) New xp_reason enum value for the membership golden bonus.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'xp_reason') THEN
    ALTER TYPE public.xp_reason ADD VALUE IF NOT EXISTS 'golden_tier_bonus';
  END IF;
END $$;

-- 2) Recreate xp_events_apply_boost with 'golden_tier_bonus' added to the
--    no-double-boost guard. Body is otherwise identical to migration
--    20260708195642 — only the first IF gains one OR clause.
CREATE OR REPLACE FUNCTION public.xp_events_apply_boost()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_mult numeric;
  v_bonus integer;
BEGIN
  -- Recursion guard + never double-boost golden bonuses (base or tier).
  IF NEW.reason::text = 'boost_bonus'
     OR NEW.reason::text = 'golden_session'
     OR NEW.reason::text = 'golden_tier_bonus' THEN
    RETURN NEW;
  END IF;

  IF NEW.amount IS NULL OR NEW.amount <= 0 THEN
    RETURN NEW;
  END IF;

  SELECT multiplier INTO v_mult
  FROM public.xp_boosts
  WHERE user_id = NEW.user_id AND expires_at > now()
  ORDER BY multiplier DESC
  LIMIT 1;

  IF v_mult IS NULL OR v_mult <= 1 THEN
    RETURN NEW;
  END IF;

  v_bonus := floor(NEW.amount * (v_mult - 1))::int;
  IF v_bonus <= 0 THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.xp_events (user_id, amount, reason, ref_type, ref_id, metadata, category)
  VALUES (
    NEW.user_id,
    v_bonus,
    'boost_bonus'::text::xp_reason,
    'xp_event',
    NEW.id,
    jsonb_build_object('multiplier', v_mult, 'source_reason', NEW.reason::text),
    NEW.category
  );
  RETURN NEW;
EXCEPTION WHEN undefined_object OR invalid_text_representation THEN
  BEGIN
    EXECUTE 'ALTER TYPE public.xp_reason ADD VALUE IF NOT EXISTS ''boost_bonus''';
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
  RETURN NEW;
END;
$$;

-- 3) Idempotent tier-bonus awarder. Awards floor(base * 0.5) to plus/pro/elite
--    members only (1.5× total). Free members and unknown tiers get nothing.
CREATE OR REPLACE FUNCTION public.award_golden_session_tier_bonus(
  _user_id uuid, _session_id uuid, _base int DEFAULT 60
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_tier public.membership_tier;
  v_bonus int;
BEGIN
  IF _user_id IS NULL OR _session_id IS NULL OR _base <= 0 THEN
    RETURN;
  END IF;

  v_tier := public.get_active_membership_tier(_user_id);
  IF v_tier IS NULL OR v_tier = 'free' THEN
    RETURN; -- members only
  END IF;

  v_bonus := floor(_base * 0.5)::int; -- base + 50% = 1.5×
  IF v_bonus <= 0 THEN
    RETURN;
  END IF;

  -- Idempotent via xp_events_dedupe_idx (distinct reason for this session).
  PERFORM public.award_xp(
    _user_id,
    v_bonus,
    'golden_tier_bonus'::text::public.xp_reason,
    'session',
    _session_id,
    jsonb_build_object('tier', v_tier, 'base', _base)
  );
END $$;

GRANT EXECUTE ON FUNCTION public.award_golden_session_tier_bonus(uuid, uuid, int)
  TO service_role;

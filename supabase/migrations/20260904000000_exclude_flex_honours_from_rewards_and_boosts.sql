-- Q1 Cutover (FR-E76 / T041 + T163): Isolate Honours points from reward currency and store boosts.
--
-- Invariants:
--   1. Honours (flex_honours) represents peer recognition, NOT monetary reward currency.
--   2. Inserting an xp_events row with reason = 'flex_honours' must NEVER mint
--      reward_points_ledger rows (excluded from public.xp_to_reward_points).
--   3. Inserting an xp_events row with reason = 'flex_honours' must NEVER trigger
--      a companion boost_bonus row in public.xp_events (excluded from public.xp_events_apply_boost).
--   4. Non-retroactive: NO DELETE, NO debit, NO balance rewrite of historical rows.
--      Only new events after migration application are guarded.

-- 1) Recreate public.xp_to_reward_points() with flex_honours exclusion guard
CREATE OR REPLACE FUNCTION public.xp_to_reward_points()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE _pts int;
BEGIN
  -- Honours points must never mint reward currency (Q1 cutover)
  IF NEW.reason::text = 'flex_honours' THEN
    RETURN NEW;
  END IF;

  _pts := GREATEST(1, (NEW.amount * 10) / 100);
  IF NEW.amount > 0 THEN
    INSERT INTO public.reward_points_ledger(user_id, delta, source, ref_type, ref_id, metadata)
    VALUES (NEW.user_id, _pts, 'xp_event', NEW.ref_type, NEW.ref_id, jsonb_build_object('xp', NEW.amount, 'reason', NEW.reason));
  END IF;
  RETURN NEW;
END $$;

-- 2) Recreate public.xp_events_apply_boost() with flex_honours exclusion guard
CREATE OR REPLACE FUNCTION public.xp_events_apply_boost()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_mult numeric;
  v_bonus integer;
BEGIN
  -- Recursion guard + never double-boost golden bonuses or flex_honours (Q1 cutover)
  IF NEW.reason::text = 'boost_bonus'
     OR NEW.reason::text = 'golden_session'
     OR NEW.reason::text = 'golden_tier_bonus'
     OR NEW.reason::text = 'flex_honours' THEN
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

-- Pre-launch hardening (Phase D follow-up, 2026-10-05).
-- F-010 (P0)  live ACL drift: SECURITY DEFINER functions with no caller check
--             were EXECUTE-able by PUBLIC/anon/authenticated. Every app call
--             site uses the service-role client (verified by grep), and every
--             DB-internal caller is SECURITY DEFINER owned by postgres, so
--             revoking client EXECUTE breaks nothing.
-- F-009 (P1)  guard_flex_player_rating blocked the Glicko update that runs
--             inside flex_apply_confirmed_result when a PLAYER confirms
--             (auth.uid() survives SECURITY DEFINER) -> no result could ever
--             be confirmed.
-- F-011 (P1)  notification_history unique index was PARTIAL, so the app's
--             upsert onConflict(user_id,dedupe_key) was rejected and every
--             dedupe-keyed notification was dropped.
-- F-008 (P1)  re-clicking the SAME membership tier cancelled the customer's
--             own active plan (switch path ignored the tier).
-- F-014 (P2)  anti-grind cap counted confirmed results only.
-- Idempotent: safe to run twice.

SET lock_timeout = '8s';

-- ---------------------------------------------------------------------------
-- F-010: revoke client EXECUTE on internal SECURITY DEFINER functions.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  _fn regprocedure;
  _names text[] := ARRAY[
    '_wishlist_alerts_notify','award_golden_session_tier_bonus',
    'claim_season_close_job','enqueue_season_close_job',
    'grant_monthly_membership_boosts','record_honours',
    'create_order_refund_reversal','create_registration_refund_reversal',
    'expire_club_memberships','expire_stale_billing_intents',
    'fanout_club_competition_published','fcm_registration_alert',
    'flex_apply_confirmed_result','get_cron_secret',
    'post_order_support_message','process_membership_grace',
    'promote_next_waitlist_player','prune_client_error_occurrences',
    'prune_personal_motivation_errors','record_error_ingest_drop',
    'refresh_achievement_rarity','refresh_leaderboards',
    'send_club_renewal_reminders','sync_profile_display_tier',
    'verify_error_pipeline','diagnostics_table_grants',
    'audit_zero_policy_tables','refresh_store_best_sellers',
    'claim_membership_checkout_slot'
  ];
BEGIN
  FOR _fn IN
    SELECT p.oid::regprocedure
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.proname = ANY (_names)
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', _fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', _fn);
  END LOOP;
END $$;

-- Stop future functions from being executable by PUBLIC by default.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- F-009: let the rating system through the player-rating guard.
-- flex_apply_confirmed_result sets a transaction-local flag; a player's own
-- direct UPDATE never has it (clients cannot call set_config inside our
-- function, and the flag is reset at the end of the apply).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_flex_player_rating()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _privileged boolean;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  -- Rating system (flex_apply_confirmed_result) — only ratings may move.
  IF TG_OP = 'UPDATE'
     AND COALESCE(current_setting('ilwir.flex_rating_apply', true), '') = 'on'
     AND NEW.division_id IS NOT DISTINCT FROM OLD.division_id
     AND NEW.status IS NOT DISTINCT FROM OLD.status
     AND NEW.season_id IS NOT DISTINCT FROM OLD.season_id
     AND NEW.user_id IS NOT DISTINCT FROM OLD.user_id THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.league_seasons s
    JOIN public.leagues l ON l.id = s.league_id
    WHERE s.id = NEW.season_id
      AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::app_role))
  ) INTO _privileged;

  IF _privileged THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.rating := 1500;
    NEW.rating_deviation := 350;
    RETURN NEW;
  END IF;

  IF NEW.rating IS DISTINCT FROM OLD.rating
     OR NEW.rating_deviation IS DISTINCT FROM OLD.rating_deviation THEN
    RAISE EXCEPTION 'Only organizers or the rating system can change player ratings';
  END IF;

  IF NEW.division_id IS DISTINCT FROM OLD.division_id THEN
    RAISE EXCEPTION 'Only organizers can move a player between divisions';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'Only organizers can change a player''s season status';
  END IF;

  IF NEW.season_id IS DISTINCT FROM OLD.season_id
     OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Season and player identity are immutable';
  END IF;

  IF NEW.representation_status IS DISTINCT FROM OLD.representation_status
     AND NEW.club_id IS NOT DISTINCT FROM OLD.club_id THEN
    RAISE EXCEPTION 'Only organizers can change club representation status';
  END IF;

  RETURN NEW;
END;
$function$;

-- The confirm triggers raise the flag around the apply call only.
CREATE OR REPLACE FUNCTION public.trg_flex_on_confirm_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.status IN ('confirmed','auto_confirmed') THEN
    PERFORM set_config('ilwir.flex_rating_apply', 'on', true);
    PERFORM public.flex_apply_confirmed_result(NEW.id);
    PERFORM set_config('ilwir.flex_rating_apply', '', true);
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.trg_flex_on_confirm_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.status IN ('confirmed','auto_confirmed')
     AND OLD.status IS DISTINCT FROM NEW.status THEN
    PERFORM set_config('ilwir.flex_rating_apply', 'on', true);
    PERFORM public.flex_apply_confirmed_result(NEW.id);
    PERFORM set_config('ilwir.flex_rating_apply', '', true);
  END IF;
  RETURN NEW;
END $function$;

-- ---------------------------------------------------------------------------
-- F-014: anti-grind cap counts every live (non-void) match between the pair,
-- not only confirmed ones, so unlimited proposals are impossible.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.trg_flex_matches_anti_grind()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  is_doubles boolean;
  cap int;
  existing_count int;
  league_format text;
BEGIN
  SELECT l.format INTO league_format
    FROM public.league_seasons s JOIN public.leagues l ON l.id = s.league_id
    WHERE s.id = NEW.season_id;

  is_doubles := (league_format = 'flex_doubles');
  cap := CASE WHEN is_doubles THEN 4 ELSE 2 END;

  SELECT count(*) INTO existing_count
    FROM public.flex_matches fm
    WHERE fm.season_id = NEW.season_id
      AND fm.status <> 'void'
      AND (
        (fm.side_a_player_id = NEW.side_a_player_id AND fm.side_b_player_id = NEW.side_b_player_id)
        OR (fm.side_a_player_id = NEW.side_b_player_id AND fm.side_b_player_id = NEW.side_a_player_id)
      );

  IF existing_count >= cap THEN
    RAISE EXCEPTION 'flex anti-grinding cap reached (% matches between these players this season)', existing_count
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END $function$;

-- ---------------------------------------------------------------------------
-- F-011: non-partial unique index so PostgREST upsert onConflict works.
-- NULL dedupe keys never conflict in a btree unique index, so behaviour for
-- rows without a key is unchanged. Live had 0 duplicate (user,key) pairs.
-- ---------------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS notification_history_user_dedupe_full_uidx
  ON public.notification_history (user_id, dedupe_key);
DROP INDEX IF EXISTS public.notification_history_user_dedupe_uidx;

-- ---------------------------------------------------------------------------
-- F-008: same tier + same cycle re-click must REUSE the customer's own unpaid
-- checkout, never route it into the switch path (which cancels the plan at
-- HitPay and hands back a dead URL). Only the sibling loop changes.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_membership_checkout_slot(_user_id uuid, _tier membership_tier, _cycle text, _amount_cents integer, _currency text, _switch_retired_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  PERFORM pg_advisory_xact_lock(hashtext(_user_id::text));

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

  UPDATE public.membership_billing_intents AS i
  SET provider_creation_state = 'failed', status = 'failed'
  WHERE i.user_id = _user_id
    AND i.provider = 'hitpay'
    AND i.provider_creation_state = 'in_progress'
    AND (i.provider_creation_started_at IS NULL
         OR i.provider_creation_started_at <= _stale_cutoff)
    AND NOT (i.tier = _tier AND i.cycle = _cycle)
    AND COALESCE(i.provider_outcome_proven_absent, false) = true;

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

  FOR _sib IN
    SELECT * FROM public.membership_provider_subscriptions
    WHERE user_id = _user_id AND status = 'active'
    ORDER BY created_at, id
  LOOP
    IF _switch_retired_id IS NOT NULL AND _sib.recurring_billing_id = _switch_retired_id THEN
      CONTINUE;
    END IF;
    -- F-008: the customer's OWN unpaid checkout for this exact tier+cycle is
    -- not a sibling to retire; the ready-intent branch below reuses its URL.
    IF _sib.tier = _tier AND EXISTS (
         SELECT 1 FROM public.membership_billing_intents bi
         WHERE bi.id = _sib.intent_id
           AND bi.user_id = _user_id
           AND bi.cycle = _cycle
           AND bi.status NOT IN ('completed','abandoned','cancelled','failed')
       ) THEN
      CONTINUE;
    END IF;
    RETURN jsonb_build_object(
      'ok', false, 'reason', 'switch_required',
      'sibling_tier', _sib.tier,
      'sibling_recurring_id', _sib.recurring_billing_id);
  END LOOP;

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
$function$;

-- CREATE OR REPLACE keeps existing ACLs; re-assert the F-010 revoke.
REVOKE EXECUTE ON FUNCTION public.claim_membership_checkout_slot(uuid, membership_tier, text, integer, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_membership_checkout_slot(uuid, membership_tier, text, integer, text, text) TO service_role;

-- ---------------------------------------------------------------------------
-- F-009b: second confirm blocker, hidden behind F-009. The Honours award
-- subqueries referenced `s` with no FROM and were mis-parenthesised
-- (`(SELECT COALESCE(SUM(..)), 0)` = two columns) → "column s does not exist"
-- on EVERY confirm. Body otherwise unchanged.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.confirm_flex_match_result(p_result_id uuid, p_confirm boolean, p_dispute_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  r public.flex_match_results%ROWTYPE;
  m public.flex_matches%ROWTYPE;
  v_opponent uuid;
  v_organizer uuid;
  v_winner_user uuid;
  v_loser_user uuid;
  v_stb_won_by_loser boolean := false;
  v_league uuid;
  v_winner_games int := 0;
  v_loser_games int := 0;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_result_id IS NULL OR p_confirm IS NULL THEN
    RAISE EXCEPTION 'invalid_arguments' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO r FROM public.flex_match_results WHERE id = p_result_id FOR UPDATE;
  IF r.id IS NULL THEN
    RAISE EXCEPTION 'result_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF r.status <> 'pending_confirm' THEN
    RAISE EXCEPTION 'result_not_pending' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO m FROM public.flex_matches WHERE id = r.match_id;
  IF m.id IS NULL THEN
    RAISE EXCEPTION 'match_not_found' USING ERRCODE = 'P0002';
  END IF;

  SELECT p.user_id INTO v_opponent
  FROM public.flex_players p
  WHERE p.id IN (m.side_a_player_id, m.side_b_player_id, m.partner_a_id, m.partner_b_id)
    AND p.user_id = v_actor
  LIMIT 1;
  IF v_opponent IS NULL THEN
    RAISE EXCEPTION 'caller_not_participant' USING ERRCODE = '42501';
  END IF;
  IF r.reported_by = v_actor THEN
    RAISE EXCEPTION 'self_confirmation_forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT s.league_id INTO v_league
  FROM public.league_seasons s
  WHERE s.id = m.season_id;

  SELECT p.user_id INTO v_winner_user
  FROM public.flex_players p
  WHERE p.id = CASE WHEN r.winner_side = 'a' THEN m.side_a_player_id ELSE m.side_b_player_id END;
  SELECT p.user_id INTO v_loser_user
  FROM public.flex_players p
  WHERE p.id = CASE WHEN r.winner_side = 'a' THEN m.side_b_player_id ELSE m.side_a_player_id END;

  v_stb_won_by_loser := EXISTS (
    SELECT 1
    FROM jsonb_array_elements(r.sets) s
    WHERE COALESCE((s->>'super_tiebreak')::boolean, false)
      AND (
        CASE WHEN r.winner_side = 'a'
          THEN COALESCE((s->>'b')::int, 0) > COALESCE((s->>'a')::int, 0)
          ELSE COALESCE((s->>'a')::int, 0) > COALESCE((s->>'b')::int, 0)
        END
      )
  );

  SELECT
    COALESCE(SUM(CASE WHEN r.winner_side = 'a' THEN COALESCE((s->>'a')::int, 0) ELSE COALESCE((s->>'b')::int, 0) END), 0)::int,
    COALESCE(SUM(CASE WHEN r.winner_side = 'a' THEN COALESCE((s->>'b')::int, 0) ELSE COALESCE((s->>'a')::int, 0) END), 0)::int
  INTO v_winner_games, v_loser_games
  FROM jsonb_array_elements(COALESCE(r.sets, '[]'::jsonb)) s;

  IF p_confirm THEN
    -- The status flip fires trg_flex_on_confirm_update → flex_apply_confirmed_result
    -- (standings + Glicko-2) in the same transaction.
    UPDATE public.flex_match_results
       SET status = 'confirmed',
           confirmed_by = v_actor,
           confirmed_at = now()
     WHERE id = p_result_id;

    -- Honours (Win=5, Super-tie-break loss=3, Loss=0, +1 per game won).
    PERFORM public.award_xp(
      v_winner_user, 5 + v_winner_games,
      'flex_honours', 'flex_match_result', p_result_id,
      jsonb_build_object('outcome','win','winner_side',r.winner_side)
    );
    PERFORM public.award_xp(
      v_loser_user, CASE WHEN v_stb_won_by_loser THEN 3 ELSE 0 END + v_loser_games,
      'flex_honours', 'flex_match_result', p_result_id,
      jsonb_build_object('outcome', CASE WHEN v_stb_won_by_loser THEN 'stb_loss' ELSE 'loss' END)
    );

    INSERT INTO public.notifications (user_id, type, title, body, link)
    VALUES (
      r.reported_by,
      'flex_match_confirmed',
      'Your match report was confirmed ✅',
      'Standings and ratings have been updated.',
      CASE WHEN v_league IS NULL THEN '/leagues'
           ELSE '/flexmatch/' || v_league::text || '/' || r.match_id::text END
    );

    RETURN jsonb_build_object('ok', true, 'status', 'confirmed');
  ELSE
    IF p_dispute_note IS NULL OR length(trim(p_dispute_note)) < 2 THEN
      RAISE EXCEPTION 'dispute_note_required' USING ERRCODE = '22023';
    END IF;

    UPDATE public.flex_match_results
       SET status = 'disputed',
           dispute_note = left(trim(p_dispute_note), 1000)
     WHERE id = p_result_id;

    UPDATE public.flex_matches
       SET status = 'disputed'
     WHERE id = r.match_id;

    SELECT l.organizer_id INTO v_organizer
    FROM public.league_seasons s
    JOIN public.leagues l ON l.id = s.league_id
    WHERE s.id = m.season_id;

    IF v_organizer IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, type, title, body, link)
      VALUES (
        v_organizer,
        'flex_match_disputed',
        'Flex match disputed ⚠',
        'A reported result was disputed by the opponent. Your review is needed.',
        CASE WHEN v_league IS NULL THEN '/leagues'
             ELSE '/leagues/' || v_league::text || '/console?tab=disputes' END
      );
    END IF;

    RETURN jsonb_build_object('ok', true, 'status', 'disputed');
  END IF;
END;
$function$;

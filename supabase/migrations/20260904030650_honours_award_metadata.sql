-- Migration: 20260904030600_honours_award_metadata.sql
-- Description: Adds match_id, result_id, and actor to Honours award metadata in confirm_flex_match_result.
-- Spec: specs/004-ilwir-experience-expansion/tasks.md (T164a)
-- UNVERIFIED: Prepared for owner execution; not directly applied to production.

CREATE OR REPLACE FUNCTION public.confirm_flex_match_result(
  p_result_id uuid,
  p_confirm boolean,
  p_dispute_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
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

  -- Only rows still awaiting confirmation are actionable.
  IF r.status <> 'pending_confirm' THEN
    RAISE EXCEPTION 'result_not_pending' USING ERRCODE = 'P0001';
  END IF;

  -- Caller must be the OPPONENT: a participant of the match who is not the
  -- submitter. Self-confirmation is forbidden outright.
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

  -- Deep links are keyed by LEAGUE, not season: the app routes are
  -- /flexmatch/$leagueId/$matchId and /leagues/$leagueId. A flex match only
  -- carries season_id, which is why both links this function wrote pointed at
  -- paths that do not exist.
  SELECT s.league_id INTO v_league
  FROM public.league_seasons s
  WHERE s.id = m.season_id;

  -- Resolve winner/loser user ids for Honours awarding.
  SELECT p.user_id INTO v_winner_user
  FROM public.flex_players p
  WHERE p.id = CASE WHEN r.winner_side = 'a' THEN m.side_a_player_id ELSE m.side_b_player_id END;
  SELECT p.user_id INTO v_loser_user
  FROM public.flex_players p
  WHERE p.id = CASE WHEN r.winner_side = 'a' THEN m.side_b_player_id ELSE m.side_a_player_id END;

  -- Did the LOSER win a super tie-break set? (sets entries carry optional stb flag)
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

  IF p_confirm THEN
    -- ---------------------------------------------------------------
    -- CONFIRM path.
    -- The status flip fires trg_flex_on_confirm_update which runs
    -- flex_apply_confirmed_result (standings + Glicko-2) in the same
    -- transaction — ratings can never diverge from confirmation truth.
    -- ---------------------------------------------------------------
    UPDATE public.flex_match_results
       SET status = 'confirmed',
           confirmed_by = v_actor,
           confirmed_at = now()
     WHERE id = p_result_id;

    -- Honours points (Win=5, Super-tie-break loss=3, Loss=0, Game bonus=1/game won).
    -- Idempotent per (user, reason, ref_type, ref_id) via xp_events_dedupe_idx.
    -- T164a: Enriched with match_id, result_id, and actor metadata.
    PERFORM public.award_xp(
      v_winner_user,
      5 + (SELECT COALESCE(SUM(
            CASE WHEN r.winner_side='a' THEN COALESCE((s->>'a')::int,0) ELSE COALESCE((s->>'b')::int,0) END
          )), 0)::int,
      'flex_honours', 'flex_match_result', p_result_id,
      jsonb_build_object(
        'outcome', 'win',
        'winner_side', r.winner_side,
        'match_id', r.match_id,
        'result_id', p_result_id,
        'actor', v_actor
      )
    );
    PERFORM public.award_xp(
      v_loser_user,
      CASE WHEN v_stb_won_by_loser THEN 3 ELSE 0 END
        + (SELECT COALESCE(SUM(
            CASE WHEN r.winner_side='a' THEN COALESCE((s->>'b')::int,0) ELSE COALESCE((s->>'a')::int,0) END
          )), 0)::int,
      'flex_honours', 'flex_match_result', p_result_id,
      jsonb_build_object(
        'outcome', CASE WHEN v_stb_won_by_loser THEN 'stb_loss' ELSE 'loss' END,
        'match_id', r.match_id,
        'result_id', p_result_id,
        'actor', v_actor
      )
    );

    -- Notify the submitter that their report was confirmed.
    -- App route: /flexmatch/$leagueId/$matchId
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
    -- ---------------------------------------------------------------
    -- DISPUTE path: requires a note, alerts the league organizer.
    -- ---------------------------------------------------------------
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
$$;

REVOKE ALL ON FUNCTION public.confirm_flex_match_result(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_flex_match_result(uuid, boolean, text) TO authenticated;

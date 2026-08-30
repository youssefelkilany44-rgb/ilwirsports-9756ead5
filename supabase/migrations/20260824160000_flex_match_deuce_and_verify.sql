-- =============================================================================
-- 20260824160000 — Flex match verification: deuce scoring + opponent-confirm RPC
-- =============================================================================
-- Extends flex_match_results with the deuce/super-tiebreak scoring surface and
-- adds a single SECURITY DEFINER RPC that closes the confirm/dispute loop:
--
--   confirm_flex_match_result(p_result_id, p_confirm, p_dispute_note)
--
-- The caller MUST be the OPPONENT (a match participant who is NOT the
-- reporter). On confirm: status → 'confirmed', Glicko-2 updates + standings
-- apply atomically via the existing flex_apply_confirmed_result (its UPDATE
-- trigger fires on the status transition), Honours/XP are awarded, and the
-- submitter is notified. On dispute: status → 'disputed' and the league
-- organizer is alerted.
--
-- DEVIATION NOTES (schema truth over directive):
--  * confirmed_by / confirmed_at / dispute_note / status ALREADY exist on
--    flex_match_results (20260618020703) with status CHECK IN
--    ('pending_confirm','confirmed','disputed','auto_confirmed'). We do NOT
--    recreate them; we keep the existing lifecycle vocabulary so every guard
--    trigger (guard_flex_match_result_update), RLS policy, cron auto-confirm,
--    and server function stays valid. 'pending_opponent_confirm' would fork
--    the state machine for zero gain — 'pending_confirm' IS that state.
--  * deuce_format already exists on flex_matches (match-level) AND on
--    flex_sport_config. We add it to RESULTS as an enum snapshot of what was
--    actually played, plus super-tiebreak point columns.
-- =============================================================================

-- 1) Deuce format as a real enum (result-level snapshot).
--
-- Idempotent: the guard in section 4 previously rejected this file at the very
-- end, AFTER these statements had already committed, so a re-run must not trip
-- over its own first attempt.
DO $$
BEGIN
  CREATE TYPE public.flex_deuce_format AS ENUM ('itf_standard', 'three_point', 'sudden_death');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE public.flex_match_results
  ADD COLUMN IF NOT EXISTS result_deuce_format public.flex_deuce_format,
  ADD COLUMN IF NOT EXISTS super_tiebreak_points_a integer,
  ADD COLUMN IF NOT EXISTS super_tiebreak_points_b integer;

-- Super-tiebreak points only make sense as a pair.
DO $$
BEGIN
  ALTER TABLE public.flex_match_results
    ADD CONSTRAINT chk_flex_stb_pair
    CHECK (
      (super_tiebreak_points_a IS NULL AND super_tiebreak_points_b IS NULL)
      OR (super_tiebreak_points_a IS NOT NULL AND super_tiebreak_points_b IS NOT NULL)
    );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- 2) Honours XP reason (idempotent enum extension, repo convention).
ALTER TYPE public.xp_reason ADD VALUE IF NOT EXISTS 'flex_honours';

-- 3) The opponent-verification RPC.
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
    PERFORM public.award_xp(
      v_winner_user,
      5 + (SELECT COALESCE(SUM(
            CASE WHEN r.winner_side='a' THEN COALESCE((s->>'a')::int,0) ELSE COALESCE((s->>'b')::int,0) END
          )), 0)::int,
      'flex_honours', 'flex_match_result', p_result_id,
      jsonb_build_object('outcome','win','winner_side',r.winner_side)
    );
    PERFORM public.award_xp(
      v_loser_user,
      CASE WHEN v_stb_won_by_loser THEN 3 ELSE 0 END
        + (SELECT COALESCE(SUM(
            CASE WHEN r.winner_side='a' THEN COALESCE((s->>'b')::int,0) ELSE COALESCE((s->>'a')::int,0) END
          )), 0)::int,
      'flex_honours', 'flex_match_result', p_result_id,
      jsonb_build_object('outcome', CASE WHEN v_stb_won_by_loser THEN 'stb_loss' ELSE 'loss' END)
    );

    -- Notify the submitter that their report was confirmed.
    INSERT INTO public.notifications (user_id, type, title, body, link)
    VALUES (
      r.reported_by,
      'flex_match_confirmed',
      'Your match report was confirmed ✅',
      'Standings and ratings have been updated.',
      '/flexmatch/' || m.season_id::text || '/' || r.match_id::text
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
        '/leagues/season/' || m.season_id::text
      );
    END IF;

    RETURN jsonb_build_object('ok', true, 'status', 'disputed');
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_flex_match_result(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_flex_match_result(uuid, boolean, text) TO authenticated;

-- 4) Static guard: keep the RPC wired to the existing apply-trigger contract.
--
-- The contract this asserts is "a confirmed result still fires
-- flex_apply_confirmed_result". It originally named ONE trigger,
-- trg_flex_standings_glicko_on_confirm — but migration 20260618020945 had
-- already dropped that trigger by name and split it in two:
--
--   DROP TRIGGER IF EXISTS trg_flex_standings_glicko_on_confirm ...
--   CREATE TRIGGER trg_flex_standings_glicko_on_confirm_update AFTER UPDATE ...
--   CREATE TRIGGER trg_flex_standings_glicko_on_confirm_insert AFTER INSERT ...
--
-- So the guard demanded a trigger that a correctly-migrated database is
-- guaranteed NOT to have, and this file could never apply anywhere. Accept
-- either the pre-split name or its UPDATE successor, which is the one that
-- carries the status-transition path the RPC depends on.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    WHERE c.relname = 'flex_match_results'
      AND t.tgname IN (
        'trg_flex_standings_glicko_on_confirm',
        'trg_flex_standings_glicko_on_confirm_update'
      )
      AND NOT t.tgisinternal
  ) THEN
    RAISE EXCEPTION 'missing_trigger_trg_flex_standings_glicko_on_confirm';
  END IF;
END $$;

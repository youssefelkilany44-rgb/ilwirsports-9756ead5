-- Flex notifications pointed at routes that do not exist.
--
-- confirm_flex_match_result wrote two deep links:
--   confirmed → '/flexmatch/<season_id>/<match_id>'
--   disputed  → '/leagues/season/<season_id>'
--
-- The app routes are '/flexmatch/$leagueId/$matchId' and '/leagues/$leagueId'.
-- The dispute link names a path that has never existed in the route tree, so
-- the organizer's "your review is needed" alert opened not-found. The confirm
-- link put a SEASON id in the LEAGUE slot: the match card still loads (it is
-- keyed by match id) but its back button then goes to '/leagues/<season_id>',
-- which 404s.
--
-- This migration redefines the function to resolve league_seasons.league_id
-- and build both links from it, and rewrites the links already written into
-- notifications / notification_history. Nothing else in the function changes.
--
-- The matching TypeScript fix (nine more sites in
-- src/lib/flex-leagues.functions.ts) ships separately in src/lib/flex-links.ts.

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
  -- /flexmatch/<leagueId>/<matchId> and /leagues/<leagueId>. A flex match only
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

-- CREATE OR REPLACE preserves privileges; re-stated so this file is
-- self-contained if it is ever replayed onto a fresh database.
REVOKE ALL ON FUNCTION public.confirm_flex_match_result(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_flex_match_result(uuid, boolean, text) TO authenticated;


-- ---------------------------------------------------------------------------
-- Backfill: rewrite links already sitting in players' inboxes.
--
-- Each UPDATE matches on the exact dead link shape it is replacing, so a row
-- is touched only when its current link is provably one of the two broken
-- forms. Rows whose season has no league are left alone rather than guessed.
-- ---------------------------------------------------------------------------

-- in-app: confirmed result (season id was in the league slot)
UPDATE public.notifications n
   SET link = '/flexmatch/' || s.league_id::text || '/' || m.id::text
  FROM public.flex_matches m
  JOIN public.league_seasons s ON s.id = m.season_id
 WHERE n.link = '/flexmatch/' || m.season_id::text || '/' || m.id::text
   AND s.league_id IS NOT NULL;

-- in-app: organizer dispute alert (route never existed)
UPDATE public.notifications n
   SET link = '/leagues/' || s.league_id::text || '/console?tab=disputes'
  FROM public.league_seasons s
 WHERE n.link = '/leagues/season/' || s.id::text
   AND s.league_id IS NOT NULL;

-- push history: match-scoped links written by the server functions
UPDATE public.notification_history h
   SET url = '/flexmatch/' || s.league_id::text || '/' || m.id::text
  FROM public.flex_matches m
  JOIN public.league_seasons s ON s.id = m.season_id
 WHERE h.url = '/leagues/season/' || m.season_id::text || '/match/' || m.id::text
   AND s.league_id IS NOT NULL;

-- push history: league-scoped links written by the server functions
UPDATE public.notification_history h
   SET url = '/leagues/' || s.league_id::text
  FROM public.league_seasons s
 WHERE h.url = '/leagues/season/' || s.id::text
   AND s.league_id IS NOT NULL;


-- ===========================================================================
-- Two more notification links that name routes the app does not have.
--
-- Found by checking every path any migration writes against src/routeTree.gen.ts.
-- ===========================================================================

-- 1) "Payout sent" -> '/profile/earnings'. There is no such route; the payout
--    history lives at '/me/organizing/payouts', which is already where the
--    TypeScript payout notifications in src/lib/payouts.functions.ts point.
--    An organizer tapping the notification that their money moved got
--    not-found. Body and behaviour are otherwise unchanged.
CREATE OR REPLACE FUNCTION public.tg_organizer_payout_paid_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'paid' AND (OLD.status IS DISTINCT FROM NEW.status) THEN
    PERFORM public.create_notification(
      NEW.organizer_user_id,
      'payment_transferred',
      'Payout sent',
      'Your payout of ' || (NEW.net_cents/100.0)::text || ' has been transferred',
      '/me/organizing/payouts'
    );
  END IF;
  RETURN NEW;
END $$;

-- 2) "New support message" -> '/admin/support/<threadId>'. '/admin/support' is
--    a route; it has no thread child and reads no thread search param, it
--    selects from its own inbox list. Send admins to the inbox rather than to
--    a path that 404s. Deep-linking a specific thread needs a change to
--    src/routes/admin.support.tsx first; inventing a param the page ignores
--    would be the same bug in a new shape.
CREATE OR REPLACE FUNCTION public.support_after_message()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _owner uuid; _title text; _body text;
BEGIN
  SELECT user_id INTO _owner FROM public.support_threads WHERE id = NEW.thread_id;

  IF NEW.sender_role = 'user' THEN
    UPDATE public.support_threads
      SET last_message_at = NEW.created_at,
          admin_unread_count = admin_unread_count + 1,
          updated_at = now()
      WHERE id = NEW.thread_id;
    -- Notify all admins
    INSERT INTO public.notifications(user_id, type, title, body, link)
    SELECT ur.user_id, 'support_message', 'New support message',
           left(NEW.body, 140), '/admin/support'
      FROM public.user_roles ur
     WHERE ur.role IN ('admin','super_admin','moderator')
       AND ur.user_id <> NEW.sender_id;
  ELSE
    UPDATE public.support_threads
      SET last_message_at = NEW.created_at,
          user_unread_count = user_unread_count + 1,
          updated_at = now()
      WHERE id = NEW.thread_id;
    INSERT INTO public.notifications(user_id, type, title, body, link)
    VALUES (_owner, 'support_reply', 'Support replied',
            left(NEW.body, 140), '/settings/support/contact');
  END IF;
  RETURN NEW;
END $$;

-- Backfill both, anchored on the exact dead value.
UPDATE public.notifications
   SET link = '/me/organizing/payouts'
 WHERE link = '/profile/earnings';

UPDATE public.notifications
   SET link = '/admin/support'
 WHERE type = 'support_message'
   AND link LIKE '/admin/support/%';

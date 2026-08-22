-- flex_match_results integrity: guard UPDATE so a participant cannot tamper
-- with a finalized result.
--
-- Gap (security scan): the "flex_match_results opponent or organizer update"
-- policy lets EITHER match participant UPDATE ANY column of a result row with no
-- status guard (WITH CHECK true) — unlike flex_matches, which has
-- guard_flex_match_update. A losing player could flip a 'confirmed' /
-- 'auto_confirmed' row back to 'disputed', rewrite winner_side/sets after the
-- fact, or spoof reported_by/confirmed_by — corrupting Glicko standings.
--
-- Fix: a BEFORE UPDATE trigger mirroring guard_flex_match_update. It encodes the
-- exact lifecycle the server functions already enforce in app code, now at the
-- DB boundary:
--   * service_role  → unrestricted (auto-confirm cron).
--   * organizer/admin of the match's season → unrestricted (dispute resolution).
--   * a participant  → may ONLY act on a row still 'pending_confirm', may NOT be
--     the reporter (no self-confirm/dispute), and may ONLY move it to
--     'confirmed' or 'disputed' WITHOUT rewriting the reported score
--     (winner_side / sets / match_format stay as reported; a dispute files a
--     counter instead). On confirm, confirmed_by must be the actor.
--   * id / match_id / reported_by / reported_at are immutable for non-service.
--
-- This matches confirmFlexResult, disputeFlexResult, organizerResolveDispute and
-- the auto-confirm hook exactly, so no legitimate flow breaks.

CREATE OR REPLACE FUNCTION public.guard_flex_match_result_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  actor uuid := auth.uid();
  is_manager boolean := false;
  is_participant boolean := false;
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF actor IS NULL THEN
    RAISE EXCEPTION 'flex_result_update_unauthenticated' USING ERRCODE = '42501';
  END IF;

  -- Identifiers / provenance are immutable after the report is filed.
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.match_id IS DISTINCT FROM OLD.match_id
     OR NEW.reported_by IS DISTINCT FROM OLD.reported_by
     OR NEW.reported_at IS DISTINCT FROM OLD.reported_at
  THEN
    RAISE EXCEPTION 'flex_result_protected_fields' USING ERRCODE = '42501';
  END IF;

  -- Organizer / admin of the match's season may resolve disputes freely.
  SELECT EXISTS (
    SELECT 1
    FROM public.flex_matches m
    JOIN public.league_seasons s ON s.id = m.season_id
    JOIN public.leagues l ON l.id = s.league_id
    WHERE m.id = OLD.match_id
      AND (l.organizer_id = actor OR public.has_role(actor, 'admin'::public.app_role))
  ) INTO is_manager;

  IF is_manager THEN
    RETURN NEW;
  END IF;

  -- Otherwise the actor must be a player in this match.
  SELECT EXISTS (
    SELECT 1
    FROM public.flex_matches m
    JOIN public.flex_players p
      ON p.id IN (m.side_a_player_id, m.side_b_player_id, m.partner_a_id, m.partner_b_id)
    WHERE m.id = OLD.match_id AND p.user_id = actor
  ) INTO is_participant;

  IF NOT is_participant THEN
    RAISE EXCEPTION 'flex_result_update_forbidden' USING ERRCODE = '42501';
  END IF;

  -- A participant may only respond to a result still awaiting confirmation, and
  -- never to their own report.
  IF OLD.status <> 'pending_confirm' THEN
    RAISE EXCEPTION 'flex_result_locked' USING ERRCODE = '42501';
  END IF;
  IF OLD.reported_by = actor THEN
    RAISE EXCEPTION 'flex_result_self_action_forbidden' USING ERRCODE = '42501';
  END IF;

  -- The reported score is immutable to the opponent; a dispute files a counter.
  IF NEW.winner_side IS DISTINCT FROM OLD.winner_side
     OR NEW.sets IS DISTINCT FROM OLD.sets
     OR NEW.match_format IS DISTINCT FROM OLD.match_format
  THEN
    RAISE EXCEPTION 'flex_result_score_immutable' USING ERRCODE = '42501';
  END IF;

  IF NEW.status = 'confirmed' THEN
    IF NEW.confirmed_by IS DISTINCT FROM actor THEN
      RAISE EXCEPTION 'flex_result_confirm_actor_mismatch' USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.status = 'disputed' THEN
    IF NEW.confirmed_by IS NOT NULL THEN
      RAISE EXCEPTION 'flex_result_dispute_cannot_confirm' USING ERRCODE = '42501';
    END IF;
  ELSE
    RAISE EXCEPTION 'flex_result_invalid_transition' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_flex_match_result_update ON public.flex_match_results;
CREATE TRIGGER guard_flex_match_result_update
  BEFORE UPDATE ON public.flex_match_results
  FOR EACH ROW EXECUTE FUNCTION public.guard_flex_match_result_update();

REVOKE ALL ON FUNCTION public.guard_flex_match_result_update() FROM PUBLIC;

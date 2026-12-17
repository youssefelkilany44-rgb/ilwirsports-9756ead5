-- ============================================================================
-- Mirror of drizzle/migrations/0017_security_selected_findings_dec17_followup.sql
-- (applied live by the platform 2026-12-17). Live verification:
--   select pg_get_triggerdef(oid) from pg_trigger
--   where tgname = 'league_team_players_require_connection';
--   -> BEFORE INSERT OR UPDATE OF user_id, team_id
--   select position('PAYOUT_RECIPIENT_IMMUTABLE' in
--     pg_get_functiondef('public.forbid_self_paid_payout()'::regprocedure)) > 0;
-- Idempotent: CREATE OR REPLACE functions, DROP TRIGGER IF EXISTS + CREATE.
-- ============================================================================
SET lock_timeout = '8s';

CREATE OR REPLACE FUNCTION public.forbid_self_paid_payout()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.organizer_user_id IS DISTINCT FROM OLD.organizer_user_id THEN
    RAISE EXCEPTION 'PAYOUT_RECIPIENT_IMMUTABLE: a payout cannot be moved to another recipient'
      USING ERRCODE = '42501';
  END IF;
  IF NEW.status::text = 'paid'
     AND (TG_OP = 'INSERT' OR OLD.status::text IS DISTINCT FROM 'paid')
     AND (NEW.organizer_user_id = auth.uid() OR NEW.paid_by = NEW.organizer_user_id) THEN
    RAISE EXCEPTION 'SELF_PAYOUT_FORBIDDEN: a payout must be marked paid by someone other than its recipient'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.enforce_league_roster_connection()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_captain uuid;
  v_actor uuid := auth.uid();
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.user_id = OLD.user_id AND NEW.team_id = OLD.team_id THEN
    RETURN NEW;
  END IF;
  SELECT t.captain_user_id INTO v_captain FROM public.league_teams t WHERE t.id = NEW.team_id;
  IF v_captain IS NULL OR NEW.user_id = v_captain OR NEW.user_id = v_actor THEN
    RETURN NEW;
  END IF;
  IF v_actor IS NOT NULL AND v_actor <> v_captain
     AND (public.has_role(v_actor, 'admin'::public.app_role)
       OR public.is_league_team_organizer(NEW.team_id, v_actor)) THEN
    RETURN NEW;
  END IF;
  IF EXISTS (
       SELECT 1 FROM public.friendships f
        WHERE f.status = 'accepted'::public.friendship_status
          AND ((f.requester_id = v_captain AND f.addressee_id = NEW.user_id)
            OR (f.addressee_id = v_captain AND f.requester_id = NEW.user_id)))
     OR EXISTS (
       SELECT 1 FROM public.club_members a
         JOIN public.club_members b ON b.club_id = a.club_id
        WHERE a.user_id = v_captain AND b.user_id = NEW.user_id) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'roster_player_not_connected: add players who are your friends or clubmates'
    USING ERRCODE = '42501';
END $function$;

DROP TRIGGER IF EXISTS league_team_players_require_connection ON public.league_team_players;
CREATE TRIGGER league_team_players_require_connection
  BEFORE INSERT OR UPDATE OF user_id, team_id ON public.league_team_players
  FOR EACH ROW EXECUTE FUNCTION public.enforce_league_roster_connection();
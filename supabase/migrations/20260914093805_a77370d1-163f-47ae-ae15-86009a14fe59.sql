-- 1) A reporter can never be their own confirmer (defence in depth alongside the guard trigger)
ALTER TABLE public.flex_match_results
  DROP CONSTRAINT IF EXISTS flex_match_results_no_self_confirm;
ALTER TABLE public.flex_match_results
  ADD CONSTRAINT flex_match_results_no_self_confirm
  CHECK (confirmed_by IS NULL OR reported_by IS NULL OR confirmed_by <> reported_by);

-- 2) Players may not self-edit competition-critical columns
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

CREATE OR REPLACE FUNCTION public.guard_flex_player_rating()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.guard_flex_player_rating() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_flex_player_rating ON public.flex_players;
CREATE TRIGGER trg_guard_flex_player_rating
  BEFORE INSERT OR UPDATE ON public.flex_players
  FOR EACH ROW EXECUTE FUNCTION public.guard_flex_player_rating();

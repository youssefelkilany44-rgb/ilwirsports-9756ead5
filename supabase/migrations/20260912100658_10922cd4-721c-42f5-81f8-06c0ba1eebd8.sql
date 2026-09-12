CREATE OR REPLACE FUNCTION public.guard_organizer_application_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RETURN NEW;
  END IF;

  IF OLD.user_id <> auth.uid() THEN
    RAISE EXCEPTION 'Only staff can change another member''s application';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'Only staff can decide an organizer application';
  END IF;

  NEW.user_id       := OLD.user_id;
  NEW.reviewer_id   := OLD.reviewer_id;
  NEW.reviewer_note := OLD.reviewer_note;
  NEW.decided_at    := OLD.decided_at;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_organizer_application_update ON public.organizer_applications;
CREATE TRIGGER trg_guard_organizer_application_update
BEFORE UPDATE ON public.organizer_applications
FOR EACH ROW EXECUTE FUNCTION public.guard_organizer_application_update();

DROP POLICY IF EXISTS "Applicant can withdraw own open app, admin can update any" ON public.organizer_applications;
CREATE POLICY "Applicant can withdraw own open app, admin can update any"
ON public.organizer_applications
FOR UPDATE
USING (
  public.has_role(auth.uid(), 'admin'::public.app_role)
  OR (
    user_id = auth.uid()
    AND status = ANY (ARRAY[
      'pending'::public.organizer_application_status,
      'needs_info'::public.organizer_application_status
    ])
  )
)
WITH CHECK (
  public.has_role(auth.uid(), 'admin'::public.app_role)
  OR (
    user_id = auth.uid()
    AND status = ANY (ARRAY[
      'pending'::public.organizer_application_status,
      'needs_info'::public.organizer_application_status
    ])
  )
);

CREATE OR REPLACE FUNCTION public.guard_flex_player_rating()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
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

  IF NEW.representation_status IS DISTINCT FROM OLD.representation_status
     AND NEW.club_id IS NOT DISTINCT FROM OLD.club_id THEN
    RAISE EXCEPTION 'Only organizers can change club representation status';
  END IF;

  RETURN NEW;
END;
$$;
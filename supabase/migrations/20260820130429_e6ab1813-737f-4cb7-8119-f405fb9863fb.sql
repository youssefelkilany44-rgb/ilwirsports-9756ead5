
-- 1. session_dm_messages: require sender to be host or participant of the session
DROP POLICY IF EXISTS "Users send their own session DMs" ON public.session_dm_messages;
CREATE POLICY "Users send their own session DMs"
  ON public.session_dm_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND (
      public.is_session_host(session_id, auth.uid())
      OR public.is_session_participant(session_id, auth.uid())
    )
    AND (
      public.is_session_host(session_id, participant_user_id)
      OR public.is_session_participant(session_id, participant_user_id)
    )
  );

-- 2. flex_players: block self-service rating manipulation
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
    RETURN NEW; -- service role / server-side rating computation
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
    NEW.rating := DEFAULT_RATING.v;
    RETURN NEW;
  END IF;

  IF NEW.rating IS DISTINCT FROM OLD.rating
     OR NEW.rating_deviation IS DISTINCT FROM OLD.rating_deviation THEN
    RAISE EXCEPTION 'Only organizers or the rating system can change player ratings';
  END IF;

  RETURN NEW;
END;
$$;

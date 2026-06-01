-- Add 'attended' value to participant_status
ALTER TYPE public.participant_status ADD VALUE IF NOT EXISTS 'attended';

-- Recurrence + indexes
ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS recurrence_rule text,
  ADD COLUMN IF NOT EXISTS parent_session_id uuid REFERENCES public.sessions(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS sessions_geo_idx ON public.sessions (lat, lng);
CREATE INDEX IF NOT EXISTS sessions_start_at_idx ON public.sessions (start_at);
CREATE INDEX IF NOT EXISTS session_participants_unique
  ON public.session_participants (session_id, user_id);

-- Atomic join with capacity check (uses existing 'waitlist' value)
CREATE OR REPLACE FUNCTION public.join_session(_session_id uuid)
RETURNS public.participant_status
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _cap int;
  _joined int;
  _status public.participant_status;
  _uid uuid := auth.uid();
  _visibility public.session_visibility;
  _existing public.participant_status;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT capacity, visibility INTO _cap, _visibility
  FROM public.sessions WHERE id = _session_id;
  IF _cap IS NULL THEN RAISE EXCEPTION 'Session not found'; END IF;

  SELECT status INTO _existing FROM public.session_participants
    WHERE session_id = _session_id AND user_id = _uid;
  IF _existing IS NOT NULL AND _existing IN ('joined','waitlist') THEN
    RETURN _existing;
  END IF;

  SELECT count(*) INTO _joined FROM public.session_participants
    WHERE session_id = _session_id AND status = 'joined';

  IF _joined < _cap THEN _status := 'joined'; ELSE _status := 'waitlist'; END IF;

  INSERT INTO public.session_participants(session_id, user_id, status)
    VALUES (_session_id, _uid, _status)
    ON CONFLICT DO NOTHING;
  UPDATE public.session_participants
    SET status = _status
    WHERE session_id = _session_id AND user_id = _uid;

  RETURN _status;
END $$;

-- Promote oldest waitlist when slot frees up
CREATE OR REPLACE FUNCTION public.promote_waitlist()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _sid uuid;
  _cap int;
  _joined int;
  _next_id uuid;
BEGIN
  _sid := COALESCE(OLD.session_id, NEW.session_id);
  SELECT capacity INTO _cap FROM public.sessions WHERE id = _sid;
  IF _cap IS NULL THEN RETURN NULL; END IF;

  SELECT count(*) INTO _joined FROM public.session_participants
    WHERE session_id = _sid AND status = 'joined';

  IF _joined < _cap THEN
    SELECT id INTO _next_id FROM public.session_participants
      WHERE session_id = _sid AND status = 'waitlist'
      ORDER BY joined_at ASC LIMIT 1;
    IF _next_id IS NOT NULL THEN
      UPDATE public.session_participants
        SET status = 'joined' WHERE id = _next_id;
    END IF;
  END IF;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS session_participants_promote ON public.session_participants;
CREATE TRIGGER session_participants_promote
AFTER DELETE OR UPDATE OF status ON public.session_participants
FOR EACH ROW EXECUTE FUNCTION public.promote_waitlist();

-- System notification helper (bypass RLS via SECURITY DEFINER)
CREATE OR REPLACE FUNCTION public.create_notification(
  _user_id uuid, _type text, _title text, _body text DEFAULT NULL, _link text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE _id uuid;
BEGIN
  INSERT INTO public.notifications(user_id, type, title, body, link)
  VALUES (_user_id, _type, _title, _body, _link)
  RETURNING id INTO _id;
  RETURN _id;
END $$;
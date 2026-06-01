-- Add access column to sessions: 'open' allows direct join, 'private' requires host approval
ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS access text NOT NULL DEFAULT 'open'
  CHECK (access IN ('open','private'));

-- Access requests table
CREATE TABLE IF NOT EXISTS public.session_access_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','cancelled')),
  message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  decided_by uuid,
  UNIQUE (session_id, user_id)
);

CREATE INDEX IF NOT EXISTS session_access_requests_session_idx
  ON public.session_access_requests(session_id, status);

ALTER TABLE public.session_access_requests ENABLE ROW LEVEL SECURITY;

-- Requester can see their own requests
DROP POLICY IF EXISTS "Requester can view own access requests" ON public.session_access_requests;
CREATE POLICY "Requester can view own access requests"
  ON public.session_access_requests FOR SELECT
  USING (auth.uid() = user_id);

-- Host can see requests for their sessions
DROP POLICY IF EXISTS "Host can view session access requests" ON public.session_access_requests;
CREATE POLICY "Host can view session access requests"
  ON public.session_access_requests FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM public.sessions s
    WHERE s.id = session_id AND s.host_id = auth.uid()
  ));

-- Requester can create their own request
DROP POLICY IF EXISTS "Requester can create access request" ON public.session_access_requests;
CREATE POLICY "Requester can create access request"
  ON public.session_access_requests FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- Host can update (approve/reject) requests on their sessions
DROP POLICY IF EXISTS "Host can decide access requests" ON public.session_access_requests;
CREATE POLICY "Host can decide access requests"
  ON public.session_access_requests FOR UPDATE
  USING (EXISTS (
    SELECT 1 FROM public.sessions s
    WHERE s.id = session_id AND s.host_id = auth.uid()
  ));

-- Requester can cancel own pending request
DROP POLICY IF EXISTS "Requester can cancel own request" ON public.session_access_requests;
CREATE POLICY "Requester can cancel own request"
  ON public.session_access_requests FOR UPDATE
  USING (auth.uid() = user_id);

-- Update join_session to enforce access='private' (only host / approved / invited can join)
CREATE OR REPLACE FUNCTION public.join_session(_session_id uuid)
RETURNS participant_status
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _cap int;
  _joined int;
  _status public.participant_status;
  _uid uuid := auth.uid();
  _visibility public.session_visibility;
  _access text;
  _club uuid;
  _host uuid;
  _existing public.participant_status;
  _allowed boolean;
  _approved boolean;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT capacity, visibility, access, club_id, host_id
    INTO _cap, _visibility, _access, _club, _host
    FROM public.sessions WHERE id = _session_id;
  IF _cap IS NULL THEN RAISE EXCEPTION 'Session not found'; END IF;

  -- Visibility-based access (existing rule)
  IF _visibility = 'public'::public.session_visibility THEN
    _allowed := true;
  ELSIF _uid = _host THEN
    _allowed := true;
  ELSIF _visibility = 'club'::public.session_visibility AND _club IS NOT NULL
        AND public.is_club_member(_club, _uid) THEN
    _allowed := true;
  ELSIF public.has_session_invite(_session_id, _uid) THEN
    _allowed := true;
  ELSE
    _allowed := false;
  END IF;

  IF NOT _allowed THEN
    RAISE EXCEPTION 'This is a private session — an invite is required to join';
  END IF;

  -- Access-based gate: 'private' sessions require host approval (or host themselves / invite)
  IF _access = 'private' AND _uid <> _host AND NOT public.has_session_invite(_session_id, _uid) THEN
    SELECT EXISTS (
      SELECT 1 FROM public.session_access_requests
      WHERE session_id = _session_id AND user_id = _uid AND status = 'approved'
    ) INTO _approved;
    IF NOT _approved THEN
      RAISE EXCEPTION 'Host approval required to join this private session';
    END IF;
  END IF;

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
END $function$;
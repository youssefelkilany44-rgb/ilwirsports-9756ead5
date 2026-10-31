SET LOCAL lock_timeout = '8s';

-- 20261028130000 — stamp a waitlist promotion (applied from the repo migration, transaction wrapper removed).
ALTER TABLE public.session_participants
  ADD COLUMN IF NOT EXISTS promoted_at timestamptz;

CREATE OR REPLACE FUNCTION public.promote_waitlist()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _sid uuid;
  _cap int;
  _active int;
  _next_id uuid;
  _releases boolean := false;
BEGIN
  _sid := COALESCE(OLD.session_id, NEW.session_id);

  IF TG_OP = 'DELETE' THEN
    _releases := OLD.status IN ('joined','attended');
  ELSIF TG_OP = 'UPDATE' THEN
    _releases := OLD.status IN ('joined','attended')
             AND NEW.status IN ('left','kicked');
  END IF;

  IF NOT _releases THEN RETURN NULL; END IF;

  SELECT capacity INTO _cap FROM public.sessions WHERE id = _sid;
  IF _cap IS NULL THEN RETURN NULL; END IF;

  SELECT count(*) INTO _active FROM public.session_participants
    WHERE session_id = _sid AND status IN ('joined','attended');

  IF _active < _cap THEN
    SELECT id INTO _next_id FROM public.session_participants
      WHERE session_id = _sid AND status = 'waitlist'
      ORDER BY joined_at ASC LIMIT 1;
    IF _next_id IS NOT NULL THEN
      UPDATE public.session_participants
        SET status = 'joined', promoted_at = clock_timestamp()
        WHERE id = _next_id;
    END IF;
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.promote_next_waitlist_player(p_session_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_capacity integer;
  v_status text;
  v_end_at timestamptz;
  v_active integer;
  v_candidate_id uuid;
  v_promoted uuid;
BEGIN
  IF p_session_id IS NULL THEN
    RAISE EXCEPTION 'Session id required' USING ERRCODE = '22023';
  END IF;

  SELECT s.capacity, s.status::text, s.end_at
    INTO v_capacity, v_status, v_end_at
  FROM public.sessions s
  WHERE s.id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Session not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_status IS NULL OR v_status NOT IN ('scheduled', 'live')
    OR v_end_at IS NULL OR v_end_at <= clock_timestamp() THEN
    RETURN NULL;
  END IF;

  SELECT count(*) INTO v_active
  FROM public.session_participants
  WHERE session_id = p_session_id
    AND status IN ('joined', 'attended');

  IF v_capacity IS NULL OR v_active >= v_capacity THEN
    RETURN NULL;
  END IF;

  SELECT sp.id, sp.user_id INTO v_candidate_id, v_promoted
  FROM public.session_participants sp
  WHERE sp.session_id = p_session_id AND sp.status = 'waitlist'
  ORDER BY sp.joined_at ASC, sp.id ASC
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF v_candidate_id IS NULL THEN
    RETURN NULL;
  END IF;
  UPDATE public.session_participants
  SET status = 'joined', promoted_at = clock_timestamp()
  WHERE id = v_candidate_id AND session_id = p_session_id AND status = 'waitlist';
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  RETURN v_promoted;
END;
$$;

REVOKE ALL ON FUNCTION public.promote_next_waitlist_player(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.promote_next_waitlist_player(uuid) TO authenticated, service_role;
NOTIFY pgrst, 'reload schema';
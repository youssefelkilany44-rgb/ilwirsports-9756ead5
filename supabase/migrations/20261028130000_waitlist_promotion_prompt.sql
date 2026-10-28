BEGIN;
SET LOCAL lock_timeout = '8s';

-- =============================================================================
-- 20261028130000 — stamp a waitlist promotion so the T-60 window can reach the
-- player who was never asked (022 T296 = 007 T039).
-- =============================================================================
--
-- The T-24h RSVP ask only targets rows already holding a seat
-- (`status IN ('joined','attended')`). A waitlisted player promoted after that
-- window therefore never answered it. The T-60 touch targets
-- confirmed-but-not-reconfirmed players, so it skips them too, and their first
-- contact is the T-45 "last call". `promoted_at` is the only durable signal
-- that a seat arrived late; `src/routes/api/public/hooks/session-reminders.ts`
-- uses it to send that cohort a single confirm-or-ETA prompt at T-60.
--
-- Both promotion paths stamp it:
--   * the AFTER UPDATE trigger (the path that fires first on every seat
--     release — the explicit RPC then finds the seat already taken), and
--   * the explicit RPC (the fallback used when the trigger did not run).
--
-- Nullable and server-written only: no client grant changes. The host-facing
-- view `session_participants_host` keeps its creation-time column list by
-- design — 20261022095000 documents that a column added later stays invisible
-- to the view until that migration is re-run.
--
-- Forward-only and re-runnable (ADD COLUMN IF NOT EXISTS + CREATE OR REPLACE).
-- =============================================================================

ALTER TABLE public.session_participants
  ADD COLUMN IF NOT EXISTS promoted_at timestamptz;

-- The trigger body is re-issued verbatim from 20260703171630 with the stamp
-- added. Keep the two paths in step: this one wins every ordinary seat release.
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
    -- Only a transition OUT of an occupying state frees a seat.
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

-- Body re-issued from 20260930103000 with the same stamp. Everything else —
-- the session row lock, the joined+attended recount, the terminal-status and
-- expiry guard, the oldest-first SKIP LOCKED pick, and the conditional update —
-- is unchanged on purpose.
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
COMMIT;

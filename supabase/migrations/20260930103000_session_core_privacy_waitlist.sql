BEGIN;
SET LOCAL lock_timeout = '5s';

-- The 20260922091000 column allowlist excluded qr_token but granted
-- payment_qr_url to anon/authenticated. Row visibility is not column secrecy:
-- on a public session the host's payment QR could be selected directly from
-- PostgREST, bypassing getSessionDetail's actor check. Keep legitimate QR reads
-- on the server, after a verified host/participant check.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'sessions'
      AND column_name = 'payment_qr_url'
  ) THEN
    RAISE EXCEPTION 'session core preflight: payment_qr_url missing';
  END IF;
  IF to_regprocedure('public.promote_next_waitlist_player(uuid)') IS NULL THEN
    RAISE EXCEPTION 'session core preflight: promotion RPC missing';
  END IF;
END $$;

-- A table-wide SELECT overrides column-level REVOKEs. Snapshot each role's
-- existing column permissions BEFORE revocation; never grant a column added
-- after the previous allowlist was applied. PostgreSQL removes old column
-- grants during a table REVOKE, so restore only those already readable and
-- exclude both private QR fields. Fail closed on an unexpected table grant.
DO $allowlist$
DECLARE
  anon_cols text;
  auth_cols text;
BEGIN
  IF has_table_privilege('anon', 'public.sessions', 'SELECT')
    OR has_table_privilege('authenticated', 'public.sessions', 'SELECT') THEN
    RAISE EXCEPTION 'session core preflight: unexpected table-wide sessions SELECT';
  END IF;
  -- pg_attribute (not information_schema): auth.sessions shares the table
  -- name, and has_column_privilege(..., 'public.sessions', <auth column>)
  -- raises 42703. Read only this relation's live columns.
  SELECT string_agg(format('%I', a.attname), ', ' ORDER BY a.attnum)
    INTO anon_cols
  FROM pg_attribute a
  WHERE a.attrelid = 'public.sessions'::regclass AND a.attnum > 0 AND NOT a.attisdropped
    AND a.attname NOT IN ('payment_qr_url', 'qr_token')
    AND has_column_privilege('anon', 'public.sessions'::regclass, a.attname, 'SELECT');
  -- pg_attribute (not information_schema): auth.sessions shares the table
  -- name, and has_column_privilege(..., 'public.sessions', <auth column>)
  -- raises 42703. Read only this relation's live columns.
  SELECT string_agg(format('%I', a.attname), ', ' ORDER BY a.attnum)
    INTO auth_cols
  FROM pg_attribute a
  WHERE a.attrelid = 'public.sessions'::regclass AND a.attnum > 0 AND NOT a.attisdropped
    AND a.attname NOT IN ('payment_qr_url', 'qr_token')
    AND has_column_privilege('authenticated', 'public.sessions'::regclass, a.attname, 'SELECT');
  IF anon_cols IS NULL OR auth_cols IS NULL THEN
    RAISE EXCEPTION 'session core preflight: sessions column allowlist empty';
  END IF;
  REVOKE SELECT ON public.sessions FROM PUBLIC, anon, authenticated;
  REVOKE SELECT (payment_qr_url, qr_token) ON public.sessions FROM PUBLIC, anon, authenticated;
  EXECUTE format('GRANT SELECT (%s) ON public.sessions TO anon', anon_cols);
  EXECUTE format('GRANT SELECT (%s) ON public.sessions TO authenticated', auth_cols);
END
$allowlist$;

-- The historical participant INSERT policy permits any authenticated user to
-- add their own row even for a full/private session. The application no longer
-- inserts participants directly: create_session_with_host_participant and
-- join_session are SECURITY DEFINER RPCs with their own authorization/lock.
-- Revoke direct Data API INSERT rather than trusting a row-only RLS predicate
-- to enforce session capacity or access. The existing RLS policy is retained
-- for backwards-compatible definer flows; the ACL is the outer boundary.
REVOKE INSERT ON public.session_participants FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF has_table_privilege('anon', 'public.sessions', 'SELECT')
    OR has_table_privilege('authenticated', 'public.sessions', 'SELECT') THEN
    RAISE EXCEPTION 'session core preflight: table-wide sessions SELECT remains';
  END IF;
  IF has_column_privilege('anon', 'public.sessions', 'payment_qr_url', 'SELECT')
    OR has_column_privilege('authenticated', 'public.sessions', 'payment_qr_url', 'SELECT')
    OR has_column_privilege('anon', 'public.sessions', 'qr_token', 'SELECT')
    OR has_column_privilege('authenticated', 'public.sessions', 'qr_token', 'SELECT') THEN
    RAISE EXCEPTION 'session core preflight: private sessions QR column remains selectable';
  END IF;
  IF NOT has_column_privilege('anon', 'public.sessions', 'id', 'SELECT')
    OR NOT has_column_privilege('authenticated', 'public.sessions', 'id', 'SELECT') THEN
    RAISE EXCEPTION 'session core preflight: public sessions id column unreadable';
  END IF;
  IF has_table_privilege('authenticated', 'public.session_participants', 'INSERT')
    OR has_any_column_privilege('authenticated', 'public.session_participants', 'INSERT') THEN
    RAISE EXCEPTION 'session core preflight: participant direct INSERT remains';
  END IF;
END $$;

-- The 20260823190500 promotion function counted only joined rows, while the
-- canonical join_session/occupancy count joined + attended. Once a player was
-- checked in, a later leave could overfill the session. Recount under the same
-- session row lock and never promote into a cancelled/completed/expired session.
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
  SET status = 'joined'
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

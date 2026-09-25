BEGIN;
SET LOCAL lock_timeout = '5s';
-- Preserve the effective RPC, including the guarded-rejoin authorization added
-- after its last full definition. Fail rather than patch an unknown contract.
DO $migration$
DECLARE
  body text := pg_get_functiondef('public.join_session(uuid)'::regprocedure);
BEGIN
  IF position('ilwir.join_authorized' IN body) = 0
     OR position('IF COALESCE(_joins_locked, false)' IN body) = 0 THEN
    RAISE EXCEPTION 'join_session preflight: expected guarded-rejoin contract';
  END IF;
  body := replace(body, 'IF COALESCE(_joins_locked, false)', $guard$
  -- The existing session row lock is already held. Re-read wall time after
  -- waiting for it; a concurrent cancellation or expiry must win admission.
  IF NOT EXISTS (
    SELECT 1 FROM public.sessions s WHERE s.id = _session_id
      AND s.status::text IN ('scheduled', 'live')
      AND (s.end_at IS NULL OR s.end_at > clock_timestamp())
  ) THEN
    RAISE EXCEPTION 'Session is closed or has ended' USING ERRCODE = 'P0001';
  END IF;
  IF COALESCE(_joins_locked, false)$guard$);
  EXECUTE body;
END
$migration$;
NOTIFY pgrst, 'reload schema';
COMMIT;

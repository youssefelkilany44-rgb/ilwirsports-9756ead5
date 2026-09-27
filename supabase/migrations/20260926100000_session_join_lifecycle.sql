BEGIN;
SET LOCAL lock_timeout = '5s';
-- Preserve the effective RPC, including the guarded-rejoin authorization added
-- after its last full definition. Fail rather than patch an unknown contract.
DO $migration$
DECLARE
  body text := pg_get_functiondef('public.join_session(uuid)'::regprocedure);
  anchor text;
BEGIN
  IF position('ilwir.join_authorized' IN body) = 0 THEN
    RAISE EXCEPTION 'join_session preflight: expected guarded-rejoin contract';
  END IF;
  IF position('ILWIR_JOIN_LIFECYCLE_GUARD_V1' IN body) > 0 THEN
    RETURN;
  END IF;
  IF position('Session is closed or has ended' IN body) > 0 THEN
    RAISE EXCEPTION 'join_session preflight: unmarked lifecycle guard';
  END IF;
  -- The SQL Editor compacted the live body, removing the space after the comma.
  -- Accept only the two inspected spellings; preserve every other function byte.
  IF position('IF COALESCE(_joins_locked, false)' IN body) > 0 THEN
    anchor := 'IF COALESCE(_joins_locked, false)';
  ELSIF position('IF COALESCE(_joins_locked,false)' IN body) > 0 THEN
    anchor := 'IF COALESCE(_joins_locked,false)';
  ELSE
    RAISE EXCEPTION 'join_session preflight: expected guarded-rejoin contract';
  END IF;
  IF (length(body) - length(replace(body, anchor, ''))) / length(anchor) <> 1 THEN
    RAISE EXCEPTION 'join_session preflight: ambiguous lock guard';
  END IF;
  body := replace(body, anchor, $guard$
  -- ILWIR_JOIN_LIFECYCLE_GUARD_V1
  -- The existing session row lock is already held. Re-read wall time after
  -- waiting for it; a concurrent cancellation or expiry must win admission.
  IF NOT EXISTS (
    SELECT 1 FROM public.sessions s WHERE s.id = _session_id
      AND s.status::text IN ('scheduled', 'live')
      AND (s.end_at IS NULL OR s.end_at > clock_timestamp())
  ) THEN
    RAISE EXCEPTION 'Session is closed or has ended' USING ERRCODE = 'P0001';
  END IF;
  $guard$ || anchor);
  EXECUTE body;
END
$migration$;
NOTIFY pgrst, 'reload schema';
COMMIT;

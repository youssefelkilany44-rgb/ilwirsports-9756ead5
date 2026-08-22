-- AI confirm-call cost integrity: make the cap check + attempt insert atomic.
--
-- Bug: runPlaceConfirmCall enforced MAX_TRIES_PER_PLAYER / MAX_CALLS_PER_SESSION
-- by COUNTING session_call_attempts and THEN inserting the 'calling' row. The
-- host "Call now" path and the T-30m reminder cron can run concurrently, so two
-- callers can both read count < cap and both insert — placing (and paying for)
-- more Bland calls than the cap allows.
--
-- Fix: a SECURITY DEFINER claim function that takes a per-session advisory lock
-- for the transaction, re-checks both caps under that lock, and inserts the
-- attempt row only if within cap — so concurrent claims for the same session are
-- serialized and the cap can never be exceeded. Returns the new attempt id, or
-- the cap that was hit. Caps are passed by the trusted server (single source of
-- truth = the TS constants) since the function is service_role-only.

CREATE OR REPLACE FUNCTION public.claim_ai_call_slot(
  _session_id uuid,
  _user_id uuid,
  _try_number integer,
  _max_tries integer,
  _max_session integer
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _player_count integer;
  _session_count integer;
  _id uuid;
BEGIN
  -- Serialize every slot claim for this session for the duration of the tx, so
  -- the count-then-insert below is atomic against concurrent callers.
  PERFORM pg_advisory_xact_lock(hashtext('ai_call:' || _session_id::text));

  SELECT count(*) INTO _player_count
    FROM public.session_call_attempts
   WHERE session_id = _session_id AND user_id = _user_id;
  IF _player_count >= _max_tries THEN
    RETURN jsonb_build_object('skipped', 'cap_player');
  END IF;

  SELECT count(*) INTO _session_count
    FROM public.session_call_attempts
   WHERE session_id = _session_id;
  IF _session_count >= _max_session THEN
    RETURN jsonb_build_object('skipped', 'cap_session');
  END IF;

  INSERT INTO public.session_call_attempts (session_id, user_id, status, try_number)
  VALUES (_session_id, _user_id, 'calling', _try_number)
  RETURNING id INTO _id;

  RETURN jsonb_build_object('attempt_id', _id);
END $$;

REVOKE ALL ON FUNCTION public.claim_ai_call_slot(uuid, uuid, integer, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_ai_call_slot(uuid, uuid, integer, integer, integer)
  TO service_role;

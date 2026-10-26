SET lock_timeout = '8s';
-- 023 LINEUP-PREMIUM: a player releases their own lineup spot ("unbook").
-- Only the caller's own row is deleted (auth.uid()). The player stays joined to the session.
-- The ended-session rule is the same one _place_lineup_spot uses (status completed or cancelled, or an
-- end time already past). Moving is not a separate RPC: a claim of another slot upserts the single row.
-- Forward-only, additive: no table, policy or grant changes outside this function.

CREATE OR REPLACE FUNCTION public.release_my_lineup_spot(p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_status text;
  v_end timestamptz;
  v_deleted integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  -- Locks the session row, so a release and a claim on the same session run one at a time.
  SELECT s.status::text, s.end_at
    INTO v_status, v_end
    FROM public.sessions s
   WHERE s.id = p_session_id
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SESSION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF v_status IN ('completed', 'cancelled') OR (v_end IS NOT NULL AND v_end < now()) THEN
    RAISE EXCEPTION 'SESSION_ENDED' USING ERRCODE = 'P0001';
  END IF;

  DELETE FROM public.session_lineup_spots
   WHERE session_id = p_session_id
     AND user_id = v_uid;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  RETURN jsonb_build_object('released', v_deleted > 0);
END
$$;

REVOKE ALL ON FUNCTION public.release_my_lineup_spot(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_my_lineup_spot(uuid) TO authenticated;

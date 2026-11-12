-- Spec036 A97: system-only MVP awards, atomic settlement (one transaction).
-- Does not change any existing MVP/XP records. Other award categories remain host-controlled.
CREATE OR REPLACE FUNCTION public.guard_session_mvp_automatic_awards()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Called by the legacy SECURITY DEFINER award_session_mvp function, the
  -- request JWT still identifies the authenticated user. Do not let that RPC
  -- insert, rewrite or delete an MVP outside the 48h system ballot.
  IF COALESCE(auth.role(), '') IN ('authenticated', 'anon') THEN
    IF TG_OP = 'DELETE' THEN
      IF OLD.category = 'mvp' THEN
        RAISE EXCEPTION 'session_mvp_system_vote_only' USING ERRCODE = '42501';
      END IF;
    ELSIF TG_OP = 'UPDATE' THEN
      IF OLD.category = 'mvp' OR NEW.category = 'mvp' THEN
        RAISE EXCEPTION 'session_mvp_system_vote_only' USING ERRCODE = '42501';
      END IF;
    ELSIF NEW.category = 'mvp' THEN
      RAISE EXCEPTION 'session_mvp_system_vote_only' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_session_mvp_automatic_awards ON public.session_mvp_awards;
CREATE TRIGGER guard_session_mvp_automatic_awards
BEFORE INSERT OR UPDATE OR DELETE ON public.session_mvp_awards
FOR EACH ROW EXECUTE FUNCTION public.guard_session_mvp_automatic_awards();

REVOKE ALL ON FUNCTION public.guard_session_mvp_automatic_awards() FROM PUBLIC, anon, authenticated;

-- The cron computes eligible votes after the deadline, then commits the
-- session's resolved flag and its award row in the SAME database transaction.
-- Failure of either write rolls back both, leaving the cron free to retry.
CREATE OR REPLACE FUNCTION public.settle_session_mvp_atomic(
  _session_id uuid,
  _winner_user_id uuid DEFAULT NULL
)
RETURNS TABLE(
  settled boolean,
  award_inserted boolean,
  final_winner_user_id uuid,
  resolved_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  s record;
  inserted_award uuid;
  existing_award_user uuid;
  resolved_time timestamptz;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'service_role_required' USING ERRCODE = '42501';
  END IF;
  SELECT id, host_id, status, end_at, mvp_voting_closes_at, mvp_resolved_at, mvp_user_id
  INTO s
  FROM public.sessions
  WHERE id = _session_id
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'session_not_found' USING ERRCODE = '22023'; END IF;
  IF s.mvp_resolved_at IS NOT NULL THEN
    RETURN QUERY SELECT false, false, s.mvp_user_id, s.mvp_resolved_at;
    RETURN;
  END IF;
  IF s.status = 'cancelled'
    OR s.end_at IS NULL OR s.end_at > now()
    OR s.mvp_voting_closes_at IS NULL OR s.mvp_voting_closes_at > now() THEN
    RAISE EXCEPTION 'mvp_voting_not_closed' USING ERRCODE = '22023';
  END IF;
  IF _winner_user_id IS NOT NULL THEN
    IF _winner_user_id = s.host_id OR NOT EXISTS (
      SELECT 1 FROM public.session_participants p
      WHERE p.session_id = _session_id
        AND p.user_id = _winner_user_id
        AND p.status IN ('joined', 'attended')
    ) THEN
      RAISE EXCEPTION 'invalid_mvp_nominee' USING ERRCODE = '22023';
    END IF;
  END IF;

  -- Avoid silently overwriting an award previously made before the policy
  -- transition. Require an administrator to reconcile that legacy conflict.
  SELECT user_id INTO existing_award_user
  FROM public.session_mvp_awards
  WHERE session_id = _session_id AND category = 'mvp';
  IF FOUND AND existing_award_user IS DISTINCT FROM _winner_user_id THEN
    RAISE EXCEPTION 'legacy_mvp_award_conflict' USING ERRCODE = '23505';
  END IF;

  resolved_time := now();
  UPDATE public.sessions
  SET mvp_user_id = _winner_user_id, mvp_resolved_at = resolved_time
  WHERE id = _session_id AND mvp_resolved_at IS NULL;

  IF _winner_user_id IS NOT NULL THEN
    INSERT INTO public.session_mvp_awards(session_id,user_id,awarded_by,category)
      VALUES(_session_id, _winner_user_id, COALESCE(s.host_id,_winner_user_id), 'mvp')
    ON CONFLICT (session_id,category) DO NOTHING
    RETURNING id INTO inserted_award;
  END IF;

  RETURN QUERY SELECT true, (inserted_award IS NOT NULL),
    _winner_user_id, resolved_time;
END;
$$;

REVOKE ALL ON FUNCTION public.settle_session_mvp_atomic(uuid, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_session_mvp_atomic(uuid, uuid)
  TO service_role;

COMMENT ON FUNCTION public.settle_session_mvp_atomic(uuid, uuid) IS
  'Spec036 A97: service-role-only atomic system MVP settlement after 48h';
NOTIFY pgrst, 'reload schema';


-- 1) Dedicated append-only audit table for host decisions on join requests.
CREATE TABLE IF NOT EXISTS public.session_access_request_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.session_access_requests(id) ON DELETE CASCADE,
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  requester_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('approve','reject','bulk_approve','bulk_reject')),
  previous_status text NOT NULL,
  new_status text NOT NULL,
  source text NOT NULL DEFAULT 'host_decision',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sarq_audit_session_created
  ON public.session_access_request_audit(session_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sarq_audit_request
  ON public.session_access_request_audit(request_id);

-- GRANTs: reads via RLS-scoped SELECT for authenticated; writes only through SECURITY DEFINER RPCs (below).
GRANT SELECT ON public.session_access_request_audit TO authenticated;
GRANT ALL ON public.session_access_request_audit TO service_role;

ALTER TABLE public.session_access_request_audit ENABLE ROW LEVEL SECURITY;

CREATE POLICY "sarq_audit_host_read"
  ON public.session_access_request_audit
  FOR SELECT
  TO authenticated
  USING (public.is_session_host(session_id, auth.uid()));

CREATE POLICY "sarq_audit_admin_read"
  ON public.session_access_request_audit
  FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role));

-- 2) Atomic single-request decision + audit.
CREATE OR REPLACE FUNCTION public.decide_session_access_request_with_audit(
  _request_id uuid,
  _decision text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_req public.session_access_requests%ROWTYPE;
  v_host uuid;
  v_now timestamptz := now();
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF _decision NOT IN ('approved','rejected') THEN
    RAISE EXCEPTION 'invalid_decision' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_req
    FROM public.session_access_requests
   WHERE id = _request_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'request_not_found' USING ERRCODE = '02000';
  END IF;

  SELECT host_id INTO v_host FROM public.sessions WHERE id = v_req.session_id;
  IF v_host IS NULL OR v_host <> v_actor THEN
    RAISE EXCEPTION 'not_host' USING ERRCODE = '42501';
  END IF;

  -- Idempotent: already decided/cancelled → no change, no audit row, no notification.
  IF v_req.status <> 'pending' THEN
    RETURN jsonb_build_object(
      'ok', true,
      'changed', false,
      'request_id', v_req.id,
      'session_id', v_req.session_id,
      'requester_id', v_req.user_id,
      'previous_status', v_req.status,
      'new_status', v_req.status,
      'decided_at', v_req.decided_at
    );
  END IF;

  UPDATE public.session_access_requests
     SET status = _decision,
         decided_at = v_now,
         decided_by = v_actor
   WHERE id = v_req.id;

  INSERT INTO public.session_access_request_audit(
    request_id, session_id, requester_id, actor_id,
    action, previous_status, new_status, source
  ) VALUES (
    v_req.id, v_req.session_id, v_req.user_id, v_actor,
    CASE WHEN _decision = 'approved' THEN 'approve' ELSE 'reject' END,
    v_req.status, _decision, 'host_decision'
  );

  RETURN jsonb_build_object(
    'ok', true,
    'changed', true,
    'request_id', v_req.id,
    'session_id', v_req.session_id,
    'requester_id', v_req.user_id,
    'previous_status', v_req.status,
    'new_status', _decision,
    'decided_at', v_now
  );
END;
$$;

REVOKE ALL ON FUNCTION public.decide_session_access_request_with_audit(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.decide_session_access_request_with_audit(uuid, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.decide_session_access_request_with_audit(uuid, text) TO authenticated;

-- 3) Atomic bulk decision + one audit row per changed request.
CREATE OR REPLACE FUNCTION public.decide_all_pending_session_access_requests_with_audit(
  _session_id uuid,
  _decision text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_host uuid;
  v_now timestamptz := now();
  v_action text;
  v_changed jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF _decision NOT IN ('approved','rejected') THEN
    RAISE EXCEPTION 'invalid_decision' USING ERRCODE = '22023';
  END IF;

  SELECT host_id INTO v_host FROM public.sessions WHERE id = _session_id;
  IF v_host IS NULL THEN
    RAISE EXCEPTION 'session_not_found' USING ERRCODE = '02000';
  END IF;
  IF v_host <> v_actor THEN
    RAISE EXCEPTION 'not_host' USING ERRCODE = '42501';
  END IF;

  v_action := CASE WHEN _decision = 'approved' THEN 'bulk_approve' ELSE 'bulk_reject' END;

  -- Lock and update only currently-pending requests.
  WITH locked AS (
    SELECT id, session_id, user_id, status
      FROM public.session_access_requests
     WHERE session_id = _session_id
       AND status = 'pending'
     FOR UPDATE
  ),
  updated AS (
    UPDATE public.session_access_requests r
       SET status = _decision,
           decided_at = v_now,
           decided_by = v_actor
      FROM locked l
     WHERE r.id = l.id
     RETURNING r.id AS request_id, r.session_id, r.user_id AS requester_id, l.status AS previous_status, r.status AS new_status
  ),
  audit_ins AS (
    INSERT INTO public.session_access_request_audit(
      request_id, session_id, requester_id, actor_id,
      action, previous_status, new_status, source
    )
    SELECT u.request_id, u.session_id, u.requester_id, v_actor,
           v_action, u.previous_status, u.new_status, 'host_decision'
      FROM updated u
    RETURNING request_id, session_id, requester_id, previous_status, new_status
  )
  SELECT COALESCE(
           jsonb_agg(jsonb_build_object(
             'request_id', request_id,
             'requester_id', requester_id,
             'previous_status', previous_status,
             'new_status', new_status
           )),
           '[]'::jsonb
         )
    INTO v_changed
    FROM audit_ins;

  RETURN jsonb_build_object(
    'ok', true,
    'session_id', _session_id,
    'decision', _decision,
    'count', jsonb_array_length(v_changed),
    'changed', v_changed,
    'decided_at', v_now
  );
END;
$$;

REVOKE ALL ON FUNCTION public.decide_all_pending_session_access_requests_with_audit(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.decide_all_pending_session_access_requests_with_audit(uuid, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.decide_all_pending_session_access_requests_with_audit(uuid, text) TO authenticated;

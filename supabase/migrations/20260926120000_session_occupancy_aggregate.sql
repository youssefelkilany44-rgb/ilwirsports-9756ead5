-- Read-only aggregate; intentionally does not grant access to the private roster.
-- Apply only with the coordinated release's owner approval.
CREATE OR REPLACE FUNCTION public.get_session_occupancy(_session_ids uuid[])
RETURNS TABLE(session_id uuid, joined_count integer)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF cardinality(_session_ids) > 100 THEN
    RAISE EXCEPTION 'At most 100 sessions per request' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT s.id, count(p.id)::integer
  FROM public.sessions s
  LEFT JOIN public.session_participants p
    ON p.session_id = s.id AND p.status IN ('joined', 'attended')
  WHERE s.id = ANY(_session_ids)
    AND (
      public.can_view_session(s.id, auth.uid())
      OR public.has_role(auth.uid(), 'admin'::public.app_role)
    )
  GROUP BY s.id;
END;
$$;

REVOKE ALL ON FUNCTION public.get_session_occupancy(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_session_occupancy(uuid[]) TO anon, authenticated, service_role;
COMMENT ON FUNCTION public.get_session_occupancy(uuid[]) IS
  'Visible sessions only. Persisted joined/attended rows, including the host only when actually enrolled. No roster identifiers.';

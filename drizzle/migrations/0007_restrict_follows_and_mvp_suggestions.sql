CREATE OR REPLACE FUNCTION public.suggest_mvp_candidates(_session_id uuid)
 RETURNS TABLE(user_id uuid, display_name text, avatar_url text, attended_at timestamp with time zone, score numeric, reason text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _host uuid;
BEGIN
  SELECT host_id INTO _host FROM public.sessions WHERE id = _session_id;
  IF COALESCE(auth.role(),'') = 'service_role' THEN _uid := _host; END IF;
  IF _host IS NULL THEN RAISE EXCEPTION 'Session not found'; END IF;
  IF COALESCE(auth.role(),'') <> 'service_role' AND _host IS DISTINCT FROM _uid THEN RAISE EXCEPTION 'Host only'; END IF;

  RETURN QUERY
  WITH attendees AS (
    SELECT sp.user_id, sp.attended_at
    FROM public.session_participants sp
    WHERE sp.session_id = _session_id
      AND sp.status IN ('attended','joined')
      AND sp.attended_at IS NOT NULL
      AND COALESCE(sp.moderation_status,'active') = 'active'
      AND sp.user_id <> _host
  ),
  prior AS (
    SELECT a.user_id, count(*)::int AS recent_count
    FROM public.session_mvp_awards a
    JOIN public.sessions s ON s.id = a.session_id
    WHERE s.host_id = _host
      AND a.created_at > now() - interval '30 days'
    GROUP BY a.user_id
  )
  SELECT
    at.user_id,
    p.display_name,
    p.avatar_url,
    at.attended_at,
    (100.0
      - COALESCE(pr.recent_count, 0) * 18
      + EXTRACT(EPOCH FROM (now() - at.attended_at)) / 3600 * -0.5
    )::numeric AS score,
    CASE
      WHEN COALESCE(pr.recent_count,0) = 0 THEN 'Consistent contribution detected.'
      WHEN COALESCE(pr.recent_count,0) >= 2 THEN 'Frequent winner — rotation suggested.'
      ELSE 'Strong workrate this session.'
    END AS reason
  FROM attendees at
  LEFT JOIN public.profiles p ON p.id = at.user_id
  LEFT JOIN prior pr ON pr.user_id = at.user_id
  ORDER BY score DESC NULLS LAST, at.attended_at ASC
  LIMIT 12;
END $function$;
REVOKE EXECUTE ON FUNCTION public.suggest_mvp_candidates(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.suggest_mvp_candidates(uuid) TO service_role;
DROP POLICY IF EXISTS "follows_select_authenticated" ON public.follows;
CREATE POLICY "follows_select_involved" ON public.follows FOR SELECT TO authenticated
  USING (follower_id = auth.uid() OR followee_id = auth.uid());
DROP POLICY IF EXISTS "follows read all" ON public.user_follows;
CREATE POLICY "user_follows_select_involved" ON public.user_follows FOR SELECT TO authenticated
  USING (follower_id = auth.uid() OR followed_id = auth.uid());
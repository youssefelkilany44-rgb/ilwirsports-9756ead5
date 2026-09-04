-- Keep the live self score scalar and server-side. The invoker's RLS policy
-- limits the aggregate to auth.uid(), and flex honours remain non-XP.
CREATE OR REPLACE FUNCTION public.get_my_total_xp()
RETURNS bigint
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT COALESCE(SUM(x.amount), 0)::bigint
  FROM public.xp_events AS x
  WHERE x.user_id = (SELECT auth.uid())
    AND x.reason::text IS DISTINCT FROM 'flex_honours';
$$;

REVOKE ALL ON FUNCTION public.get_my_total_xp() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_total_xp() TO authenticated;

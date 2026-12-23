-- Server-side total of the invoker's Flex honours (reason='flex_honours'),
-- replacing the client-side sum over up to 50,000 xp_events rows.
-- Mirrors public.get_my_total_xp() (20260904060000): invoker RLS limits the
-- aggregate to auth.uid(), and the reason filter keeps honours separate from XP.
CREATE OR REPLACE FUNCTION public.get_my_honours_total()
RETURNS bigint
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT COALESCE(SUM(x.amount), 0)::bigint
  FROM public.xp_events AS x
  WHERE x.user_id = (SELECT auth.uid())
    AND x.reason::text = 'flex_honours';
$$;

REVOKE ALL ON FUNCTION public.get_my_honours_total() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_honours_total() TO authenticated;

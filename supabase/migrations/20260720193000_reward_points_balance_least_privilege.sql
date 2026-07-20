-- Reward balance is private. Expose only the signed-in user's scalar balance.
REVOKE ALL ON public.reward_points_balance FROM anon, authenticated;
GRANT ALL ON public.reward_points_balance TO service_role;

CREATE OR REPLACE FUNCTION public.get_my_reward_points_balance()
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(SUM(delta), 0)::integer
  FROM public.reward_points_ledger
  WHERE user_id = (SELECT auth.uid());
$$;

REVOKE ALL ON FUNCTION public.get_my_reward_points_balance() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_reward_points_balance() TO authenticated, service_role;

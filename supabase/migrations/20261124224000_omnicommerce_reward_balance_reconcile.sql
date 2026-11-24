-- Reconcile the missing 20260720193000 own-balance RPC on verified existing databases.
-- Keep the legacy balance view private; do not grant broader relation access.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '20s';
CREATE OR REPLACE FUNCTION public.get_my_reward_points_balance()
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(pg_catalog.sum(delta), 0)::integer
  FROM public.reward_points_ledger
  WHERE user_id = (SELECT auth.uid());
$$;
REVOKE ALL ON FUNCTION public.get_my_reward_points_balance() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_my_reward_points_balance() TO authenticated, service_role;
REVOKE ALL ON public.reward_points_balance FROM PUBLIC, anon, authenticated;
COMMIT;

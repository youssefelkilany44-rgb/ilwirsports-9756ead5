GRANT SELECT, INSERT, UPDATE, DELETE ON public.order_notes TO authenticated;
GRANT ALL ON public.order_notes TO service_role;
GRANT EXECUTE ON FUNCTION public.get_active_membership_tier(uuid) TO anon;
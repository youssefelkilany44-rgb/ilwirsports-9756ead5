-- Fix ownership and Data API grants for sandbox-owned views
ALTER VIEW public.community_builder_stats OWNER TO postgres;
ALTER VIEW public.reward_points_balance OWNER TO postgres;
ALTER VIEW public.session_poll_results OWNER TO postgres;

GRANT SELECT ON public.community_builder_stats TO authenticated;
GRANT ALL ON public.community_builder_stats TO service_role;

GRANT SELECT ON public.reward_points_balance TO authenticated;
GRANT ALL ON public.reward_points_balance TO service_role;

GRANT SELECT ON public.session_poll_results TO authenticated;
GRANT ALL ON public.session_poll_results TO service_role;
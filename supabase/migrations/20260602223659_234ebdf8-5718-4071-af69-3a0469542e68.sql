GRANT SELECT, INSERT, UPDATE, DELETE ON public.session_mvp_awards TO authenticated;
GRANT ALL ON public.session_mvp_awards TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.player_shares TO authenticated;
GRANT ALL ON public.player_shares TO service_role;

GRANT SELECT ON public.community_builder_stats TO authenticated;
GRANT SELECT ON public.community_builder_stats TO service_role;
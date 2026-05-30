
GRANT SELECT ON public.feature_flags TO anon, authenticated;
GRANT SELECT ON public.pwa_install_config TO anon, authenticated;
GRANT INSERT ON public.analytics_events TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles_private TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_sports TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_sport_prefs TO authenticated;
GRANT SELECT ON public.sports TO anon, authenticated;

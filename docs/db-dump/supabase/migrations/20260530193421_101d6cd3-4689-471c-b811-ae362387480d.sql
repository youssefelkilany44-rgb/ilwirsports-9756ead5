GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT SELECT ON public.feature_flags TO anon, authenticated;
GRANT SELECT ON public.pwa_install_config TO anon, authenticated;
GRANT SELECT ON public.sports TO anon, authenticated;
GRANT INSERT ON public.analytics_events TO anon;
GRANT SELECT, INSERT ON public.analytics_events TO authenticated;

GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.profiles_private TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_sports TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_sport_prefs TO authenticated;
GRANT SELECT ON public.user_roles TO authenticated;

GRANT ALL ON public.profiles, public.profiles_private, public.user_sports, public.user_sport_prefs,
            public.user_roles, public.feature_flags, public.pwa_install_config, public.sports,
            public.analytics_events TO service_role;
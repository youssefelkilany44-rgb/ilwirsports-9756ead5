GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT SELECT ON public.profiles TO anon;
GRANT ALL ON public.profiles TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles_private TO authenticated;
GRANT ALL ON public.profiles_private TO service_role;

GRANT SELECT ON public.sports TO anon, authenticated;
GRANT ALL ON public.sports TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_sports TO authenticated;
GRANT ALL ON public.user_sports TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_sport_prefs TO authenticated;
GRANT ALL ON public.user_sport_prefs TO service_role;

GRANT SELECT ON public.feature_flags TO anon, authenticated;
GRANT ALL ON public.feature_flags TO service_role;
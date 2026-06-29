
-- Fix onboarding 42501: missing SELECT grants + INSERT policy on profiles
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT ON public.profiles TO anon;
GRANT ALL ON public.profiles TO service_role;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy WHERE polrelid = 'public.profiles'::regclass AND polname = 'profiles insert self'
  ) THEN
    CREATE POLICY "profiles insert self" ON public.profiles
      FOR INSERT TO authenticated
      WITH CHECK (id = auth.uid());
  END IF;
END $$;

GRANT SELECT, INSERT, UPDATE ON public.profiles_private TO authenticated;
GRANT ALL ON public.profiles_private TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_sports TO authenticated;
GRANT ALL ON public.user_sports TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_sport_prefs TO authenticated;
GRANT ALL ON public.user_sport_prefs TO service_role;

GRANT SELECT ON public.sports TO anon, authenticated;
GRANT ALL ON public.sports TO service_role;

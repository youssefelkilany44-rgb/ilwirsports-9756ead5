-- Slice 3 semantic truth: add immutable onboarding completion timestamp.
-- Written only on transition from onboarded IS DISTINCT FROM true → true.
-- Never updated later; legacy completed profiles remain NULL and are labelled
-- "Completion time unavailable for legacy profile" in admin surfaces.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS onboarded_at timestamptz;

CREATE OR REPLACE FUNCTION public.profiles_stamp_onboarded_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.onboarded = true
     AND (OLD.onboarded IS DISTINCT FROM true)
     AND NEW.onboarded_at IS NULL THEN
    NEW.onboarded_at := now();
  END IF;
  -- Once set, freeze the timestamp. A later profile edit cannot rewrite it,
  -- and cannot re-emit an Onboarding completed pulse event.
  IF TG_OP = 'UPDATE'
     AND OLD.onboarded_at IS NOT NULL
     AND NEW.onboarded_at IS DISTINCT FROM OLD.onboarded_at THEN
    NEW.onboarded_at := OLD.onboarded_at;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_profiles_stamp_onboarded_at ON public.profiles;
CREATE TRIGGER trg_profiles_stamp_onboarded_at
BEFORE INSERT OR UPDATE OF onboarded, onboarded_at
ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.profiles_stamp_onboarded_at();

REVOKE EXECUTE ON FUNCTION public.profiles_stamp_onboarded_at() FROM PUBLIC, anon, authenticated;

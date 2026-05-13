CREATE OR REPLACE FUNCTION public.create_profile_private()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _terms timestamptz;
  _privacy timestamptz;
BEGIN
  BEGIN
    _terms := NULLIF(NEW.raw_user_meta_data->>'terms_accepted_at','')::timestamptz;
  EXCEPTION WHEN others THEN _terms := NULL;
  END;
  BEGIN
    _privacy := NULLIF(NEW.raw_user_meta_data->>'privacy_accepted_at','')::timestamptz;
  EXCEPTION WHEN others THEN _privacy := NULL;
  END;

  INSERT INTO public.profiles_private (id, terms_accepted_at, privacy_accepted_at)
  VALUES (NEW.id, _terms, _privacy)
  ON CONFLICT (id) DO UPDATE SET
    terms_accepted_at = COALESCE(public.profiles_private.terms_accepted_at, EXCLUDED.terms_accepted_at),
    privacy_accepted_at = COALESCE(public.profiles_private.privacy_accepted_at, EXCLUDED.privacy_accepted_at);
  RETURN NEW;
END;
$function$;
-- Spec036 A109: future auto-handles must retain uppercase initials, be
-- collision-safe under parallel registrations and become member-immutable.
-- Existing usernames/URLs are left untouched pending an alias-preserving review.
BEGIN;
SET LOCAL lock_timeout = '8s';

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $function$
DECLARE
  v_name text;
  v_avatar text;
  v_base text;
  v_username text;
  v_suffix integer;
  v_inserted boolean := false;
BEGIN
  v_name := nullif(btrim(coalesce(
    nullif(new.raw_user_meta_data->>'display_name', ''),
    nullif(new.raw_user_meta_data->>'full_name', ''),
    nullif(new.raw_user_meta_data->>'name', ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'player'
  )), '');
  v_avatar := nullif(btrim(coalesce(
    new.raw_user_meta_data->>'avatar_url',
    new.raw_user_meta_data->>'picture'
  )), '');
  -- Lowercase BEFORE applying the ASCII allowlist. Applying the allowlist
  -- first stripped the initial letter of uppercase names such as Zayan.
  -- The name, not an untrusted user-supplied username field, is the seed.
  v_base := substring(btrim(regexp_replace(
    lower(coalesce(v_name, 'player')), '[^a-z0-9_]+', '_', 'g'
  ), '_') from 1 for 16);
  IF coalesce(v_base, '') = '' THEN v_base := 'player'; END IF;
  IF char_length(v_base) < 3 THEN v_base := rpad(v_base, 3, '0'); END IF;

  -- Serialize same-name registrations, plus retain the database's unique
  -- indexes as final protection against any other writer.
  PERFORM pg_advisory_xact_lock(hashtext('ilwir-auto-username:' || v_base));
  FOR v_suffix IN 0..999 LOOP
    v_username := CASE WHEN v_suffix = 0 THEN v_base ELSE
      substring(v_base from 1 for greatest(3, 15 - length(v_suffix::text))) || '_' || v_suffix::text END;
    BEGIN
      INSERT INTO public.profiles(id, display_name, username, avatar_url)
      VALUES(new.id, v_name, v_username, v_avatar)
      ON CONFLICT (id) DO NOTHING;
      v_inserted := true;
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      -- Retry only username collisions. Failed transactions never leave
      -- partially inserted profiles, and another account never loses a handle.
      NULL;
    END;
  END LOOP;
  IF NOT v_inserted THEN
    RAISE EXCEPTION 'Could not safely allocate a unique player ID';
  END IF;
  INSERT INTO public.user_roles(user_id, role)
  VALUES(new.id, 'user') ON CONFLICT DO NOTHING;
  RETURN new;
END;
$function$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.protect_immutable_username()
RETURNS trigger
LANGUAGE plpgsql SET search_path = public
AS $function$
BEGIN
  IF current_user IN ('anon', 'authenticated') AND
     NEW.username IS DISTINCT FROM OLD.username THEN
    RAISE EXCEPTION 'username_immutable: player IDs are assigned automatically'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.protect_immutable_username() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_profiles_username_immutable ON public.profiles;
CREATE TRIGGER trg_profiles_username_immutable
BEFORE UPDATE OF username ON public.profiles
FOR EACH ROW
WHEN (NEW.username IS DISTINCT FROM OLD.username)
EXECUTE FUNCTION public.protect_immutable_username();

COMMIT;

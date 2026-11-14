-- Spec036 R83 / A109: repair only provably-generated missing-initial
-- usernames, preserving every existing /u/<old-handle> link as an alias.
-- This is a forward-only, single-transaction migration; no auth UUID changes.
BEGIN;
SET LOCAL lock_timeout = '8s';

CREATE TABLE IF NOT EXISTS public.profile_username_aliases (
  alias_username text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  retired_at timestamptz NOT NULL DEFAULT now(),
  reason text NOT NULL DEFAULT 'legacy_name_generator_repair',
  CONSTRAINT profile_username_aliases_lowercase CHECK (alias_username=lower(alias_username)),
  CONSTRAINT profile_username_aliases_nonempty CHECK (length(alias_username) BETWEEN 1 AND 64)
);
CREATE INDEX IF NOT EXISTS profile_username_aliases_user_idx
  ON public.profile_username_aliases(user_id);
ALTER TABLE public.profile_username_aliases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.profile_username_aliases FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profile_username_aliases TO service_role;
DROP POLICY IF EXISTS profile_username_aliases_public_read ON public.profile_username_aliases;

-- Expose only exact-match resolution, never a publicly enumerable directory
-- of historic handles and user identifiers. This returns no extra profile data.
CREATE OR REPLACE FUNCTION public.resolve_profile_username_alias(p_alias text)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=public, pg_temp
AS $function$
  SELECT a.user_id FROM public.profile_username_aliases a
  WHERE a.alias_username=lower(btrim(p_alias))
  LIMIT 1
$function$;
REVOKE ALL ON FUNCTION public.resolve_profile_username_alias(text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_profile_username_alias(text)
  TO anon, authenticated, service_role;

-- Reuse of any retired handle by another account would steal old profile URLs.
-- A unique-violation error makes the already deployed automatic handle
-- generator retry a numeric suffix rather than overwriting an old alias.
CREATE OR REPLACE FUNCTION public.reject_reserved_profile_username()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public
AS $function$
BEGIN
  -- Serialize a new claimant with a rename retiring the same handle.
  -- Without this lock a concurrent insert can check before alias archival
  -- and win the now-vacant current-username unique-index slot.
  IF NEW.username IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('ilwir-retired-username:' || lower(NEW.username)));
  END IF;
  IF NEW.username IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.profile_username_aliases a
    WHERE a.alias_username=lower(NEW.username) AND a.user_id<>NEW.id
  ) THEN
    RAISE EXCEPTION 'username_reserved_alias' USING ERRCODE='23505';
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.reject_reserved_profile_username() FROM PUBLIC,anon,authenticated;

DROP TRIGGER IF EXISTS trg_profiles_reject_reserved_handle ON public.profiles;
CREATE TRIGGER trg_profiles_reject_reserved_handle
BEFORE INSERT OR UPDATE OF username ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.reject_reserved_profile_username();

-- Preserve the old handle, in the same transaction as the change. This
-- applies to any future audited staff rename as well as today's repair.
CREATE OR REPLACE FUNCTION public.capture_retired_profile_username()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public
AS $function$
BEGIN
  IF OLD.username IS NOT NULL AND OLD.username<>'' THEN
    PERFORM pg_advisory_xact_lock(hashtext('ilwir-retired-username:' || lower(OLD.username)));
    IF EXISTS (
      SELECT 1 FROM public.profile_username_aliases a
      WHERE a.alias_username=lower(OLD.username) AND a.user_id<>OLD.id
    ) THEN
      RAISE EXCEPTION 'username_alias_owned_by_another_user';
    END IF;
    INSERT INTO public.profile_username_aliases(alias_username,user_id,reason)
    VALUES(lower(OLD.username),OLD.id,'legacy_name_generator_repair')
    ON CONFLICT (alias_username) DO NOTHING;
  END IF;
  RETURN NULL;
END;
$function$;
REVOKE ALL ON FUNCTION public.capture_retired_profile_username() FROM PUBLIC,anon,authenticated;

DROP TRIGGER IF EXISTS trg_profiles_capture_old_handle ON public.profiles;
CREATE TRIGGER trg_profiles_capture_old_handle
AFTER UPDATE OF username ON public.profiles
FOR EACH ROW
WHEN (NEW.username IS DISTINCT FROM OLD.username)
EXECUTE FUNCTION public.capture_retired_profile_username();

-- The previous signup function applied the ASCII allowlist BEFORE lower(),
-- dropping uppercase initials. Restrict repair to accounts with:
-- (a) no explicit username in original auth metadata,
-- (b) original registration name unchanged from current profile display,
-- (c) current handle exactly equals the old generator's result,
-- (d) a unique, available corrected name-derived handle.
DO $migration$
DECLARE
  rec record;
  v_updated integer;
BEGIN
  FOR rec IN
    WITH inputs AS (
      SELECT p.id,p.username,p.display_name,
        COALESCE(
          a.raw_user_meta_data->>'display_name',
          a.raw_user_meta_data->>'full_name',
          a.raw_user_meta_data->>'name',
          split_part(coalesce(a.email,''),'@',1)
        ) AS registration_name,
        a.raw_user_meta_data->>'username' AS registration_username
      FROM public.profiles p JOIN auth.users a ON a.id=p.id
    ),
    transformed AS (
      SELECT id,username,display_name,registration_name,registration_username,
        LEFT(BTRIM(
          LOWER(REGEXP_REPLACE(COALESCE(registration_name,'player'),'[^a-z0-9_]+','_','g'))
        ,'_'),16) AS broken_handle,
        LEFT(BTRIM(
          REGEXP_REPLACE(LOWER(COALESCE(registration_name,'player')),'[^a-z0-9_]+','_','g')
        ,'_'),16) AS repaired_handle
      FROM inputs
    )
    SELECT * FROM transformed
    WHERE registration_username IS NULL AND registration_name=display_name
      AND username=broken_handle AND repaired_handle<>broken_handle
      AND length(repaired_handle)>=3
    ORDER BY id
  LOOP
    -- Fail the full transaction rather than silently skip any real account.
    IF EXISTS (
      SELECT 1 FROM public.profiles x
      WHERE lower(x.username)=lower(rec.repaired_handle) AND x.id<>rec.id
    ) OR EXISTS(
      SELECT 1 FROM public.profile_username_aliases x
      WHERE x.alias_username=rec.repaired_handle AND x.user_id<>rec.id
    ) THEN
      RAISE EXCEPTION 'historic_handle_collision_detected';
    END IF;
    UPDATE public.profiles SET username=rec.repaired_handle
    WHERE id=rec.id AND username=rec.username;
    GET DIAGNOSTICS v_updated=ROW_COUNT;
    IF v_updated<>1 THEN RAISE EXCEPTION 'historic_handle_conflict_on_update'; END IF;
  END LOOP;
END;
$migration$;

COMMIT;

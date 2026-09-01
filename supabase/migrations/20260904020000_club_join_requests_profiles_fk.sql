-- Migration: 20260904020000_club_join_requests_profiles_fk.sql
-- Purpose: declare the confirmed club_join_requests.user_id -> profiles.id FK so
-- PostgREST can resolve profiles:profiles(...) and profiles:user_id(...) embeds
-- without throwing PGRST200 / relationship errors.
--
-- Ordering / failure behavior: this migration must run after profiles and
-- club_join_requests exist. It reports orphan rows before changing schema and
-- raises if any exist. Independent of M2 and M5.
--
-- Verification after owner application: inspect pg_constraint for
-- club_join_requests_profiles_user_id_fkey and query
-- club_join_requests?select=id,profiles:profiles(display_name,avatar_url)&limit=1.

DO $$
DECLARE
  orphan_count bigint;
  existing_constraint boolean;
  constraint_is_expected boolean;
BEGIN
  -- Read-only preflight. Never silently delete or rewrite orphan rows.
  SELECT count(*)
    INTO orphan_count
    FROM public.club_join_requests cjr
    LEFT JOIN public.profiles p ON p.id = cjr.user_id
   WHERE p.id IS NULL;

  RAISE NOTICE 'club_join_requests orphan user_id rows before FK: %', orphan_count;
  IF orphan_count > 0 THEN
    RAISE EXCEPTION
      'Refusing club_join_requests FK: % orphan user_id row(s) require owner review',
      orphan_count;
  END IF;

  SELECT EXISTS (
    SELECT 1
      FROM pg_constraint c
      JOIN pg_class rel ON rel.oid = c.conrelid
      JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
     WHERE c.conname = 'club_join_requests_profiles_user_id_fkey'
       AND nsp.nspname = 'public'
       AND rel.relname = 'club_join_requests'
  )
    INTO existing_constraint;

  IF existing_constraint THEN
    SELECT EXISTS (
      SELECT 1
        FROM pg_constraint c
        JOIN pg_class rel ON rel.oid = c.conrelid
        JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
        JOIN pg_class ref_rel ON ref_rel.oid = c.confrelid
        JOIN pg_namespace ref_nsp ON ref_nsp.oid = ref_rel.relnamespace
       WHERE c.conname = 'club_join_requests_profiles_user_id_fkey'
         AND nsp.nspname = 'public'
         AND rel.relname = 'club_join_requests'
         AND ref_nsp.nspname = 'public'
         AND ref_rel.relname = 'profiles'
         AND c.contype = 'f'
    )
      INTO constraint_is_expected;

    IF NOT constraint_is_expected THEN
      RAISE EXCEPTION
        'Constraint name club_join_requests_profiles_user_id_fkey already exists with an unexpected definition';
    END IF;
  ELSE
    ALTER TABLE public.club_join_requests
      ADD CONSTRAINT club_join_requests_profiles_user_id_fkey
      FOREIGN KEY (user_id)
      REFERENCES public.profiles(id)
      ON DELETE CASCADE
      NOT VALID;
  END IF;
END
$$;

ALTER TABLE public.club_join_requests
  VALIDATE CONSTRAINT club_join_requests_profiles_user_id_fkey;

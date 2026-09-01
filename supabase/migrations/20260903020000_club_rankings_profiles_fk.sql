-- Migration: 20260903020000_club_rankings_profiles_fk.sql
-- Purpose: declare the confirmed club_rankings.user_id -> profiles.id FK so
-- PostgREST can resolve profiles:profiles(...) embeds used by Rankings.
--
-- Ordering / failure behavior: this migration must run after profiles and
-- club_rankings exist. It deliberately reports orphan rows before changing the
-- schema and raises instead of deleting or repairing them. If the orphan report
-- is non-zero, stop, investigate, and rerun only after an owner-approved data
-- correction. It is independent of M2, M4, and M5.
--
-- Verification after owner application: inspect pg_constraint for
-- club_rankings_profiles_user_id_fkey and run the Rankings embed probe from
-- OWNER-APPLY-RUNBOOK.md. A successful constraint validation is not proof that
-- RLS or the published application has been verified.

DO $$
DECLARE
  orphan_count bigint;
  existing_constraint boolean;
  constraint_is_expected boolean;
BEGIN
  -- Read-only preflight. Never silently delete or rewrite orphan rows.
  SELECT count(*)
    INTO orphan_count
    FROM public.club_rankings cr
    LEFT JOIN public.profiles p ON p.id = cr.user_id
   WHERE p.id IS NULL;

  RAISE NOTICE 'club_rankings orphan user_id rows before FK: %', orphan_count;
  IF orphan_count > 0 THEN
    RAISE EXCEPTION
      'Refusing club_rankings FK: % orphan user_id row(s) require owner review',
      orphan_count;
  END IF;

  SELECT EXISTS (
    SELECT 1
      FROM pg_constraint c
      JOIN pg_class rel ON rel.oid = c.conrelid
      JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
     WHERE c.conname = 'club_rankings_profiles_user_id_fkey'
       AND nsp.nspname = 'public'
       AND rel.relname = 'club_rankings'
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
       WHERE c.conname = 'club_rankings_profiles_user_id_fkey'
         AND nsp.nspname = 'public'
         AND rel.relname = 'club_rankings'
         AND ref_nsp.nspname = 'public'
         AND ref_rel.relname = 'profiles'
         AND c.contype = 'f'
    )
      INTO constraint_is_expected;

    IF NOT constraint_is_expected THEN
      RAISE EXCEPTION
        'Constraint name club_rankings_profiles_user_id_fkey already exists with an unexpected definition';
    END IF;
  ELSE
    ALTER TABLE public.club_rankings
      ADD CONSTRAINT club_rankings_profiles_user_id_fkey
      FOREIGN KEY (user_id)
      REFERENCES public.profiles(id)
      ON DELETE CASCADE
      -- CASCADE, not RESTRICT: all 20 existing foreign keys to public.profiles use
      -- CASCADE (12) or SET NULL/DEFAULT (8); none uses RESTRICT. user_id is NOT NULL,
      -- so SET NULL is not available. RESTRICT would make a profile row undeletable once
      -- the player holds any row here, silently breaking the account-deletion purge that
      -- src/routes/settings.data.delete.tsx requests. Corrected by the coordinator.
      NOT VALID;
  END IF;
END
$$;

ALTER TABLE public.club_rankings
  VALIDATE CONSTRAINT club_rankings_profiles_user_id_fkey;

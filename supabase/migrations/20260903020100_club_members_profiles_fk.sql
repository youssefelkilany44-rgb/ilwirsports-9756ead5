-- Migration: 20260903020100_club_members_profiles_fk.sql
-- CONDITIONAL MIGRATION: Apply ONLY if the §12 diagnostic shows club_members has no FK to profiles.
-- The diagnostic is owner-gated because this workspace cannot query the live database
-- information_schema.
--
-- Purpose: declare club_members.user_id -> profiles.id for the Crew
-- profiles:profiles(...) embed, if and only if that relationship is absent.
--
-- Ordering / failure behavior: run after profiles and club_members exist and
-- only after the §12 diagnostic has proved the FK is absent. This migration
-- reports orphan rows read-only and raises on any orphan; it never deletes or
-- rewrites data. If the FK already exists, it validates the expected named
-- constraint and makes no schema change.
--
-- Verification after owner application: inspect pg_constraint and run the Crew
-- embed probe from OWNER-APPLY-RUNBOOK.md. If the §12 result says the FK exists,
-- do not apply this file.

DO $$
DECLARE
  orphan_count bigint;
  existing_constraint boolean;
  constraint_is_expected boolean;
BEGIN
  -- Read-only preflight. Never silently delete or repair orphan memberships.
  SELECT count(*)
    INTO orphan_count
    FROM public.club_members cm
    LEFT JOIN public.profiles p ON p.id = cm.user_id
   WHERE p.id IS NULL;

  RAISE NOTICE 'club_members orphan user_id rows before FK: %', orphan_count;
  IF orphan_count > 0 THEN
    RAISE EXCEPTION
      'Refusing club_members FK: % orphan user_id row(s) require owner review',
      orphan_count;
  END IF;

  SELECT EXISTS (
    SELECT 1
      FROM pg_constraint c
      JOIN pg_class rel ON rel.oid = c.conrelid
      JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
     WHERE c.conname = 'club_members_profiles_user_id_fkey'
       AND nsp.nspname = 'public'
       AND rel.relname = 'club_members'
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
       WHERE c.conname = 'club_members_profiles_user_id_fkey'
         AND nsp.nspname = 'public'
         AND rel.relname = 'club_members'
         AND ref_nsp.nspname = 'public'
         AND ref_rel.relname = 'profiles'
         AND c.contype = 'f'
    )
      INTO constraint_is_expected;

    IF NOT constraint_is_expected THEN
      RAISE EXCEPTION
        'Constraint name club_members_profiles_user_id_fkey already exists with an unexpected definition';
    END IF;
  ELSE
    ALTER TABLE public.club_members
      ADD CONSTRAINT club_members_profiles_user_id_fkey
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

ALTER TABLE public.club_members
  VALIDATE CONSTRAINT club_members_profiles_user_id_fkey;

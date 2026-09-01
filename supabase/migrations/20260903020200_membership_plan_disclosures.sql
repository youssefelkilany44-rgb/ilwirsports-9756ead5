-- Migration: 20260903020200_membership_plan_disclosures.sql
-- Purpose: add stored sources for paid club-product disclosures required by
-- FR-027 and Principle X: recipient, refund policy, cancellation policy, and
-- expiry rule.
--
-- Deliberate types: recipient is constrained text because the product has a
-- small, explicit recipient vocabulary (`club`, `organizer`, or `ILWIR`) and must
-- not accept an arbitrary payer destination. The three policy/rule fields are nullable
-- text because existing
-- plans may not have an authored disclosure; NULL means the client must not
-- render that claim. expiry_rule is explanatory policy text, not a substitute
-- for club_memberships.expires_at, which remains the operational expiry value.
--
-- Ordering / failure behavior: club_membership_plans must already exist. The
-- default recipient is 'club' because this table is the club membership
-- product; an existing plan is never charged or rewritten by this migration.
-- If a column or constraint with the chosen name already exists, the guarded
-- blocks leave it in place. Review incompatible pre-existing definitions before
-- applying rather than relying on a silent no-op.
--
-- Verification after owner application: inspect information_schema.columns and
-- pg_constraint, then verify that an active plan can expose only stored policy
-- text through the existing plans_read_active_or_admin RLS policy. No paid UI
-- claim is verified by this migration alone.

ALTER TABLE public.club_membership_plans
  ADD COLUMN IF NOT EXISTS recipient text NOT NULL DEFAULT 'club';

ALTER TABLE public.club_membership_plans
  ADD COLUMN IF NOT EXISTS refund_policy text;

ALTER TABLE public.club_membership_plans
  ADD COLUMN IF NOT EXISTS cancellation_policy text;

ALTER TABLE public.club_membership_plans
  ADD COLUMN IF NOT EXISTS expiry_rule text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint c
      JOIN pg_class rel ON rel.oid = c.conrelid
      JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
     WHERE c.conname = 'club_membership_plans_recipient_check'
       AND nsp.nspname = 'public'
       AND rel.relname = 'club_membership_plans'
  ) THEN
    ALTER TABLE public.club_membership_plans
      ADD CONSTRAINT club_membership_plans_recipient_check
      CHECK (recipient IN ('club', 'organizer', 'ILWIR'));
  END IF;
END
$$;

-- RLS is table-scoped in PostgreSQL, not column-scoped. This policy is a
-- defense-in-depth named policy for the newly disclosed values: it repeats the
-- existing active-or-admin rule and does not widen visibility. The existing
-- plans_read_active_or_admin policy remains the effective equivalent for
-- clients created before this migration.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_policies
     WHERE schemaname = 'public'
       AND tablename = 'club_membership_plans'
       AND policyname = 'plans_disclosure_read_active_or_admin'
  ) THEN
    CREATE POLICY plans_disclosure_read_active_or_admin
      ON public.club_membership_plans FOR SELECT
      TO anon, authenticated
      USING (active OR public.is_club_admin(club_id, auth.uid()));
  END IF;
END
$$;

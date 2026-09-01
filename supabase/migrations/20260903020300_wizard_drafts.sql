-- Migration: 20260903020300_wizard_drafts.sql
-- Purpose: server-side, per-user draft storage for the club (11-step) and team
-- (8-step) wizards. The JSON payload survives browser close and is not
-- localStorage, as required by FR-112, FR-119b, and research R5.
--
-- Design decisions: one current row per user + wizard key avoids stale drafts
-- and gives resume a deterministic target. wizard_key is constrained to the
-- two C6 consumers. data is an object so partial form fields can be merged.
-- Drafts expire 30 days after the last write; the trigger refreshes expires_at
-- on every insert/update. A successful final submission must delete the draft;
-- a failed submission leaves it available for recovery. No automatic delete is
-- performed here, so expiry cannot destroy a draft unexpectedly.
--
-- Ordering / failure behavior: profiles must exist before this migration. It
-- creates a private table and grants no access to anon. If a draft row cannot
-- reference its author, the FK rejects it; no fallback ownership is inferred.
--
-- Verification after owner application: inspect the table, unique constraint,
-- and policies; then use authenticated users with different IDs to prove each
-- user can read/write only their own row. A browser-close resume check is a
-- Phase 8/client verification, not proven by this migration.

CREATE TABLE IF NOT EXISTS public.wizard_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  wizard_key text NOT NULL
    CHECK (wizard_key IN ('club_creation', 'team_creation')),
  step_index integer NOT NULL DEFAULT 0
    CHECK (step_index >= 0),
  data jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(data) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
  CONSTRAINT wizard_drafts_user_key_unique UNIQUE (user_id, wizard_key)
);

CREATE INDEX IF NOT EXISTS wizard_drafts_expiry_idx
  ON public.wizard_drafts(expires_at);

CREATE OR REPLACE FUNCTION public.tg_touch_wizard_draft()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  NEW.expires_at = now() + interval '30 days';
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS trg_wizard_drafts_touch ON public.wizard_drafts;
CREATE TRIGGER trg_wizard_drafts_touch
  BEFORE INSERT OR UPDATE ON public.wizard_drafts
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_wizard_draft();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.wizard_drafts TO authenticated;
GRANT ALL ON public.wizard_drafts TO service_role;

ALTER TABLE public.wizard_drafts ENABLE ROW LEVEL SECURITY;

-- A draft is private to the author. This SELECT policy intentionally excludes
-- anon and never uses an unrestricted policy, so another user cannot resume it.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'wizard_drafts' AND policyname = 'wizard_drafts_select_author') THEN
    CREATE POLICY wizard_drafts_select_author
      ON public.wizard_drafts FOR SELECT TO authenticated
      USING (user_id = auth.uid());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'wizard_drafts' AND policyname = 'wizard_drafts_insert_author') THEN
    CREATE POLICY wizard_drafts_insert_author
      ON public.wizard_drafts FOR INSERT TO authenticated
      WITH CHECK (user_id = auth.uid());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'wizard_drafts' AND policyname = 'wizard_drafts_update_author') THEN
    CREATE POLICY wizard_drafts_update_author
      ON public.wizard_drafts FOR UPDATE TO authenticated
      USING (user_id = auth.uid())
      WITH CHECK (user_id = auth.uid());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'wizard_drafts' AND policyname = 'wizard_drafts_delete_author') THEN
    CREATE POLICY wizard_drafts_delete_author
      ON public.wizard_drafts FOR DELETE TO authenticated
      USING (user_id = auth.uid());
  END IF;
END
$$;

-- Migration: 20260903020400_playbook_completion.sql
-- Purpose: move playbook progress from zustand/localStorage
-- (src/lib/playbook-store.ts, key ilwir.playbook.v1) onto the user's account so
-- completion follows the user across devices (FR-131 / US10).
--
-- Design decisions: one row per user replaces the browser's completedUsers map;
-- the auth user ID is the permanent ledger key. done_plays, membership_key,
-- tier, dismissed, drops_celebrated, and last_marked preserve the existing state
-- shape needed for a client migration, while completed_at makes the permanent
-- completion event explicit. Completion is not deletable by the client: reset()
-- in the current store intentionally preserves the completion ledger. A failed
-- client migration must not erase the account record.
--
-- Ordering / failure behavior: profiles must exist first. The table is private;
-- anon receives no grants or policies. Existing localStorage remains untouched by
-- this SQL; Phase 7 client work must migrate it and then use these rows.
--
-- Verification after owner application: inspect the table and policies, then
-- sign in on two devices and verify the same user's completed state is read on
-- both. That cross-device check is not proven by this migration alone.

CREATE TABLE IF NOT EXISTS public.playbook_completion (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  tier text CHECK (tier IS NULL OR tier IN ('plus', 'pro', 'elite')),
  membership_key text,
  done_plays jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(done_plays) = 'object'),
  dismissed boolean NOT NULL DEFAULT false,
  completed boolean NOT NULL DEFAULT false,
  completed_at timestamptz,
  drops_celebrated boolean NOT NULL DEFAULT false,
  last_marked jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.tg_touch_playbook_completion()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  IF NEW.completed AND NEW.completed_at IS NULL THEN
    NEW.completed_at = now();
  END IF;
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS trg_playbook_completion_touch ON public.playbook_completion;
CREATE TRIGGER trg_playbook_completion_touch
  BEFORE INSERT OR UPDATE ON public.playbook_completion
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_playbook_completion();

GRANT SELECT, INSERT, UPDATE ON public.playbook_completion TO authenticated;
GRANT ALL ON public.playbook_completion TO service_role;

ALTER TABLE public.playbook_completion ENABLE ROW LEVEL SECURITY;

-- Completion is private to its account. Authenticated users can maintain only
-- their own row; there is deliberately no client DELETE policy because the
-- completion ledger is permanent. service_role is available for account repair.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'playbook_completion' AND policyname = 'playbook_completion_select_self') THEN
    CREATE POLICY playbook_completion_select_self
      ON public.playbook_completion FOR SELECT TO authenticated
      USING (user_id = auth.uid());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'playbook_completion' AND policyname = 'playbook_completion_insert_self') THEN
    CREATE POLICY playbook_completion_insert_self
      ON public.playbook_completion FOR INSERT TO authenticated
      WITH CHECK (user_id = auth.uid());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'playbook_completion' AND policyname = 'playbook_completion_update_self') THEN
    CREATE POLICY playbook_completion_update_self
      ON public.playbook_completion FOR UPDATE TO authenticated
      USING (user_id = auth.uid())
      WITH CHECK (user_id = auth.uid());
  END IF;
END
$$;

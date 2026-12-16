-- Migration: 20261217010000_sec_les_store_settings_public_read.sql
-- Description: Close Security finding "Whoever signs up can read every record in
--   les_store_settings".
--
-- The SELECT policy added in 20261209020000_les_settings_policy_tighten.sql is
-- `USING (true)` for authenticated, so any signed-up user reads every settings
-- row - including any admin-only key added later. Today the table holds a single
-- public row (whatsapp_number); the policy is the problem, not the data.
--
-- Fix: mark the rows that are meant to be readable by signed-in users, and gate
-- the read policy on that flag. The existing public row keeps working; any key
-- added later is private until an admin marks it public.
-- Rollback: supabase/migrations/rollback/20261217010000_sec_les_store_settings_public_read.down.sql

ALTER TABLE public.les_store_settings
  ADD COLUMN IF NOT EXISTS is_public boolean NOT NULL DEFAULT false;

UPDATE public.les_store_settings SET is_public = true WHERE key = 'whatsapp_number';

DROP POLICY IF EXISTS "les settings read" ON public.les_store_settings;

CREATE POLICY "les settings read public"
  ON public.les_store_settings FOR SELECT TO authenticated
  USING (is_public);

COMMENT ON COLUMN public.les_store_settings.is_public IS
  'True only for settings rows signed-in users may read. Everything else is admin-only.';

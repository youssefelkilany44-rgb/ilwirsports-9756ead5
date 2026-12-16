-- Rollback for 20261217010000_sec_les_store_settings_public_read.sql
-- Restores the blanket authenticated read policy and drops the flag column.
-- Loses nothing: the flag only ever duplicated the whatsapp_number row.

DROP POLICY IF EXISTS "les settings read public" ON public.les_store_settings;

CREATE POLICY "les settings read"
  ON public.les_store_settings FOR SELECT TO authenticated
  USING (true);

ALTER TABLE public.les_store_settings DROP COLUMN IF EXISTS is_public;

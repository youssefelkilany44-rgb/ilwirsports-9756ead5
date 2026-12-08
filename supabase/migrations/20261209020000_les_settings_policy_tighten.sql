-- Tighten les_store_settings read policy: the first version allowed anon
-- reads, which exposed the updated_by admin id and tripped the access-rule
-- scanner. Settings now read for signed-in users only; a public storefront
-- projection (excluding updated_by) comes when the storefront wires settings.

DROP POLICY IF EXISTS "les settings read" ON public.les_store_settings;

DO $$ BEGIN
  CREATE POLICY "les settings read" ON public.les_store_settings FOR SELECT TO authenticated USING (true);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

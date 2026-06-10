
-- Owner-scoped policies for user_id-keyed tables
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['admin_preview_prefs','ai_coach_snapshots','eta_predictions','reminder_events','preview_carts','preview_orders']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Owners manage own rows" ON public.%I', t);
    EXECUTE format($p$CREATE POLICY "Owners manage own rows" ON public.%I FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id)$p$, t);
  END LOOP;
END $$;

-- gallery_albums uses created_by
DROP POLICY IF EXISTS "Creators manage own albums" ON public.gallery_albums;
CREATE POLICY "Creators manage own albums"
  ON public.gallery_albums FOR ALL TO authenticated
  USING (auth.uid() = created_by)
  WITH CHECK (auth.uid() = created_by);

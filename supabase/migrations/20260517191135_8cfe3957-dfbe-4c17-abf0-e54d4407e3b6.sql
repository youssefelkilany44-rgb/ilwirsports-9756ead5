CREATE POLICY "venues update own host"
  ON public.venues FOR UPDATE TO authenticated
  USING (source = 'host' AND created_by = auth.uid() AND NOT is_suspended(auth.uid()))
  WITH CHECK (source = 'host' AND created_by = auth.uid());

CREATE POLICY "venues delete own host"
  ON public.venues FOR DELETE TO authenticated
  USING (source = 'host' AND created_by = auth.uid());
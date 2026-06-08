
-- Grants: Data API requires explicit GRANTs on public schema tables
GRANT SELECT ON public.venues TO anon, authenticated;
GRANT INSERT, UPDATE ON public.venues TO authenticated;
GRANT ALL ON public.venues TO service_role;

GRANT SELECT ON public.venue_sports TO anon, authenticated;
GRANT INSERT, DELETE ON public.venue_sports TO authenticated;
GRANT ALL ON public.venue_sports TO service_role;

-- RLS policies on venues
-- Public read of active, non-private venues; owners always see their own
DROP POLICY IF EXISTS "venues read public" ON public.venues;
CREATE POLICY "venues read public"
  ON public.venues FOR SELECT
  USING (
    coalesce(is_active, true) = true
    AND coalesce(is_private, false) = false
  );

DROP POLICY IF EXISTS "venues read own" ON public.venues;
CREATE POLICY "venues read own"
  ON public.venues FOR SELECT
  TO authenticated
  USING (created_by = auth.uid());

-- Authenticated users can create venues, must stamp themselves as creator
DROP POLICY IF EXISTS "venues insert own" ON public.venues;
CREATE POLICY "venues insert own"
  ON public.venues FOR INSERT
  TO authenticated
  WITH CHECK (created_by = auth.uid());

-- Owners can update their own venues
DROP POLICY IF EXISTS "venues update own" ON public.venues;
CREATE POLICY "venues update own"
  ON public.venues FOR UPDATE
  TO authenticated
  USING (created_by = auth.uid())
  WITH CHECK (created_by = auth.uid());

-- venue_sports: owner of the venue can attach/detach sports
DROP POLICY IF EXISTS "venue_sports insert by owner" ON public.venue_sports;
CREATE POLICY "venue_sports insert by owner"
  ON public.venue_sports FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.venues v
      WHERE v.id = venue_sports.venue_id AND v.created_by = auth.uid()
    )
  );

DROP POLICY IF EXISTS "venue_sports delete by owner" ON public.venue_sports;
CREATE POLICY "venue_sports delete by owner"
  ON public.venue_sports FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.venues v
      WHERE v.id = venue_sports.venue_id AND v.created_by = auth.uid()
    )
  );

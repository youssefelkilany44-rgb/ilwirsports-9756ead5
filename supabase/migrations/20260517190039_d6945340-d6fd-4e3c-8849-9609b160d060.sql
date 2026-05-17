
-- 1. Extend venues
ALTER TABLE public.venues
  ADD COLUMN IF NOT EXISTS nickname text,
  ADD COLUMN IF NOT EXISTS is_private boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS photo_url text,
  ADD COLUMN IF NOT EXISTS precision text NOT NULL DEFAULT 'exact' CHECK (precision IN ('exact','approximate','area')),
  ADD COLUMN IF NOT EXISTS area_label text;

CREATE INDEX IF NOT EXISTS idx_venues_created_by ON public.venues(created_by) WHERE source = 'host';
CREATE INDEX IF NOT EXISTS idx_venues_private ON public.venues(is_private);

-- Replace the public-read policy so private venues are hidden
DROP POLICY IF EXISTS "venues read active" ON public.venues;
CREATE POLICY "venues read active"
  ON public.venues FOR SELECT
  TO authenticated
  USING (
    (is_active = true AND COALESCE(is_private, false) = false)
    OR (COALESCE(is_private, false) = true AND created_by = auth.uid())
    OR has_role(auth.uid(), 'admin'::app_role)
  );

-- 2. Favourites table
CREATE TABLE IF NOT EXISTS public.user_favorite_venues (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  venue_id uuid NOT NULL REFERENCES public.venues(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, venue_id)
);

ALTER TABLE public.user_favorite_venues ENABLE ROW LEVEL SECURITY;

CREATE POLICY "favorites self read"
  ON public.user_favorite_venues FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "favorites self insert"
  ON public.user_favorite_venues FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "favorites self delete"
  ON public.user_favorite_venues FOR DELETE TO authenticated
  USING (user_id = auth.uid());

CREATE INDEX IF NOT EXISTS idx_user_fav_venues_user ON public.user_favorite_venues(user_id, created_at DESC);

-- 3. Storage bucket for venue photos
INSERT INTO storage.buckets (id, name, public)
VALUES ('venue-photos', 'venue-photos', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "venue-photos public read"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'venue-photos');

CREATE POLICY "venue-photos host write"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'venue-photos'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

CREATE POLICY "venue-photos host update"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'venue-photos'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

CREATE POLICY "venue-photos host delete"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'venue-photos'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

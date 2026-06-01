
-- Phase 12: Gallery & Media

-- Add tags to gallery_items
ALTER TABLE public.gallery_items
  ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS width INTEGER,
  ADD COLUMN IF NOT EXISTS height INTEGER,
  ADD COLUMN IF NOT EXISTS storage_path TEXT;
CREATE INDEX IF NOT EXISTS idx_gallery_items_tags ON public.gallery_items USING GIN(tags);
CREATE INDEX IF NOT EXISTS idx_gallery_items_album ON public.gallery_items(album_id, created_at DESC);

-- Add a public flag + sponsor_id on albums
ALTER TABLE public.gallery_albums
  ADD COLUMN IF NOT EXISTS sponsor_id UUID,
  ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS description TEXT;

-- Likes
CREATE TABLE IF NOT EXISTS public.gallery_likes (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  item_id UUID NOT NULL REFERENCES public.gallery_items(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (item_id, user_id)
);
ALTER TABLE public.gallery_likes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "likes read" ON public.gallery_likes FOR SELECT TO authenticated USING (true);
CREATE POLICY "likes insert own" ON public.gallery_likes FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "likes delete own" ON public.gallery_likes FOR DELETE TO authenticated USING (user_id = auth.uid());

-- Comments
CREATE TABLE IF NOT EXISTS public.gallery_comments (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  item_id UUID NOT NULL REFERENCES public.gallery_items(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.gallery_comments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "comments read" ON public.gallery_comments FOR SELECT TO authenticated USING (true);
CREATE POLICY "comments insert own" ON public.gallery_comments FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND NOT is_suspended(auth.uid()));
CREATE POLICY "comments delete own" ON public.gallery_comments FOR DELETE TO authenticated USING (user_id = auth.uid() OR has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'moderator'::app_role));
CREATE INDEX IF NOT EXISTS idx_gallery_comments_item ON public.gallery_comments(item_id, created_at);

-- Storage bucket for gallery media (public read)
INSERT INTO storage.buckets (id, name, public)
VALUES ('gallery-media', 'gallery-media', true)
ON CONFLICT (id) DO NOTHING;

-- Storage policies
DROP POLICY IF EXISTS "gallery-media public read" ON storage.objects;
CREATE POLICY "gallery-media public read" ON storage.objects FOR SELECT
  USING (bucket_id = 'gallery-media');

DROP POLICY IF EXISTS "gallery-media authed upload" ON storage.objects;
CREATE POLICY "gallery-media authed upload" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'gallery-media' AND auth.uid()::text = (storage.foldername(name))[1]);

DROP POLICY IF EXISTS "gallery-media owner update" ON storage.objects;
CREATE POLICY "gallery-media owner update" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'gallery-media' AND auth.uid()::text = (storage.foldername(name))[1]);

DROP POLICY IF EXISTS "gallery-media owner delete" ON storage.objects;
CREATE POLICY "gallery-media owner delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'gallery-media' AND (auth.uid()::text = (storage.foldername(name))[1] OR has_role(auth.uid(),'admin'::app_role)));

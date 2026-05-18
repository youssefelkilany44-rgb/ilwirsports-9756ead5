ALTER TABLE public.gallery_albums
  ADD COLUMN IF NOT EXISTS album_type text NOT NULL DEFAULT 'session',
  ADD COLUMN IF NOT EXISTS sport text,
  ADD COLUMN IF NOT EXISTS cover_seed text;

ALTER TABLE public.gallery_albums
  DROP CONSTRAINT IF EXISTS gallery_albums_album_type_check;

ALTER TABLE public.gallery_albums
  ADD CONSTRAINT gallery_albums_album_type_check
  CHECK (album_type IN ('session','tournament','club','brotherhood','achievement','deen'));

CREATE INDEX IF NOT EXISTS gallery_albums_album_type_idx
  ON public.gallery_albums (album_type);

CREATE INDEX IF NOT EXISTS gallery_albums_created_by_idx
  ON public.gallery_albums (created_by, created_at DESC);
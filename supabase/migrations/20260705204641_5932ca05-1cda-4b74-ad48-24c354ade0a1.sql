ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS primary_media text NOT NULL DEFAULT 'image',
  ADD COLUMN IF NOT EXISTS video_aspect numeric NULL,
  ADD COLUMN IF NOT EXISTS video_width integer NULL,
  ADD COLUMN IF NOT EXISTS video_height integer NULL;

ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_primary_media_check;
ALTER TABLE public.products
  ADD CONSTRAINT products_primary_media_check
  CHECK (primary_media IN ('image','video'));
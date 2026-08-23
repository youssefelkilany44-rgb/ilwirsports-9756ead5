-- 1:1 product thumbnail (512x512 WebP), produced by the one-link importer.
--
-- `primary_media` is the full-bleed hero (branded: obsidian padding + gold
-- frame, JPEG, longest edge 1200). Grid/card renders only ever need a square,
-- so the importer now also stores a centre-cropped 512x512 WebP and records it
-- here. Nullable on purpose: every product predating this column, and any
-- import whose thumbnail step failed, keeps working and falls back to
-- `primary_media` in the UI.

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS thumb_url text;

COMMENT ON COLUMN public.products.thumb_url IS
  '512x512 WebP 1:1 thumbnail in the store-assets bucket. NULL => fall back to primary_media.';

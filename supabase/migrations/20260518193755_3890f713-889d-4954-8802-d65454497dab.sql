ALTER TABLE public.gallery_items
  ADD COLUMN IF NOT EXISTS focal_x real,
  ADD COLUMN IF NOT EXISTS focal_y real;
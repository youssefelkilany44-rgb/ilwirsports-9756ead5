
ALTER TABLE public.products  ADD COLUMN IF NOT EXISTS spin_frames jsonb;
ALTER TABLE public.reviews   ADD COLUMN IF NOT EXISTS photo_url   text;
ALTER TABLE public.profiles  ADD COLUMN IF NOT EXISTS jersey_size text;
ALTER TABLE public.profiles  ADD COLUMN IF NOT EXISTS fit_pref    text;

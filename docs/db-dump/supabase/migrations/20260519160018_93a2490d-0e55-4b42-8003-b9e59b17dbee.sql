ALTER TABLE public.profiles_private
  ADD COLUMN IF NOT EXISTS barakah_mode boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS ramadan_auto_detect boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS friday_reminder boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS glow_mode boolean NOT NULL DEFAULT false;
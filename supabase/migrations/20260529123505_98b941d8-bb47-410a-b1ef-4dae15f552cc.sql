
ALTER TABLE public.pwa_install_config
  ADD COLUMN IF NOT EXISTS delay_seconds integer NOT NULL DEFAULT 4,
  ADD COLUMN IF NOT EXISTS min_page_views integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS every_visit boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS platform_filter text NOT NULL DEFAULT 'mobile',
  ADD COLUMN IF NOT EXISTS aggressive_mode boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS update_prompt_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS update_check_interval_seconds integer NOT NULL DEFAULT 900,
  ADD COLUMN IF NOT EXISTS update_title text NOT NULL DEFAULT 'New ILWIR SPORTS Experience Available',
  ADD COLUMN IF NOT EXISTS update_subtitle text NOT NULL DEFAULT 'Refresh to get the latest premium features and performance.';

ALTER TABLE public.pwa_install_config
  DROP CONSTRAINT IF EXISTS pwa_install_config_platform_filter_check;
ALTER TABLE public.pwa_install_config
  ADD CONSTRAINT pwa_install_config_platform_filter_check
    CHECK (platform_filter IN ('all','mobile','ios','android'));

-- Updated copy defaults to match new install card spec
UPDATE public.pwa_install_config
SET title = 'Install ILWIR SPORTS',
    subtitle = 'Experience the fastest, most immersive version of ILWIR SPORTS.'
WHERE title = 'Install ILWIR SPORTS' AND subtitle = 'Faster, full-screen, real app experience.';

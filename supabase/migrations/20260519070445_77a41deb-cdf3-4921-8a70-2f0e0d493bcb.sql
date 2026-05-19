-- Notification preferences (per-channel toggles surfaced in /settings/notifications)
ALTER TABLE public.profiles_private
  ADD COLUMN IF NOT EXISTS notif_sessions      boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS notif_clubs         boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS notif_messages      boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS notif_mentions      boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS notif_nearby        boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS notif_silent_prayer boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS notif_drops         boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS notif_achievements  boolean NOT NULL DEFAULT true;

-- Legal & consent versioning (re-accept when version bumps)
ALTER TABLE public.profiles_private
  ADD COLUMN IF NOT EXISTS terms_version_accepted   text,
  ADD COLUMN IF NOT EXISTS privacy_version_accepted text;
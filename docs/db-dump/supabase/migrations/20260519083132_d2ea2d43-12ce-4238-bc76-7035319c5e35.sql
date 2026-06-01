
ALTER TYPE public.album_visibility ADD VALUE IF NOT EXISTS 'followers_only';
ALTER TYPE public.album_visibility ADD VALUE IF NOT EXISTS 'invite_only';
ALTER TYPE public.album_visibility ADD VALUE IF NOT EXISTS 'link_access';
ALTER TYPE public.album_visibility ADD VALUE IF NOT EXISTS 'premium_only';


-- Additive: public, display-only tier indicator on profiles.
-- NEVER referenced by RLS or gating. Default 'free'.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS display_tier text NOT NULL DEFAULT 'free';

-- Constrain to known tier labels (kept as text to avoid coupling to the
-- membership_tier enum if it ever changes; mirrors its values).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profiles_display_tier_chk'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_display_tier_chk
      CHECK (display_tier IN ('free','plus','pro','elite'));
  END IF;
END$$;

-- Sync function: recompute display_tier for a single user from
-- get_active_membership_tier(). SECURITY DEFINER so triggers on
-- memberships (which has its own RLS) can write to profiles safely.
CREATE OR REPLACE FUNCTION public.sync_profile_display_tier(_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  t public.membership_tier;
BEGIN
  IF _user_id IS NULL THEN RETURN; END IF;
  SELECT public.get_active_membership_tier(_user_id) INTO t;
  UPDATE public.profiles
     SET display_tier = COALESCE(t::text, 'free')
   WHERE id = _user_id
     AND COALESCE(display_tier, '') IS DISTINCT FROM COALESCE(t::text, 'free');
END;
$$;

-- Trigger: keep profiles.display_tier in sync with memberships changes.
CREATE OR REPLACE FUNCTION public.trg_memberships_sync_display_tier()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.sync_profile_display_tier(OLD.user_id);
    RETURN OLD;
  ELSE
    PERFORM public.sync_profile_display_tier(NEW.user_id);
    IF TG_OP = 'UPDATE' AND OLD.user_id IS DISTINCT FROM NEW.user_id THEN
      PERFORM public.sync_profile_display_tier(OLD.user_id);
    END IF;
    RETURN NEW;
  END IF;
END;
$$;

DROP TRIGGER IF EXISTS memberships_sync_display_tier ON public.memberships;
CREATE TRIGGER memberships_sync_display_tier
AFTER INSERT OR UPDATE OR DELETE ON public.memberships
FOR EACH ROW EXECUTE FUNCTION public.trg_memberships_sync_display_tier();

-- One-time backfill for existing users.
UPDATE public.profiles p
   SET display_tier = COALESCE(public.get_active_membership_tier(p.id)::text, 'free')
 WHERE COALESCE(p.display_tier, '') IS DISTINCT FROM
       COALESCE(public.get_active_membership_tier(p.id)::text, 'free');

-- Additive: optional reply target on session chat messages (own-row-safe).
ALTER TABLE public.session_chat_messages
  ADD COLUMN IF NOT EXISTS reply_to_id uuid NULL
  REFERENCES public.session_chat_messages(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_session_chat_messages_reply_to
  ON public.session_chat_messages (reply_to_id)
  WHERE reply_to_id IS NOT NULL;

-- Security hardening: club governance guards.
--
-- Findings (Lovable security panel):
--  * Any club admin can promote themselves to club owner — club_members
--    "admins manage" UPDATE policy covers every row, including role changes
--    to/from 'owner'.
--  * Any club admin can mute the club owner — club_member_mutes
--    "admin manage" policy covers any target user.
--
-- Fix (mirrors guard_tournament_registration_update / guard_club_membership_self_update):
-- a BEFORE trigger restricts what a non-owner, non-platform-admin actor may
-- change; the RLS policies stay as-is and the trigger enforces role safety.

-- 1. club_members: only the club owner (clubs.owner_id) or a platform admin
--    may modify the owner's member row or change any row's role to/from
--    'owner'. Ordinary admin <-> member management is unaffected.
CREATE OR REPLACE FUNCTION public.guard_club_members_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_owner uuid;
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;
  IF public.has_role(v_actor, 'admin'::public.app_role) THEN
    RETURN NEW;
  END IF;

  SELECT owner_id INTO v_owner FROM public.clubs WHERE id = OLD.club_id;
  IF v_actor IS NOT DISTINCT FROM v_owner THEN
    RETURN NEW;
  END IF;

  IF OLD.user_id = v_owner
     OR OLD.role = 'owner'::public.club_role
     OR NEW.role = 'owner'::public.club_role
  THEN
    RAISE EXCEPTION 'club_owner_role_locked' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_club_members_update ON public.club_members;
CREATE TRIGGER guard_club_members_update
  BEFORE UPDATE ON public.club_members
  FOR EACH ROW EXECUTE FUNCTION public.guard_club_members_update();

REVOKE ALL ON FUNCTION public.guard_club_members_update() FROM PUBLIC;

-- 2. club_member_mutes: the club owner (clubs.owner_id, or a member row with
--    role 'owner') cannot be muted except by a platform admin.
CREATE OR REPLACE FUNCTION public.guard_club_member_mutes_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_owner uuid;
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  SELECT owner_id INTO v_owner FROM public.clubs WHERE id = NEW.club_id;
  IF NEW.user_id IS DISTINCT FROM v_owner
     AND NOT EXISTS (
       SELECT 1 FROM public.club_members cm
       WHERE cm.club_id = NEW.club_id
         AND cm.user_id = NEW.user_id
         AND cm.role = 'owner'::public.club_role
     ) THEN
    RETURN NEW;
  END IF;

  IF public.has_role(v_actor, 'admin'::public.app_role) THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'club_owner_mute_locked' USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS guard_club_member_mutes_write ON public.club_member_mutes;
CREATE TRIGGER guard_club_member_mutes_write
  BEFORE INSERT OR UPDATE ON public.club_member_mutes
  FOR EACH ROW EXECUTE FUNCTION public.guard_club_member_mutes_write();

REVOKE ALL ON FUNCTION public.guard_club_member_mutes_write() FROM PUBLIC;

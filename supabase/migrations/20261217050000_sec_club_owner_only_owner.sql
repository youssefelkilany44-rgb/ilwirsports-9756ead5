-- Migration: 20261217050000_sec_club_owner_only_owner.sql
-- Description: Close Security critical "Any club admin can appoint another club
--   owner" (new in the 2026-12-16 scan; not in the original 54).
--
-- Live policies before this migration (verified in the SQL editor):
--   INSERT "club_members self join":
--     (is_club_admin(club_id, auth.uid()) OR has_role(auth.uid(),'admin')
--      OR ((user_id = auth.uid()) AND role = 'member' AND club_allows_direct_join(club_id))
--      OR ((user_id = auth.uid()) AND role = 'owner'
--          AND EXISTS (SELECT 1 FROM clubs c WHERE c.id = club_members.club_id AND c.owner_id = auth.uid())))
--   UPDATE "club_members admins manage":
--     USING (is_club_admin(club_id, auth.uid()) OR has_role(auth.uid(),'admin'))
--     WITH CHECK (is_club_admin(club_id, auth.uid()) OR has_role(auth.uid(),'admin'))
-- The first branch of the INSERT check accepts any caller-supplied role, so a
-- club admin can insert an owner row for any user. The UPDATE check has the same
-- gap. Fixing only one would leave the class open.
--
-- Shape (founder's): a club admin may add and manage members but may never mint
-- or move ownership; the club's current owner may appoint any user as owner, so
-- transferring a club keeps working; a platform admin may do anything.
-- A club admin can no longer touch an existing owner row at all - intended.
-- Applied 2026-12-17 06:08 +08 in the Lovable SQL editor, insert then update, and
-- proven: club admin inserting or updating a row to owner -> 42501; the club owner
-- transferring ownership by insert or update -> succeeds.
-- Rollback: 20261217050000_sec_club_owner_only_owner.down.sql

DROP POLICY IF EXISTS "club_members self join" ON public.club_members;

CREATE POLICY "club_members self join"
  ON public.club_members FOR INSERT TO authenticated
  WITH CHECK (
    ((user_id = auth.uid()) AND role = 'member'::club_role AND public.club_allows_direct_join(club_id))
    OR (role = 'owner'::club_role AND EXISTS (
          SELECT 1 FROM public.clubs c WHERE c.id = club_members.club_id AND c.owner_id = auth.uid()))
    OR public.has_role(auth.uid(), 'admin'::app_role)
    OR (public.is_club_admin(club_id, auth.uid()) AND role <> 'owner'::club_role)
  );

-- ALTER rather than DROP + CREATE: one lock acquisition instead of two, and no
-- window in which the table has no update policy at all. This is the form that
-- was applied.
ALTER POLICY "club_members admins manage"
  ON public.club_members TO authenticated
  USING (
    public.is_club_admin(club_id, auth.uid())
    OR public.has_role(auth.uid(), 'admin'::app_role)
    OR EXISTS (SELECT 1 FROM public.clubs c WHERE c.id = club_members.club_id AND c.owner_id = auth.uid())
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR (public.is_club_admin(club_id, auth.uid()) AND role <> 'owner'::club_role)
    OR (role = 'owner'::club_role AND EXISTS (
          SELECT 1 FROM public.clubs c WHERE c.id = club_members.club_id AND c.owner_id = auth.uid()))
  );

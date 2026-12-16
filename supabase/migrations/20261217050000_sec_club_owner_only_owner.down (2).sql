-- Rollback for 20261217050000_sec_club_owner_only_owner.sql
-- Restores the live policies exactly as they were before the fix (gap included).

DROP POLICY IF EXISTS "club_members self join" ON public.club_members;

CREATE POLICY "club_members self join"
  ON public.club_members FOR INSERT TO authenticated
  WITH CHECK (
    (public.is_club_admin(club_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::app_role))
    OR ((user_id = auth.uid()) AND role = 'member'::club_role AND public.club_allows_direct_join(club_id))
    OR ((user_id = auth.uid()) AND role = 'owner'::club_role AND EXISTS (
          SELECT 1 FROM public.clubs c WHERE c.id = club_members.club_id AND c.owner_id = auth.uid()))
  );

DROP POLICY IF EXISTS "club_members admins manage" ON public.club_members;

CREATE POLICY "club_members admins manage"
  ON public.club_members FOR UPDATE TO authenticated
  USING (public.is_club_admin(club_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.is_club_admin(club_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::app_role));


-- Fix 1: Restrict club_announcements SELECT to public clubs or members
DROP POLICY IF EXISTS "ann read" ON public.club_announcements;
CREATE POLICY "ann read" ON public.club_announcements
FOR SELECT TO authenticated
USING (
  public.is_club_member(club_id, auth.uid())
  OR public.is_club_admin(club_id, auth.uid())
  OR EXISTS (SELECT 1 FROM public.clubs c WHERE c.id = club_id AND c.is_public = true)
);

-- Fix 2: Respect online_status_visibility on user_presence
DROP POLICY IF EXISTS presence_select_authenticated ON public.user_presence;
CREATE POLICY presence_select_authenticated ON public.user_presence
FOR SELECT TO authenticated
USING (
  user_id = auth.uid()
  OR EXISTS (
    SELECT 1 FROM public.profiles_private pp
    WHERE pp.id = user_presence.user_id
      AND COALESCE(pp.online_status_visibility, 'everyone') = 'everyone'
  )
);

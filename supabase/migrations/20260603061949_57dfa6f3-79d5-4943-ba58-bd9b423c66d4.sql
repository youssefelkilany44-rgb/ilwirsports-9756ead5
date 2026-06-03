
-- follows: write policies
CREATE POLICY "follows insert self" ON public.follows FOR INSERT TO authenticated
  WITH CHECK (follower_id = auth.uid());
CREATE POLICY "follows delete self" ON public.follows FOR DELETE TO authenticated
  USING (follower_id = auth.uid());

-- profiles: update own
CREATE POLICY "profiles update self" ON public.profiles FOR UPDATE TO authenticated
  USING (id = auth.uid()) WITH CHECK (id = auth.uid());

-- session_access_requests: delete own (cancel request)
CREATE POLICY "session_access_requests delete own" ON public.session_access_requests
  FOR DELETE TO authenticated
  USING (user_id = auth.uid() OR is_session_host(session_id, auth.uid()) OR has_role(auth.uid(), 'admin'::app_role));

-- session_chat_messages: update own (edit message)
CREATE POLICY "session_chat_messages update own" ON public.session_chat_messages
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- xp_events: insert self (system-awarded events)
CREATE POLICY "xp_events insert self" ON public.xp_events FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

-- club_announcements: insert/update/delete by club admins
CREATE POLICY "club_announcements insert admin" ON public.club_announcements
  FOR INSERT TO authenticated
  WITH CHECK (author_id = auth.uid() AND is_club_admin(club_id, auth.uid()));
CREATE POLICY "club_announcements update admin" ON public.club_announcements
  FOR UPDATE TO authenticated
  USING (is_club_admin(club_id, auth.uid()))
  WITH CHECK (is_club_admin(club_id, auth.uid()));
CREATE POLICY "club_announcements delete admin" ON public.club_announcements
  FOR DELETE TO authenticated
  USING (is_club_admin(club_id, auth.uid()));

-- reviews: insert/update/delete own
CREATE POLICY "reviews insert own" ON public.reviews FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());
CREATE POLICY "reviews update own" ON public.reviews FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "reviews delete own" ON public.reviews FOR DELETE TO authenticated
  USING (user_id = auth.uid());

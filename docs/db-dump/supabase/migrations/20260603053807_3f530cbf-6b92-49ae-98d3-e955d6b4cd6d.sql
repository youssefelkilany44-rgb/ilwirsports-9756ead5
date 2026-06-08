-- Restore core authenticated workflow policies that were missing after prior RLS changes.
-- This migration keeps user-owned/private rows scoped to the signed-in user,
-- session rows scoped to hosts/participants/invitees/public visibility, and
-- club management scoped to owners/admins.

-- Helper functions used by RLS policies. SECURITY DEFINER avoids recursive policy checks.
CREATE OR REPLACE FUNCTION public.is_session_participant(_session_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.session_participants sp
    WHERE sp.session_id = _session_id
      AND sp.user_id = _user_id
      AND sp.status IN ('joined'::public.participant_status, 'waitlist'::public.participant_status, 'attended'::public.participant_status)
  )
$$;

CREATE OR REPLACE FUNCTION public.is_session_host(_session_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.sessions s
    WHERE s.id = _session_id
      AND s.host_id = _user_id
  )
$$;

CREATE OR REPLACE FUNCTION public.can_view_session(_session_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.sessions s
    WHERE s.id = _session_id
      AND (
        (s.visibility = 'public'::public.session_visibility AND s.status <> 'cancelled'::public.session_status)
        OR s.host_id = _user_id
        OR public.is_session_participant(s.id, _user_id)
        OR public.has_session_invite(s.id, _user_id)
        OR EXISTS (
          SELECT 1
          FROM public.session_access_requests sar
          WHERE sar.session_id = s.id
            AND sar.user_id = _user_id
            AND sar.status IN ('pending', 'approved')
        )
      )
  )
$$;

CREATE OR REPLACE FUNCTION public.can_chat_in_session(_session_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_session_host(_session_id, _user_id)
      OR public.is_session_participant(_session_id, _user_id)
$$;

CREATE OR REPLACE FUNCTION public.is_dm_participant(_thread_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.dm_threads dt
    WHERE dt.id = _thread_id
      AND _user_id IN (dt.user_a, dt.user_b)
  )
$$;

-- sessions
DROP POLICY IF EXISTS "sessions read public anon" ON public.sessions;
DROP POLICY IF EXISTS "sessions read authenticated" ON public.sessions;
DROP POLICY IF EXISTS "sessions insert own host" ON public.sessions;
DROP POLICY IF EXISTS "sessions update own host" ON public.sessions;
DROP POLICY IF EXISTS "sessions delete own host" ON public.sessions;

CREATE POLICY "sessions read public anon"
  ON public.sessions FOR SELECT TO anon
  USING (visibility = 'public'::public.session_visibility AND status <> 'cancelled'::public.session_status);

CREATE POLICY "sessions read authenticated"
  ON public.sessions FOR SELECT TO authenticated
  USING (public.can_view_session(id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "sessions insert own host"
  ON public.sessions FOR INSERT TO authenticated
  WITH CHECK (host_id = auth.uid());

CREATE POLICY "sessions update own host"
  ON public.sessions FOR UPDATE TO authenticated
  USING (host_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (host_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "sessions delete own host"
  ON public.sessions FOR DELETE TO authenticated
  USING (host_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role));

-- session_participants
DROP POLICY IF EXISTS "participants read" ON public.session_participants;
DROP POLICY IF EXISTS "participants read relevant" ON public.session_participants;
DROP POLICY IF EXISTS "participants insert own" ON public.session_participants;
DROP POLICY IF EXISTS "participants update own or host" ON public.session_participants;
DROP POLICY IF EXISTS "participants delete own or host" ON public.session_participants;

CREATE POLICY "participants read relevant"
  ON public.session_participants FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_session_host(session_id, auth.uid()) OR public.can_view_session(session_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "participants insert own"
  ON public.session_participants FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() OR public.is_session_host(session_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "participants update own or host"
  ON public.session_participants FOR UPDATE TO authenticated
  USING (user_id = auth.uid() OR public.is_session_host(session_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (user_id = auth.uid() OR public.is_session_host(session_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "participants delete own or host"
  ON public.session_participants FOR DELETE TO authenticated
  USING (user_id = auth.uid() OR public.is_session_host(session_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role));

-- session_access_requests
DROP POLICY IF EXISTS "Requester can view own access requests" ON public.session_access_requests;
DROP POLICY IF EXISTS "Host can view session access requests" ON public.session_access_requests;
DROP POLICY IF EXISTS "Requester can create access request" ON public.session_access_requests;
DROP POLICY IF EXISTS "Host can decide access requests" ON public.session_access_requests;
DROP POLICY IF EXISTS "Requester can cancel own request" ON public.session_access_requests;
DROP POLICY IF EXISTS "access_requests read relevant" ON public.session_access_requests;
DROP POLICY IF EXISTS "access_requests insert own" ON public.session_access_requests;
DROP POLICY IF EXISTS "access_requests update requester or host" ON public.session_access_requests;

CREATE POLICY "access_requests read relevant"
  ON public.session_access_requests FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_session_host(session_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "access_requests insert own"
  ON public.session_access_requests FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "access_requests update requester or host"
  ON public.session_access_requests FOR UPDATE TO authenticated
  USING (user_id = auth.uid() OR public.is_session_host(session_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (user_id = auth.uid() OR public.is_session_host(session_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role));

-- session_invites
DROP POLICY IF EXISTS "session_invites read relevant" ON public.session_invites;
DROP POLICY IF EXISTS "session_invites insert host" ON public.session_invites;
DROP POLICY IF EXISTS "session_invites update host" ON public.session_invites;
DROP POLICY IF EXISTS "session_invites delete host" ON public.session_invites;

CREATE POLICY "session_invites read relevant"
  ON public.session_invites FOR SELECT TO authenticated
  USING (invited_user_id = auth.uid() OR public.is_session_host(session_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "session_invites insert host"
  ON public.session_invites FOR INSERT TO authenticated
  WITH CHECK (public.is_session_host(session_id, auth.uid()) OR invited_user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "session_invites update host"
  ON public.session_invites FOR UPDATE TO authenticated
  USING (public.is_session_host(session_id, auth.uid()) OR invited_user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.is_session_host(session_id, auth.uid()) OR invited_user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "session_invites delete host"
  ON public.session_invites FOR DELETE TO authenticated
  USING (public.is_session_host(session_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role));

-- session_chat_messages
DROP POLICY IF EXISTS "chat read participants" ON public.session_chat_messages;
DROP POLICY IF EXISTS "chat send participants" ON public.session_chat_messages;
DROP POLICY IF EXISTS "chat delete own" ON public.session_chat_messages;
DROP POLICY IF EXISTS "session_chat read participants" ON public.session_chat_messages;
DROP POLICY IF EXISTS "session_chat send participants" ON public.session_chat_messages;
DROP POLICY IF EXISTS "session_chat delete own" ON public.session_chat_messages;

CREATE POLICY "session_chat read participants"
  ON public.session_chat_messages FOR SELECT TO authenticated
  USING (public.can_chat_in_session(session_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "session_chat send participants"
  ON public.session_chat_messages FOR INSERT TO authenticated
  WITH CHECK ((user_id = auth.uid() AND public.can_chat_in_session(session_id, auth.uid())) OR public.is_session_host(session_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "session_chat delete own"
  ON public.session_chat_messages FOR DELETE TO authenticated
  USING (user_id = auth.uid() OR public.is_session_host(session_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role));

-- session_chat_reads
DROP POLICY IF EXISTS "reads read" ON public.session_chat_reads;
DROP POLICY IF EXISTS "reads write own" ON public.session_chat_reads;
DROP POLICY IF EXISTS "reads update own" ON public.session_chat_reads;
DROP POLICY IF EXISTS "session_chat_reads read relevant" ON public.session_chat_reads;
DROP POLICY IF EXISTS "session_chat_reads insert own" ON public.session_chat_reads;
DROP POLICY IF EXISTS "session_chat_reads update own" ON public.session_chat_reads;

CREATE POLICY "session_chat_reads read relevant"
  ON public.session_chat_reads FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_session_host(session_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "session_chat_reads insert own"
  ON public.session_chat_reads FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND public.can_chat_in_session(session_id, auth.uid()));

CREATE POLICY "session_chat_reads update own"
  ON public.session_chat_reads FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid() AND public.can_chat_in_session(session_id, auth.uid()));

-- clubs and club_members
DROP POLICY IF EXISTS "clubs read" ON public.clubs;
DROP POLICY IF EXISTS "clubs insert own" ON public.clubs;
DROP POLICY IF EXISTS "clubs update owner/admin" ON public.clubs;
DROP POLICY IF EXISTS "clubs delete owner/admin" ON public.clubs;
DROP POLICY IF EXISTS "club_members read" ON public.club_members;
DROP POLICY IF EXISTS "club_members self join" ON public.club_members;
DROP POLICY IF EXISTS "club_members admins manage" ON public.club_members;
DROP POLICY IF EXISTS "club_members self leave" ON public.club_members;

CREATE POLICY "clubs read"
  ON public.clubs FOR SELECT TO authenticated
  USING (is_public = true OR owner_id = auth.uid() OR public.is_club_member(id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "clubs insert own"
  ON public.clubs FOR INSERT TO authenticated
  WITH CHECK (owner_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "clubs update owner/admin"
  ON public.clubs FOR UPDATE TO authenticated
  USING (owner_id = auth.uid() OR public.is_club_admin(id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (owner_id = auth.uid() OR public.is_club_admin(id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "clubs delete owner/admin"
  ON public.clubs FOR DELETE TO authenticated
  USING (owner_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "club_members read"
  ON public.club_members FOR SELECT TO authenticated
  USING (true);

CREATE POLICY "club_members self join"
  ON public.club_members FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() OR public.is_club_admin(club_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "club_members admins manage"
  ON public.club_members FOR UPDATE TO authenticated
  USING (public.is_club_admin(club_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.is_club_admin(club_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "club_members self leave"
  ON public.club_members FOR DELETE TO authenticated
  USING (user_id = auth.uid() OR public.is_club_admin(club_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role));

-- direct messages
DROP POLICY IF EXISTS "dm_threads read own" ON public.dm_threads;
DROP POLICY IF EXISTS "dm_threads insert own" ON public.dm_threads;
DROP POLICY IF EXISTS "dm_threads update own" ON public.dm_threads;
DROP POLICY IF EXISTS "dm_messages read own thread" ON public.dm_messages;
DROP POLICY IF EXISTS "dm_messages insert own thread" ON public.dm_messages;
DROP POLICY IF EXISTS "dm_messages update own" ON public.dm_messages;
DROP POLICY IF EXISTS "dm_messages delete own" ON public.dm_messages;
DROP POLICY IF EXISTS "dm_reads read own thread" ON public.dm_reads;
DROP POLICY IF EXISTS "dm_reads insert own" ON public.dm_reads;
DROP POLICY IF EXISTS "dm_reads update own" ON public.dm_reads;

CREATE POLICY "dm_threads read own"
  ON public.dm_threads FOR SELECT TO authenticated
  USING (auth.uid() IN (user_a, user_b) OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "dm_threads insert own"
  ON public.dm_threads FOR INSERT TO authenticated
  WITH CHECK (auth.uid() IN (user_a, user_b) OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "dm_threads update own"
  ON public.dm_threads FOR UPDATE TO authenticated
  USING (auth.uid() IN (user_a, user_b) OR public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (auth.uid() IN (user_a, user_b) OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "dm_messages read own thread"
  ON public.dm_messages FOR SELECT TO authenticated
  USING (public.is_dm_participant(thread_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "dm_messages insert own thread"
  ON public.dm_messages FOR INSERT TO authenticated
  WITH CHECK ((sender_id = auth.uid() AND public.is_dm_participant(thread_id, auth.uid())) OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "dm_messages update own"
  ON public.dm_messages FOR UPDATE TO authenticated
  USING (sender_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (sender_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "dm_messages delete own"
  ON public.dm_messages FOR DELETE TO authenticated
  USING (sender_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "dm_reads read own thread"
  ON public.dm_reads FOR SELECT TO authenticated
  USING (public.is_dm_participant(thread_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "dm_reads insert own"
  ON public.dm_reads FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND public.is_dm_participant(thread_id, auth.uid()));

CREATE POLICY "dm_reads update own"
  ON public.dm_reads FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid() AND public.is_dm_participant(thread_id, auth.uid()));

-- Deen bookmarks
DROP POLICY IF EXISTS "dua_bookmarks read own" ON public.dua_bookmarks;
DROP POLICY IF EXISTS "dua_bookmarks insert own" ON public.dua_bookmarks;
DROP POLICY IF EXISTS "dua_bookmarks delete own" ON public.dua_bookmarks;

CREATE POLICY "dua_bookmarks read own"
  ON public.dua_bookmarks FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "dua_bookmarks insert own"
  ON public.dua_bookmarks FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "dua_bookmarks delete own"
  ON public.dua_bookmarks FOR DELETE TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role));

-- XP, rewards, achievements, weekly plans
DROP POLICY IF EXISTS "xp_events read own" ON public.xp_events;
DROP POLICY IF EXISTS "reward_unlocks read own" ON public.reward_unlocks;
DROP POLICY IF EXISTS "user_achievements read own" ON public.user_achievements;
DROP POLICY IF EXISTS "user_achievements insert own" ON public.user_achievements;
DROP POLICY IF EXISTS "weekly_plans read own" ON public.weekly_plans;
DROP POLICY IF EXISTS "weekly_plans insert own" ON public.weekly_plans;
DROP POLICY IF EXISTS "weekly_plans update own" ON public.weekly_plans;
DROP POLICY IF EXISTS "weekly_milestone_unlocks read own" ON public.weekly_milestone_unlocks;
DROP POLICY IF EXISTS "weekly_milestone_unlocks insert own" ON public.weekly_milestone_unlocks;
DROP POLICY IF EXISTS "plan_completions read own" ON public.plan_item_completions;
DROP POLICY IF EXISTS "plan_completions insert own" ON public.plan_item_completions;

CREATE POLICY "xp_events read own"
  ON public.xp_events FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "reward_unlocks read own"
  ON public.reward_unlocks FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "user_achievements read own"
  ON public.user_achievements FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "user_achievements insert own"
  ON public.user_achievements FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "weekly_plans read own"
  ON public.weekly_plans FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "weekly_plans insert own"
  ON public.weekly_plans FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "weekly_plans update own"
  ON public.weekly_plans FOR UPDATE TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "weekly_milestone_unlocks read own"
  ON public.weekly_milestone_unlocks FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "weekly_milestone_unlocks insert own"
  ON public.weekly_milestone_unlocks FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "plan_completions read own"
  ON public.plan_item_completions FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "plan_completions insert own"
  ON public.plan_item_completions FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role));
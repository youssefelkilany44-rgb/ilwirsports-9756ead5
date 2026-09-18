-- =============================================================================
-- 20260918110000_session_chat_rls_narrow.sql — bind session chat to the
-- canonical unlock authority (P1).
-- =============================================================================
--
-- PROBLEM
--   Two policy generations coexisted with OR semantics. The broad generation
--   (20260603, via can_chat_in_session = host OR ANY participant row incl.
--   waitlisted, unpaid, no window/status check) OR'd around the narrow
--   generation (20260521, via is_session_unlocked / is_session_chat_open).
--   Result: waitlisted/unpaid players could read AND send chat, and
--   cancelled-session chat stayed postable, bypassing the client gate over
--   direct PostgREST.
--
-- FIX (no policy dropped — narrowing is done inside the shared predicate,
-- so no legitimate access path can be orphaned):
--   1. can_chat_in_session now delegates to is_session_unlocked
--      (host OR joined/attended + paid-or-free). All five policy usages
--      (messages read/send, reads read/insert/update) narrow atomically.
--   2. The messages SEND policy additionally requires is_session_chat_open
--      (live session, chat not read-only/locked/ended, sender not
--      blocked/removed). Sending is strictly narrower than reading.
--   3. Reactions read/write narrow from is_session_participant to
--      is_session_unlocked (a user who cannot read chat cannot react).
--   4. Host/admin bypasses, delete-own, and host-moderation policies are
--      unchanged. The 20260521 narrow policies stay (OR of narrow+narrow).
--
-- Required matrix after this migration:
--   host → read + send (while chat open) + moderate; paid approved joined →
--   read + send; free joined → read + send; paid pending/unpaid → neither;
--   waitlisted → neither; left → no send; kicked/removed/blocked → neither;
--   cancelled/ended/locked chat → no send; admin → via existing bypasses.
--
-- Forward-only.
-- =============================================================================

-- 1. Narrow the shared predicate to the canonical unlock authority.
CREATE OR REPLACE FUNCTION public.can_chat_in_session(_session_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_session_unlocked(_session_id, _user_id)
$$;

-- 2. Sending requires the chat to actually be open (window, moderation,
--    session liveness) — strictly narrower than the read predicate.
DROP POLICY IF EXISTS "session_chat send participants" ON public.session_chat_messages;
CREATE POLICY "session_chat send participants"
  ON public.session_chat_messages FOR INSERT TO authenticated
  WITH CHECK ((
    user_id = auth.uid()
    AND public.is_session_chat_open(session_id, auth.uid())
  ) OR public.is_session_host(session_id, auth.uid())
     OR public.has_role(auth.uid(), 'admin'::public.app_role));

-- 3. Reactions follow read access: no read, no react.
DROP POLICY IF EXISTS "reactions read" ON public.session_chat_reactions;
CREATE POLICY "reactions read" ON public.session_chat_reactions FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.session_chat_messages m
  WHERE m.id = message_id AND (
    public.is_session_unlocked(m.session_id, auth.uid())
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
  )
));
DROP POLICY IF EXISTS "reactions write own" ON public.session_chat_reactions;
CREATE POLICY "reactions write own" ON public.session_chat_reactions FOR INSERT TO authenticated
WITH CHECK (
  user_id = auth.uid()
  AND EXISTS (
    SELECT 1 FROM public.session_chat_messages m
    WHERE m.id = message_id AND (
      public.is_session_chat_open(m.session_id, auth.uid())
      OR public.has_role(auth.uid(), 'admin'::public.app_role)
    )
  )
);

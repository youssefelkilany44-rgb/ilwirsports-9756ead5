-- Harden the unified unlock predicate and chat RLS.
-- 1. Lock execute privileges so anon/public cannot invoke the SECURITY DEFINER
--    helpers; only authenticated sessions need them.
REVOKE EXECUTE ON FUNCTION public.is_session_unlocked(uuid, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.can_access_session_chat(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_session_unlocked(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_session_chat(uuid, uuid) TO authenticated;

-- 2. Collapse the two permissive INSERT policies into a single check.
--    Previously "chat insert not suspended" (WITH CHECK NOT is_suspended) was
--    PERMISSIVE alongside "chat send participants", so they OR'd together —
--    a non-suspended user could insert a row for ANY session, bypassing the
--    unlock predicate. Combine into one policy that requires all three
--    invariants: row owned by caller, session unlocked, caller not suspended.
DROP POLICY IF EXISTS "chat insert not suspended" ON public.session_chat_messages;
DROP POLICY IF EXISTS "chat send participants" ON public.session_chat_messages;

CREATE POLICY "chat send participants"
  ON public.session_chat_messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND public.can_access_session_chat(session_id, auth.uid())
    AND NOT public.is_suspended(auth.uid())
  );

-- 3. Re-state the SELECT policy explicitly scoped to authenticated and routed
--    through the unified predicate (idempotent — drops if it already exists).
DROP POLICY IF EXISTS "chat read participants" ON public.session_chat_messages;
CREATE POLICY "chat read participants"
  ON public.session_chat_messages
  FOR SELECT
  TO authenticated
  USING (public.can_access_session_chat(session_id, auth.uid()));
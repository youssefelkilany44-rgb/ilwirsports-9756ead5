-- Gate session chat on approved payment for paid sessions.
-- Hosts always have access. Free sessions: any joined/attended participant.
-- Paid sessions: requires participant_payments.status = 'approved'.

CREATE OR REPLACE FUNCTION public.can_access_session_chat(_session_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT
    -- Host always has access
    EXISTS (SELECT 1 FROM public.sessions s WHERE s.id = _session_id AND s.host_id = _user_id)
    OR EXISTS (
      SELECT 1
      FROM public.session_participants sp
      JOIN public.sessions s ON s.id = sp.session_id
      WHERE sp.session_id = _session_id
        AND sp.user_id = _user_id
        AND sp.status IN ('joined','attended')
        AND (
          COALESCE(s.fee_cents, 0) = 0
          OR EXISTS (
            SELECT 1 FROM public.participant_payments pp
            WHERE pp.session_id = _session_id
              AND pp.user_id = _user_id
              AND pp.status = 'approved'
          )
        )
    );
$$;

DROP POLICY IF EXISTS "chat read participants" ON public.session_chat_messages;
DROP POLICY IF EXISTS "chat send participants" ON public.session_chat_messages;

CREATE POLICY "chat read participants"
ON public.session_chat_messages
FOR SELECT TO authenticated
USING (public.can_access_session_chat(session_id, auth.uid()));

CREATE POLICY "chat send participants"
ON public.session_chat_messages
FOR INSERT TO authenticated
WITH CHECK (
  user_id = auth.uid()
  AND public.can_access_session_chat(session_id, auth.uid())
);
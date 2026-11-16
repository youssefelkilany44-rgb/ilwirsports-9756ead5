-- Spec036 R177 (16 November 2026) — host-authorized private-session access.
-- Closes policy-only paths where a requester could create/approve their own
-- access request or fabricate a personal invite. Redeem via validated
-- SECURITY DEFINER public.redeem_session_invite(token) remains supported.
-- No existing rows are removed or changed; transactional DDL only.
BEGIN;

-- A mere pending request is not permission to read a private session.
-- Preserve public/host/real participant/unrevoked personal invite/approved
-- request grants exactly as before. Existing grants/ownership are retained.
CREATE OR REPLACE FUNCTION public.can_view_session(_session_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.sessions s
    WHERE s.id = _session_id
      AND (
        (s.visibility = 'public'::public.session_visibility
          AND s.status <> 'cancelled'::public.session_status)
        OR s.host_id = _user_id
        OR public.is_session_participant(s.id, _user_id)
        OR public.has_session_invite(s.id, _user_id)
        OR EXISTS (
          SELECT 1 FROM public.session_access_requests sar
          WHERE sar.session_id = s.id
            AND sar.user_id = _user_id
            AND sar.status = 'approved'
        )
      )
  )
$$;

-- Signing in does not authorize a self-approved or pre-approved request.
DROP POLICY IF EXISTS "access_requests insert own" ON public.session_access_requests;
CREATE POLICY "access_requests insert own"
ON public.session_access_requests FOR INSERT TO authenticated
WITH CHECK (user_id = auth.uid() AND status = 'pending');

DROP POLICY IF EXISTS "access_requests update requester or host" ON public.session_access_requests;
DROP POLICY IF EXISTS "access_requests update own pending" ON public.session_access_requests;
DROP POLICY IF EXISTS "access_requests update host" ON public.session_access_requests;
CREATE POLICY "access_requests update own pending"
ON public.session_access_requests FOR UPDATE TO authenticated
USING (user_id = auth.uid() AND status IN ('pending', 'cancelled', 'rejected'))
WITH CHECK (user_id = auth.uid() AND status IN ('pending', 'cancelled'));
CREATE POLICY "access_requests update host"
ON public.session_access_requests FOR UPDATE TO authenticated
USING (public.is_session_host(session_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role))
WITH CHECK (public.is_session_host(session_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role));

-- Only the host/admin may mint or change invite grants. A self-invite row is
-- created by token-validated redeem_session_invite() as SECURITY DEFINER;
-- ordinary signed-in users must not manufacture grants or undo revocation.
DROP POLICY IF EXISTS "session_invites insert host" ON public.session_invites;
CREATE POLICY "session_invites insert host"
ON public.session_invites FOR INSERT TO authenticated
WITH CHECK (public.is_session_host(session_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS "session_invites update host" ON public.session_invites;
CREATE POLICY "session_invites update host"
ON public.session_invites FOR UPDATE TO authenticated
USING (public.is_session_host(session_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role))
WITH CHECK (public.is_session_host(session_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::public.app_role));

-- Invite redemption writes the audit link server-side after token validation.
-- Do not allow clients to insert a fake join record without the token.
DROP POLICY IF EXISTS "sij_insert_self" ON public.session_invite_joins;

COMMIT;

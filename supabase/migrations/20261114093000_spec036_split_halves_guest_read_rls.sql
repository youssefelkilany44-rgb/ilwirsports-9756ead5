-- Spec 036 R81: guest /sessions crash after A102 RLS deployment.
-- The original policy was TO anon,authenticated but referenced the
-- authenticated-only can_view_session(uuid,uuid) function in one OR branch.
-- PostgreSQL checks function EXECUTE rights during policy planning, including
-- for guest requests whose auth.uid() is null. Do not grant anon EXECUTE:
-- the existing privileged helper accepts an arbitrary user ID.
-- Preserve original public/private visibility and authenticated host/member
-- semantics, scoped to their respective roles.
BEGIN;
SET LOCAL lock_timeout = '8s';

DROP POLICY IF EXISTS split_halves_session_visibility ON public.session_split_halves;
DROP POLICY IF EXISTS split_halves_public_anon_read ON public.session_split_halves;
DROP POLICY IF EXISTS split_halves_authenticated_read ON public.session_split_halves;

CREATE POLICY split_halves_public_anon_read
ON public.session_split_halves FOR SELECT TO anon
USING (
  EXISTS (
    SELECT 1 FROM public.sessions s
    WHERE s.id = session_id
      AND s.visibility = 'public'::public.session_visibility
      AND s.status <> 'cancelled'::public.session_status
  )
);

CREATE POLICY split_halves_authenticated_read
ON public.session_split_halves FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.sessions s
    WHERE s.id = session_id
      AND (
        (s.visibility = 'public'::public.session_visibility
         AND s.status <> 'cancelled'::public.session_status)
        OR s.host_id = auth.uid()
        OR public.can_view_session(s.id, auth.uid())
      )
  )
);

-- Existing SELECT column grants remain unchanged. No anonymous privilege
-- to can_view_session, bookings, participant rows, or private session details.
COMMIT;

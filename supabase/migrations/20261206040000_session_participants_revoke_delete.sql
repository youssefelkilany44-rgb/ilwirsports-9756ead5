-- Security sweep: close the direct-DELETE hole on session_participants.
--
-- Live probe 2026-12-06 (QA fixture, tester JWT): DELETE on
-- /rest/v1/session_participants?id=eq.<own row> returned 204 and the row was
-- gone. Policy "participants delete own or host" allows user_id = auth.uid(),
-- DELETE is granted to authenticated, and no BEFORE DELETE guard exists, so a
-- raw client delete bypasses the leave/kick machinery in
-- leaveSession/kickStaffSessionParticipant (attendance preservation, seat
-- release, promotion, audit). A paid player can also erase their payment
-- linkage by deleting their row.
--
-- App impact checked: no user-facing code path deletes through the anon
-- client. Leaves go through leaveSession (supabaseAdmin), kicks through
-- kickStaffSessionParticipant (supabaseAdmin); both use the service role and
-- are unaffected. The AFTER DELETE trigger session_participants_promote keeps
-- firing for those service-role deletes.
SET lock_timeout = '8s';

REVOKE DELETE ON TABLE public.session_participants FROM PUBLIC;
REVOKE DELETE ON TABLE public.session_participants FROM anon;
REVOKE DELETE ON TABLE public.session_participants FROM authenticated;

-- Rollback: GRANT DELETE ON TABLE public.session_participants TO authenticated;

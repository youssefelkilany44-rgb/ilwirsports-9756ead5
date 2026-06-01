-- Restrict execution of session privacy / join RPCs to authenticated users only.
REVOKE EXECUTE ON FUNCTION public.join_session(uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.join_session(uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.redeem_session_invite(text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.redeem_session_invite(text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.get_session_by_invite_token(text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.get_session_by_invite_token(text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.has_session_invite(uuid, uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.has_session_invite(uuid, uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.is_session_host(uuid, uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.is_session_host(uuid, uuid) TO authenticated;

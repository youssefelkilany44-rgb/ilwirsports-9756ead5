
ALTER VIEW public.session_poll_results SET (security_invoker = true);

REVOKE EXECUTE ON FUNCTION public.close_session_poll(uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.close_session_poll(uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.issue_qr_nonce(uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.issue_qr_nonce(uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.verify_qr_scan(uuid, text, uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.verify_qr_scan(uuid, text, uuid) TO authenticated;

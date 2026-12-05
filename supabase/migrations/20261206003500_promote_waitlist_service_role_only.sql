-- promote_next_waitlist_player has no caller check. Every app caller uses the
-- service role (host-ops issueManualRefund now too) or a SECURITY DEFINER SQL
-- function, so authenticated EXECUTE is not needed.
REVOKE ALL ON FUNCTION public.promote_next_waitlist_player(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.promote_next_waitlist_player(uuid) TO service_role;

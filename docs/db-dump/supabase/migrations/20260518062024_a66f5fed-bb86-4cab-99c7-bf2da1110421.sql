REVOKE EXECUTE ON FUNCTION public.record_player_share(uuid, text, text, text, text) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.record_player_share(uuid, text, text, text, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.record_share_referral(text) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.record_share_referral(text) TO authenticated;
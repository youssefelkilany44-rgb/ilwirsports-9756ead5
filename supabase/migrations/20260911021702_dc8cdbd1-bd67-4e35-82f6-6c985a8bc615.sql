REVOKE ALL ON FUNCTION public.list_public_flex_players(uuid, uuid, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_public_flex_players(uuid, uuid, uuid[]) TO service_role;

REVOKE ALL ON FUNCTION public.list_public_flex_rating_history(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_public_flex_rating_history(uuid, integer) TO service_role;
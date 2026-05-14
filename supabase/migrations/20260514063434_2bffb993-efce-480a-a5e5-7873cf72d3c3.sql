
REVOKE EXECUTE ON FUNCTION public.deploy_store_live(text, text) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.rollback_store_version(uuid) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.process_scheduled_store_publishes() FROM anon, public, authenticated;
GRANT EXECUTE ON FUNCTION public.deploy_store_live(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rollback_store_version(uuid) TO authenticated;

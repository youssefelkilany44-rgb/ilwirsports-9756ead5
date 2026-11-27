SET lock_timeout = '8s';
DROP POLICY IF EXISTS "banner_events_insert_all" ON public.store_banner_events;
REVOKE INSERT ON public.store_banner_events FROM anon, authenticated;
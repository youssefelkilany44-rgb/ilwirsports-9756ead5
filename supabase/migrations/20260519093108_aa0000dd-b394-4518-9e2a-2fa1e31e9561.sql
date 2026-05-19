
REVOKE ALL ON FUNCTION public.enqueue_notification(uuid, public.notification_category, text, text, text, text, text, smallint, uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_notification(uuid, public.notification_category, text, text, text, text, text, smallint, uuid, jsonb) TO service_role;

REVOKE ALL ON FUNCTION public._notif_category_allowed(uuid, public.notification_category) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._notif_category_allowed(uuid, public.notification_category) TO service_role;

REVOKE ALL ON FUNCTION public.mark_notification_opened(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_notification_opened(uuid) TO authenticated;

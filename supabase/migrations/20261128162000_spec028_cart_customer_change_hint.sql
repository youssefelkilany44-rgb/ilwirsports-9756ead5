-- Notify the existing owner-scoped commerce hint when a cart changes.
-- cart_items already touches its parent cart through tg_touch_cart_activity.
BEGIN;
SET LOCAL lock_timeout = '5s';
DO $guard$
BEGIN
  IF to_regprocedure('public.notify_store_customer_change_v1()') IS NULL
    OR NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.notify_store_customer_change_v1()') AND prosecdef)
    OR NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='store_customer_change_hints_v1')
  THEN RAISE EXCEPTION 'R109 cart hint prerequisites missing'; END IF;
END
$guard$;
CREATE TRIGGER store_customer_cart_hint_v1
AFTER INSERT OR UPDATE OR DELETE ON public.carts
FOR EACH ROW EXECUTE FUNCTION public.notify_store_customer_change_v1();
COMMIT;

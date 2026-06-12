
-- 1) Helper: post a system message into the user's single support thread
CREATE OR REPLACE FUNCTION public.post_order_support_message(
  _user_id uuid,
  _order_id uuid,
  _body text
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_thread_id uuid;
  v_short text := upper(substr(_order_id::text, 1, 8));
  v_text text := 'Order #' || v_short || ': ' || _body;
BEGIN
  SELECT id INTO v_thread_id FROM public.support_threads WHERE user_id = _user_id;
  IF v_thread_id IS NULL THEN
    INSERT INTO public.support_threads (user_id, subject, status, last_message_at)
    VALUES (_user_id, 'Support request', 'open', now())
    RETURNING id INTO v_thread_id;
  END IF;

  INSERT INTO public.support_messages (thread_id, sender_id, sender_role, body)
  VALUES (v_thread_id, _user_id, 'admin', left(v_text, 4000));

  UPDATE public.support_threads
  SET last_message_at = now(),
      user_unread_count = user_unread_count + 1,
      updated_at = now()
  WHERE id = v_thread_id;
END;
$$;

REVOKE ALL ON FUNCTION public.post_order_support_message(uuid, uuid, text) FROM PUBLIC;

-- 2) Stock decrement on transition to 'paid' (idempotent via status guard)
CREATE OR REPLACE FUNCTION public.orders_decrement_stock_on_paid()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
  v_new_stock integer;
BEGIN
  IF NEW.status = 'paid' AND (OLD.status IS DISTINCT FROM 'paid') THEN
    FOR r IN
      SELECT oi.variant_id, oi.quantity, pv.stock
      FROM public.order_items oi
      JOIN public.product_variants pv ON pv.id = oi.variant_id
      WHERE oi.order_id = NEW.id
    LOOP
      v_new_stock := r.stock - r.quantity;
      IF v_new_stock < 0 THEN
        INSERT INTO public.store_audit_log (actor, action, entity, entity_id, before, after)
        VALUES (
          NEW.user_id,
          'stock_clamp_negative',
          'product_variant',
          r.variant_id,
          jsonb_build_object('stock', r.stock, 'requested_qty', r.quantity, 'order_id', NEW.id),
          jsonb_build_object('stock', 0)
        );
        v_new_stock := 0;
      END IF;
      UPDATE public.product_variants SET stock = v_new_stock WHERE id = r.variant_id;
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_decrement_stock ON public.orders;
CREATE TRIGGER trg_orders_decrement_stock
BEFORE UPDATE ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.orders_decrement_stock_on_paid();

-- 3) Auto-post to support thread on any order status change
CREATE OR REPLACE FUNCTION public.orders_post_status_to_support()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_body text;
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    v_body := CASE NEW.status::text
      WHEN 'paid' THEN 'payment confirmed ✅'
      WHEN 'pending_review' THEN 'receipt received — pending review'
      WHEN 'packed' THEN 'packed and ready to ship 📦'
      WHEN 'shipped' THEN 'shipped 🚚'
      WHEN 'delivered' THEN 'delivered 🎉'
      WHEN 'cancelled' THEN 'cancelled'
      WHEN 'refunded' THEN 'refunded'
      ELSE 'status updated to ' || NEW.status::text
    END;
    PERFORM public.post_order_support_message(NEW.user_id, NEW.id, v_body);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_post_status_support ON public.orders;
CREATE TRIGGER trg_orders_post_status_support
AFTER UPDATE ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.orders_post_status_to_support();

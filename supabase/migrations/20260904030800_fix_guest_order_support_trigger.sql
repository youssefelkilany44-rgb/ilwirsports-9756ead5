-- Migration: 20260904030800_fix_guest_order_support_trigger.sql
-- Fix S-A01: Prevent "Something went wrong" when marking guest orders packed/shipped/delivered.
-- Root cause: trg_orders_post_status_support calls post_order_support_message(NEW.user_id, NEW.id, ...)
-- where NEW.user_id IS NULL for guest orders. support_threads.user_id is NOT NULL, crashing the
-- entire order status update transaction with Postgres error 23502.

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
  -- Guest orders have no registered auth.user account or support thread; exit cleanly.
  IF _user_id IS NULL THEN
    RETURN;
  END IF;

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

CREATE OR REPLACE FUNCTION public.orders_post_status_to_support()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_body text;
BEGIN
  -- Only dispatch support message if status changed AND the order belongs to an authenticated user.
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.user_id IS NOT NULL THEN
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
  END IF;
  RETURN NEW;
END;
$$;

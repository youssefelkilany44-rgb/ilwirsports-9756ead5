-- Migration: 20260906030000_order_notification_cannot_reject_a_payment.sql
--
-- THE STORE OUTAGE, ROOT CAUSE. This is the migration that ends it.
--
-- Measured 2026-09-05: 48 orders, 2 paid, both June. Six HitPay webhooks between
-- 2026-08-20 and 2026-09-03 verified their signature and returned 200 while their
-- order stayed pending. Running the repair by hand in the SQL editor finally
-- printed the reason the handler had been swallowing:
--
--   ERROR: 42501: unauthenticated
--   CONTEXT: PL/pgSQL function public.support_messages_enforce_identity() line 7 at RAISE
--   SQL statement "INSERT INTO public.support_messages (...)"
--   PL/pgSQL function post_order_support_message(uuid,uuid,text) line 10
--
-- The chain: orders.status becoming paid fires trg_orders_post_status_support,
-- which calls post_order_support_message, which INSERTs a support message, whose
-- BEFORE INSERT trigger raises 42501 because auth.uid() IS NULL. The webhook runs
-- on the service role and carries no JWT, so auth.uid() is ALWAYS null there.
-- Every signed-in customer's payment was rejected by a chat-identity check.
--
-- The negative control is already in the data: order 55dd22bc moved to paid the
-- moment the same UPDATE was issued with an admin JWT attached, and no other
-- order moved. Identity presence is the variable; nothing else changed.
--
-- Two fixes, deliberately independent, because either alone leaves a hazard:
--   1. The notification can no longer abort the order write. This is the durable
--      one. A chat message must never be able to reject a payment, whatever
--      breaks inside it next year.
--   2. The identity check stops raising on trusted server paths, so the
--      notification is actually delivered rather than merely swallowed by fix 1.

-- ---------------------------------------------------------------------------
-- 1) A support notification can never reject the order write that triggered it.
--    The EXCEPTION block opens a subtransaction: a failed notification rolls
--    back by itself and the order status still commits.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.orders_post_status_to_support()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_body text;
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status AND NEW.user_id IS NOT NULL THEN
    v_body := CASE NEW.status::text
      WHEN 'paid' THEN 'payment confirmed'
      WHEN 'pending_review' THEN 'receipt received - pending review'
      WHEN 'packed' THEN 'packed and ready to ship'
      WHEN 'shipped' THEN 'shipped'
      WHEN 'delivered' THEN 'delivered'
      WHEN 'cancelled' THEN 'cancelled'
      WHEN 'refunded' THEN 'refunded'
      ELSE 'status updated to ' || NEW.status::text
    END;

    BEGIN
      PERFORM public.post_order_support_message(NEW.user_id, NEW.id, v_body);
    EXCEPTION WHEN OTHERS THEN
      -- Never propagate. A customer who paid keeps their paid order even if the
      -- notification path is broken. The warning lands in the Postgres log, so a
      -- failure here is still a visible one.
      RAISE WARNING '[orders] support notification failed for order %: % (SQLSTATE %)',
        NEW.id, SQLERRM, SQLSTATE;
    END;
  END IF;
  RETURN NEW;
END;
$fn$;

-- ---------------------------------------------------------------------------
-- 2) The identity guard must distinguish "no identity because this is the
--    server" from "no identity because someone is spoofing".
--
--    Its sibling support_threads_restrict_owner_updates already got this right
--    in the same original migration - it returns NEW when auth.uid() is null,
--    commented "server/service paths (no JWT) bypass". This one raised instead.
--    That single inconsistency is the whole outage.
--
--    The bypass here is narrower than the sibling's: rather than trusting every
--    null-uid caller, it trusts only a caller that set a transaction-local flag.
--    PostgREST propagates GUCs from HTTP only under the request. prefix, so no
--    web caller, anon or authenticated, can set ilwir.*. In practice the anon
--    role holds no INSERT grant on support_messages at all, so this is defence
--    in depth over an already-closed door.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.support_messages_enforce_identity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  _uid uuid := auth.uid();
  _is_staff boolean := false;
BEGIN
  IF _uid IS NULL THEN
    IF coalesce(current_setting('ilwir.system_message', true), '') = 'on' THEN
      -- System-authored order notification from a SECURITY DEFINER server path.
      -- sender_id was pinned by the caller to the order's owner; only the role
      -- is forced here, so a client still cannot choose it.
      NEW.sender_role := 'admin';
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'unauthenticated' USING ERRCODE = '42501';
  END IF;

  -- Force sender_id to the authenticated caller (block spoofing).
  NEW.sender_id := _uid;

  _is_staff := public.has_role(_uid, 'admin'::public.app_role)
            OR public.has_role(_uid, 'moderator'::public.app_role);

  IF _is_staff THEN
    NEW.sender_role := 'admin';
  ELSE
    NEW.sender_role := 'user';
  END IF;

  RETURN NEW;
END
$fn$;

-- ---------------------------------------------------------------------------
-- 3) Announce the trusted path. The flag is transaction-local (set_config's
--    third argument) and cleared immediately after the insert, so it cannot
--    outlive the statement that needed it.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.post_order_support_message(
  _user_id uuid,
  _order_id uuid,
  _body text
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_thread_id uuid;
  v_short text := upper(substr(_order_id::text, 1, 8));
  v_text text := 'Order #' || v_short || ': ' || _body;
BEGIN
  -- Guest orders have no auth user and no support thread; exit cleanly.
  IF _user_id IS NULL THEN
    RETURN;
  END IF;

  SELECT id INTO v_thread_id FROM public.support_threads WHERE user_id = _user_id;
  IF v_thread_id IS NULL THEN
    INSERT INTO public.support_threads (user_id, subject, status, last_message_at)
    VALUES (_user_id, 'Support request', 'open', now())
    RETURNING id INTO v_thread_id;
  END IF;

  PERFORM set_config('ilwir.system_message', 'on', true);
  INSERT INTO public.support_messages (thread_id, sender_id, sender_role, body)
  VALUES (v_thread_id, _user_id, 'admin', left(v_text, 4000));
  PERFORM set_config('ilwir.system_message', 'off', true);

  UPDATE public.support_threads
  SET last_message_at = now(),
      user_unread_count = user_unread_count + 1,
      updated_at = now()
  WHERE id = v_thread_id;
END;
$fn$;

-- ---------------------------------------------------------------------------
-- 4) VERIFY. Both columns must come back true.
-- ---------------------------------------------------------------------------
SELECT
  (SELECT prosrc LIKE '%support notification failed%'
     FROM pg_proc WHERE proname = 'orders_post_status_to_support')
    AS notification_is_non_fatal,
  (SELECT prosrc LIKE '%ilwir.system_message%'
     FROM pg_proc WHERE proname = 'support_messages_enforce_identity')
    AS identity_guard_allows_server_path;

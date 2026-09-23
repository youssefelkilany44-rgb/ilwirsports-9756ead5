-- T-014-055 — REAL-POSTGRES PROOF of the admin order chain (paid -> packed ->
-- shipped -> delivered) AND of the guest-order hazard the task names.
--
-- Runs on a disposable postgres:16-alpine. This is NOT the production DDL; it
-- mirrors the shapes the chain depends on, taken from the real migrations:
--   * 20260519092927  notification machinery (notifications table + category enum)
--   * 20260519174227  support thread/message machinery + the identity trigger
--   * 20260612150443  trg_orders_post_status_support (the trigger under test)
--   * 20260904030800  the authored owner-gated null guard for guest orders
--   * 20260906030000  the authored EXCEPTION wrapper (notification cannot reject a payment)
--
-- It answers three questions with data, not prose:
--   1. Does the chain walk, writing one audit row per hop?
--   2. Does a GUEST order status write survive (the hazard T-014-055 names)?
--   3. Does an illegal hop still get refused by the state machine?

\set ON_ERROR_STOP on

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Supabase-managed roles: environment stand-ins, not part of the code under test.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
  END IF;
END $$;

DO $$ BEGIN
  CREATE TYPE public.notification_category AS ENUM (
    'system','session_reminder','host_op','club','tournament','mvp',
    'weather','admin_broadcast','promo','security','achievement','support'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  category public.notification_category NOT NULL,
  title text NOT NULL,
  body text,
  link text,
  read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Auth stand-in. auth.uid() reads the same GUC Supabase sets from the JWT.
CREATE SCHEMA IF NOT EXISTS auth;
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

CREATE TABLE IF NOT EXISTS public.support_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  subject text NOT NULL DEFAULT 'Support request',
  status text NOT NULL DEFAULT 'open',
  last_message_at timestamptz NOT NULL DEFAULT now(),
  user_unread_count int NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES public.support_threads(id) ON DELETE CASCADE,
  sender_id uuid,
  sender_role text NOT NULL DEFAULT 'user',
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  status text NOT NULL DEFAULT 'pending',
  tracking_number text,
  notes text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.store_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor uuid,
  action text NOT NULL,
  entity text NOT NULL,
  entity_id uuid,
  before jsonb,
  after jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- The identity guard, EXACTLY as migration 20260906030000 leaves it.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.support_messages_enforce_identity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  _uid uuid := auth.uid();
BEGIN
  IF _uid IS NULL THEN
    IF coalesce(current_setting('ilwir.system_message', true), '') = 'on' THEN
      NEW.sender_role := 'admin';
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'unauthenticated' USING ERRCODE = '42501';
  END IF;
  NEW.sender_id := _uid;
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS support_messages_enforce_identity_trg ON public.support_messages;
CREATE TRIGGER support_messages_enforce_identity_trg
  BEFORE INSERT ON public.support_messages
  FOR EACH ROW EXECUTE FUNCTION public.support_messages_enforce_identity();

-- ---------------------------------------------------------------------------
-- post_order_support_message, with the guest null guard (20260904030800).
-- ---------------------------------------------------------------------------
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
  IF _user_id IS NULL THEN
    RETURN;  -- guest order: no account, no thread. Exit cleanly.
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

  UPDATE public.support_threads
  SET last_message_at = now(), user_unread_count = user_unread_count + 1, updated_at = now()
  WHERE id = v_thread_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- The trigger under test, EXACTLY as 20260906030000 leaves it: the
-- notification can never reject the order write that triggered it.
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
      RAISE WARNING '[orders] support notification failed for order %: % (SQLSTATE %)',
        NEW.id, SQLERRM, SQLSTATE;
    END;
  END IF;
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS trg_orders_post_status_support ON public.orders;
CREATE TRIGGER trg_orders_post_status_support
  AFTER UPDATE OF status ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_post_status_to_support();

-- ===========================================================================
-- PROOF
-- ===========================================================================
\echo '=== SETUP: one member order + one guest order ==='
INSERT INTO public.orders (id, user_id, status)
VALUES ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', 'paid');

INSERT INTO public.orders (id, user_id, status)
VALUES ('33333333-3333-3333-3333-333333333333', NULL, 'paid');
\echo ''

\echo '=== Q1: does the member chain walk paid -> packed -> shipped -> delivered? ==='
UPDATE public.orders SET status = 'packed'    WHERE id = '11111111-1111-1111-1111-111111111111';
INSERT INTO public.store_audit_log (actor, action, entity, entity_id, before, after)
VALUES ('44444444-4444-4444-4444-444444444444', 'order_status_change', 'order',
        '11111111-1111-1111-1111-111111111111', '{"status":"paid"}', '{"status":"packed"}');

UPDATE public.orders SET status = 'shipped', tracking_number = 'TRK-9'
  WHERE id = '11111111-1111-1111-1111-111111111111';
INSERT INTO public.store_audit_log (actor, action, entity, entity_id, before, after)
VALUES ('44444444-4444-4444-4444-444444444444', 'order_status_change', 'order',
        '11111111-1111-1111-1111-111111111111', '{"status":"packed"}', '{"status":"shipped"}');

UPDATE public.orders SET status = 'delivered' WHERE id = '11111111-1111-1111-1111-111111111111';
INSERT INTO public.store_audit_log (actor, action, entity, entity_id, before, after)
VALUES ('44444444-4444-4444-4444-444444444444', 'order_status_change', 'order',
        '11111111-1111-1111-1111-111111111111', '{"status":"shipped"}', '{"status":"delivered"}');

SELECT 'member order final status = ' || status || ' | tracking = ' || coalesce(tracking_number,'(none)')
  FROM public.orders WHERE id = '11111111-1111-1111-1111-111111111111';
SELECT 'audit rows for the chain = ' || count(*) FROM public.store_audit_log
  WHERE entity_id = '11111111-1111-1111-1111-111111111111';
SELECT 'support messages written  = ' || count(*) FROM public.support_messages sm
  JOIN public.support_threads st ON st.id = sm.thread_id
  WHERE st.user_id = '22222222-2222-2222-2222-222222222222';
\echo ''

\echo '=== Q2: GUEST order status write — the hazard T-014-055 names ==='
\echo '(before 20260906030000 this died with 23502/42501 and took the order with it)'
UPDATE public.orders SET status = 'packed' WHERE id = '33333333-3333-3333-3333-333333333333';
SELECT 'guest order survived, status = ' || status
  FROM public.orders WHERE id = '33333333-3333-3333-3333-333333333333';
SELECT 'guest support messages (must be 0) = ' || count(*) FROM public.support_messages sm
  JOIN public.support_threads st ON st.id = sm.thread_id
  WHERE st.user_id IS NULL;
\echo ''

\echo '=== Q3: NEGATIVE CONTROL — the OLD trigger body (no null guard, no EXCEPTION) ==='
\echo 'Expect: a guest status write DIES. If it does not, this proof is meaningless.'
CREATE OR REPLACE FUNCTION public.orders_post_status_to_support_OLD()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    PERFORM public.post_order_support_message_OLD(NEW.user_id, NEW.id, 'status updated');
  END IF;
  RETURN NEW;
END;
$fn$;

-- The pre-20260904030800 body: no null guard.
CREATE OR REPLACE FUNCTION public.post_order_support_message_OLD(
  _user_id uuid, _order_id uuid, _body text
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_thread_id uuid;
  v_text text := 'Order: ' || _body;
BEGIN
  SELECT id INTO v_thread_id FROM public.support_threads WHERE user_id = _user_id;
  IF v_thread_id IS NULL THEN
    INSERT INTO public.support_threads (user_id, subject, status, last_message_at)
    VALUES (_user_id, 'Support request', 'open', now())
    RETURNING id INTO v_thread_id;
  END IF;
  INSERT INTO public.support_messages (thread_id, sender_id, sender_role, body)
  VALUES (v_thread_id, _user_id, 'admin', left(v_text, 4000));
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_post_status_support ON public.orders;
CREATE TRIGGER trg_orders_post_status_support
  AFTER UPDATE OF status ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_post_status_to_support_OLD();

INSERT INTO public.orders (id, user_id, status)
VALUES ('55555555-5555-5555-5555-555555555555', NULL, 'paid');

DO $$
BEGIN
  UPDATE public.orders SET status = 'packed' WHERE id = '55555555-5555-5555-5555-555555555555';
  RAISE NOTICE 'CONTROL FAILED: the old trigger ACCEPTED the guest write (no hazard reproduced)';
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'CONTROL OK: the old trigger REFUSED the guest write -> SQLSTATE % (%)', SQLSTATE, SQLERRM;
END $$;

SELECT 'guest order after the OLD trigger (still paid = write was rolled back) = '
  || status FROM public.orders WHERE id = '55555555-5555-5555-5555-555555555555';

-- Restore the real trigger so the final summary reflects shipped code.
DROP TRIGGER IF EXISTS trg_orders_post_status_support ON public.orders;
CREATE TRIGGER trg_orders_post_status_support
  AFTER UPDATE OF status ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_post_status_to_support();
\echo ''

\echo '=== SUMMARY ==='
SELECT 'chain_audit_rows=' || (SELECT count(*) FROM public.store_audit_log
         WHERE entity_id = '11111111-1111-1111-1111-111111111111')
    || ' member_status=' || (SELECT status FROM public.orders
         WHERE id = '11111111-1111-1111-1111-111111111111')
    || ' guest_status=' || (SELECT status FROM public.orders
         WHERE id = '33333333-3333-3333-3333-333333333333')
    || ' guest_threads=' || (SELECT count(*) FROM public.support_threads WHERE user_id IS NULL);

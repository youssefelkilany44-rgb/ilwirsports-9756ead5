-- Minimal but REAL prerequisites for proving the support fan-out repair.
-- Mirrors the shapes the migration depends on, taken from the actual migrations
-- (20260519092927 for the notification machinery, 20260519174227 for support).
-- This is a disposable test schema, NOT the production DDL.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Supabase-managed roles. They do not exist in a vanilla postgres image, but the
-- migration's GRANT/REVOKE lines reference them. Creating them is an environment
-- stand-in, not part of the migration under test.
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
    'weather','admin_broadcast','promo','security','achievement'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  type text NOT NULL,
  title text,
  body text,
  link text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.notification_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  category public.notification_category,
  priority smallint,
  dedup_key text,
  skipped_reason text,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.user_roles (
  user_id uuid NOT NULL,
  role text NOT NULL,
  PRIMARY KEY (user_id, role)
);

CREATE TABLE public.support_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE,
  subject text DEFAULT 'Support request',
  status text NOT NULL DEFAULT 'open',
  last_message_at timestamptz NOT NULL DEFAULT now(),
  user_unread_count integer NOT NULL DEFAULT 0,
  admin_unread_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES public.support_threads(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL,
  sender_role text NOT NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Stand-in for the real enqueue_notification (20260519092927). It applies the
-- same OBSERVABLE contract the trigger depends on: it writes the row and
-- records a delivery, and it honours a dedupe key. The real one additionally
-- applies prefs/quiet-hours/caps; those are not what this migration changes,
-- so a faithful stub is sufficient to prove the trigger's behaviour.
CREATE OR REPLACE FUNCTION public.enqueue_notification(
  _user_id uuid,
  _category public.notification_category,
  _type text,
  _title text,
  _body text DEFAULT NULL,
  _link text DEFAULT NULL,
  _dedup_key text DEFAULT NULL,
  _priority smallint DEFAULT 5,
  _campaign_id uuid DEFAULT NULL,
  _metadata jsonb DEFAULT '{}'::jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE _notif_id uuid; _existing int;
BEGIN
  IF _user_id IS NULL THEN
    RETURN jsonb_build_object('sent', false, 'reason', 'no_user');
  END IF;

  IF _dedup_key IS NOT NULL THEN
    SELECT count(*) INTO _existing FROM public.notification_deliveries
     WHERE user_id = _user_id AND category = _category AND dedup_key = _dedup_key
       AND skipped_reason IS NULL;
    IF _existing > 0 THEN
      RETURN jsonb_build_object('sent', false, 'reason', 'duplicate');
    END IF;
  END IF;

  INSERT INTO public.notifications(user_id, type, title, body, link)
  VALUES (_user_id, _type, _title, _body, _link)
  RETURNING id INTO _notif_id;

  INSERT INTO public.notification_deliveries(user_id, category, priority, dedup_key, metadata)
  VALUES (_user_id, _category, _priority, _dedup_key, _metadata);

  RETURN jsonb_build_object('sent', true, 'notification_id', _notif_id);
END $$;

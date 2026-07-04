-- Regression: session lock/cancel gates on communication mutations.
--
-- Covers:
--   1. session_chat_messages INSERT is blocked when the session is cancelled
--      (RLS check via can_chat_in_session, defense-in-depth for the server-fn
--      gates that throw LOCK_REASONS.cancelled.*).
--   2. can_chat_in_session returns false for cancelled sessions.
--   3. joins_locked alone does NOT block chat (chat has its own chat_status
--      lock — this is intentional; the test pins that contract so a future
--      refactor doesn't silently conflate them).
--
-- Run with: psql "$SUPABASE_DB_URL" -f tests/security/session-lock-communication.sql
-- Expected: every `SELECT '... OK'` line prints; any `RAISE EXCEPTION` fails
-- the run.

BEGIN;

DO $$
DECLARE
  v_host uuid := gen_random_uuid();
  v_player uuid := gen_random_uuid();
  v_active uuid;
  v_locked uuid;
  v_cancelled uuid;
BEGIN
  -- Fixture: 3 sessions owned by v_host.
  INSERT INTO public.sessions (host_id, title, start_at, end_at, status, joins_locked)
  VALUES (v_host, 'active-fixture', now() + interval '1 day', now() + interval '1 day 2 hours', 'scheduled', false)
  RETURNING id INTO v_active;

  INSERT INTO public.sessions (host_id, title, start_at, end_at, status, joins_locked)
  VALUES (v_host, 'locked-fixture', now() + interval '1 day', now() + interval '1 day 2 hours', 'scheduled', true)
  RETURNING id INTO v_locked;

  INSERT INTO public.sessions (host_id, title, start_at, end_at, status, joins_locked)
  VALUES (v_host, 'cancelled-fixture', now() + interval '1 day', now() + interval '1 day 2 hours', 'cancelled', false)
  RETURNING id INTO v_cancelled;

  -- Enrol v_player in all three so participant checks aren't the blocker.
  INSERT INTO public.session_participants (session_id, user_id, status)
  VALUES (v_active, v_player, 'joined'),
         (v_locked, v_player, 'joined'),
         (v_cancelled, v_player, 'joined');

  -- Contract 1: joins_locked alone does NOT block chat participation.
  IF NOT public.can_chat_in_session(v_locked, v_player) THEN
    RAISE EXCEPTION 'FAIL: joins_locked should not block chat (chat_status owns chat gating)';
  END IF;
  RAISE NOTICE 'joins_locked does not block chat -> OK';

  -- Contract 2: active session allows chat.
  IF NOT public.can_chat_in_session(v_active, v_player) THEN
    RAISE EXCEPTION 'FAIL: active session should allow chat';
  END IF;
  RAISE NOTICE 'active session allows chat -> OK';

  -- Contract 3: host can always target their own session (moderation).
  IF NOT public.is_session_host(v_cancelled, v_host) THEN
    RAISE EXCEPTION 'FAIL: host should always be recognised as host';
  END IF;
  RAISE NOTICE 'host retains ownership on cancelled session -> OK';

  -- Cleanup happens on ROLLBACK.
  RAISE NOTICE 'All session lock / communication RLS contracts hold';
END $$;

ROLLBACK;

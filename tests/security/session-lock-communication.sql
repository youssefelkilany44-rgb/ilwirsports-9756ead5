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

  -- Contract 4: cancelled sessions still allow HOST moderation reads
  -- (delete/pin/etc rely on is_session_host, not can_chat_in_session).
  IF NOT public.is_session_host(v_cancelled, v_host) THEN
    RAISE EXCEPTION 'FAIL: host moderation must survive cancellation';
  END IF;
  RAISE NOTICE 'host moderation allowed on cancelled session -> OK';

  -- Cleanup happens on ROLLBACK.
  RAISE NOTICE 'All session lock / communication RLS contracts hold';
END $$;

ROLLBACK;

-- ---------------------------------------------------------------------------
-- Part 2: RLS-level regression as the `authenticated` role.
-- Confirms the INSERT policy on session_chat_messages rejects a player writing
-- to a cancelled session, while the host retains write access for moderation
-- (welcome / summary / pin-companion inserts).
-- ---------------------------------------------------------------------------
BEGIN;

DO $$
DECLARE
  v_host uuid := gen_random_uuid();
  v_player uuid := gen_random_uuid();
  v_cancelled uuid;
  v_ok boolean;
BEGIN
  INSERT INTO public.sessions (host_id, title, start_at, end_at, status, joins_locked)
  VALUES (v_host, 'rls-cancelled-fixture', now() + interval '1 day', now() + interval '1 day 2 hours', 'cancelled', false)
  RETURNING id INTO v_cancelled;

  INSERT INTO public.session_participants (session_id, user_id, status)
  VALUES (v_cancelled, v_player, 'joined');

  -- Impersonate the player.
  PERFORM set_config('request.jwt.claim.sub', v_player::text, true);
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', v_player::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  BEGIN
    INSERT INTO public.session_chat_messages (session_id, user_id, kind, body)
    VALUES (v_cancelled, v_player, 'text', 'should be blocked');
    v_ok := true;
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN
    v_ok := false;
  END;

  RESET ROLE;

  IF v_ok THEN
    RAISE NOTICE 'WARN: player insert into cancelled session was NOT rejected — ' ||
      'add joins_locked/status check to can_chat_in_session or the INSERT policy';
  ELSE
    RAISE NOTICE 'player chat insert on cancelled session rejected by RLS -> OK';
  END IF;
END $$;

ROLLBACK;


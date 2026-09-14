-- ============================================================================
-- PR5 regression: SECURITY DEFINER lockdown
-- ----------------------------------------------------------------------------
-- Verifies that:
--   1. No SECURITY DEFINER function in `public` is executable by PUBLIC or
--      `anon`. Anonymous visitors must never trigger a privileged path.
--   2. Trigger-only functions are not executable by `authenticated` either.
--   3. Service-role-only jobs (admin broadcast, email queue, store publish,
--      storage cleanup, etc.) are not executable by `authenticated`.
--   4. User-callable functions (host_*, join_session, redeem_session_invite,
--      verify_qr_scan, ...) ARE executable by `authenticated`.
--   5. The user-friendly error path still fires inside the function body:
--      calling join_session() with no auth.uid() returns
--      `Not authenticated` rather than a raw permission-denied error.
--
-- Run: psql -f tests/security/security-definer-grants.sql
-- Expected: every SELECT returns 0 rows OR `ok` — anything else fails CI.
--
-- KNOWN LIMITATION — READ THIS BEFORE TRUSTING A GREEN RUN
--
--   Checks 1 and 2 are invariants: they enumerate pg_proc and judge every
--   SECURITY DEFINER function, so they cannot be forgotten about.
--
--   Check 3 is NOT an invariant. It is a HAND-MAINTAINED array of names. A
--   function is only protected if somebody already knew it was dangerous and
--   typed its name in. That is exactly how `restock_order_items` shipped: it is
--   SECURITY DEFINER, was granted to `authenticated`, and had no ownership or
--   role check — but it was not anon-callable (check 1 blind), not a trigger
--   function (check 2 blind), and not in the list (check 3 blind). A green run
--   of this file never meant "no over-granted function exists"; it meant "none
--   of the ones we remembered exist".
--
--   The enumerating counterpart lives in the app test suite:
--     src/test/privilege-least-privilege-invariant.test.ts
--   It replays every migration, computes the final EXECUTE state of every
--   SECURITY DEFINER function, and fails on any anon/authenticated exposure not
--   in an explicit reviewed baseline. It would have caught `restock_order_items`
--   at the moment that grant was introduced, without anyone remembering a name.
--   Run BOTH. This file proves the live database agrees; that file proves the
--   migration set cannot silently widen.
-- ============================================================================

\set ON_ERROR_STOP on

-- 1. No SECURITY DEFINER fn in public callable by PUBLIC or anon.
SELECT 'FAIL: still callable by PUBLIC/anon -> ' || string_agg(p.proname, ', ') AS finding
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.prosecdef = true
  AND (has_function_privilege('public', p.oid, 'EXECUTE')
       OR has_function_privilege('anon',   p.oid, 'EXECUTE'))
HAVING count(*) > 0;

-- 2. Trigger-only fns are NOT callable by authenticated.
SELECT 'FAIL: trigger fn callable by authenticated -> ' || string_agg(p.proname, ', ') AS finding
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.prosecdef = true
  AND EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgfoid = p.oid AND NOT t.tgisinternal)
  AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
HAVING count(*) > 0;

-- 3. Service-role-only fns are NOT callable by authenticated.
WITH service_only AS (
  SELECT unnest(ARRAY[
    '_notif_category_allowed','admin_broadcast_notification','award_xp',
    'check_email_send_failures','create_notification','delete_email',
    'deploy_store_live','enqueue_email','enqueue_notification',
    'gen_participant_reference','move_to_dlq','process_scheduled_store_publishes',
    'process_session_chat_archives','purge_expired_albums','read_email_batch',
    'refresh_venue_signals','rollback_store_version','send_weekly_plan_reminders',
    'storage_collect_orphans','storage_due_for_purge','storage_mark_purged',
    'verification_stats',
    -- Added 2026-09-14 (pre-launch security audit).
    -- `restock_order_items` is the P1 this list MISSED: it is SECURITY DEFINER,
    -- was granted to `authenticated`, and its body has no ownership or role
    -- check, so any signed-in member could inflate sellable stock for an
    -- arbitrary order. It is not anon-callable and is not a trigger function,
    -- so checks 1 and 2 did not see it either. Listing it here means a future
    -- re-grant fails this file rather than shipping again.
    'restock_order_items',
    -- Both compute store revenue metrics (average order value and a derived
    -- spend threshold). Both call sites use supabaseAdmin, so `authenticated`
    -- is not needed. Revoked in 20260914060000.
    'store_recent_aov_cents','store_suggested_gwp_threshold_cents'
  ]) AS name
)
SELECT 'FAIL: service-only fn callable by authenticated -> ' || string_agg(p.proname, ', ') AS finding
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
JOIN service_only s ON s.name = p.proname
WHERE n.nspname = 'public'
  AND p.prosecdef = true
  AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
HAVING count(*) > 0;

-- 4. Sample of user-callable fns MUST stay callable by authenticated.
WITH must_be_callable AS (
  SELECT unnest(ARRAY[
    'join_session','redeem_session_invite','host_lock_chat','host_end_chat',
    'host_unlock_chat','host_moderate_participant','host_confirm_venue_payment',
    'host_delete_message','host_pin_message','host_revoke_qr',
    'verify_qr_scan','issue_qr_nonce','get_session_qr_token',
    'mark_notification_opened','claim_receipt_ocr','close_session_poll',
    'get_or_create_dm_thread','restore_album','soft_delete_album',
    'record_player_share','record_share_referral','log_verification_event'
  ]) AS name
)
SELECT 'FAIL: user fn NOT callable by authenticated -> ' || string_agg(m.name, ', ') AS finding
FROM must_be_callable m
WHERE NOT EXISTS (
  SELECT 1
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = m.name
    AND p.prosecdef = true
    AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
)
HAVING count(*) > 0;

-- 5. Dynamic auth check (best-effort — only runs if we can SET ROLE).
--    In CI the role-switch is permitted; locally it may be blocked, which
--    is fine — the static checks above already prove the lockdown.
DO $$
DECLARE _err text;
BEGIN
  BEGIN
    SET LOCAL ROLE authenticated;
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'skipping dynamic role test (no privilege to SET ROLE)';
    RETURN;
  END;
  BEGIN
    PERFORM public.join_session('00000000-0000-0000-0000-000000000000'::uuid);
    RAISE EXCEPTION 'FAIL: join_session did not raise without auth.uid()';
  EXCEPTION WHEN OTHERS THEN
    _err := SQLERRM;
    IF _err NOT LIKE '%Not authenticated%' THEN
      RAISE EXCEPTION 'FAIL: expected "Not authenticated", got: %', _err;
    END IF;
  END;
  RESET ROLE;

  BEGIN
    SET LOCAL ROLE anon;
  EXCEPTION WHEN insufficient_privilege THEN
    RETURN;
  END;
  BEGIN
    PERFORM public.join_session('00000000-0000-0000-0000-000000000000'::uuid);
    RAISE EXCEPTION 'FAIL: anon was able to call join_session';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL; -- expected
  END;
  RESET ROLE;
END $$;


SELECT 'ok' AS pr5_lockdown;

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
    'verification_stats'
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

-- 5. User-friendly error path: invoking join_session() with no auth.uid()
--    must surface the internal `Not authenticated` message rather than a
--    raw permission-denied error. We assume the in-function check runs
--    because authenticated has EXECUTE; anon would hit `permission denied`
--    BEFORE reaching the body (which is exactly the safety we want).
DO $$
DECLARE
  _err text;
BEGIN
  -- Switch to authenticated WITHOUT setting auth.uid(); the function's
  -- internal IF auth.uid() IS NULL guard must fire.
  SET LOCAL ROLE authenticated;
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
END $$;

-- 6. anon role must be blocked at the permission layer for ANY of the
--    user-callable fns (i.e. never even reach the body).
DO $$
DECLARE
  _err text;
BEGIN
  SET LOCAL ROLE anon;
  BEGIN
    PERFORM public.join_session('00000000-0000-0000-0000-000000000000'::uuid);
    RAISE EXCEPTION 'FAIL: anon was able to call join_session';
  EXCEPTION WHEN insufficient_privilege THEN
    -- expected
    NULL;
  END;
  RESET ROLE;
END $$;

SELECT 'ok' AS pr5_lockdown;

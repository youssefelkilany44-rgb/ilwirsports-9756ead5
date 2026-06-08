-- PR5: Lock down SECURITY DEFINER functions in public schema.
-- Three buckets: trigger-only (no client EXECUTE), service-role-only
-- (backend jobs / privileged writes), and user-callable (authenticated).
-- anon NEVER executes a SECURITY DEFINER function under any circumstance.

-- =========================================================================
-- 1. TRIGGER-ONLY FUNCTIONS — revoke EXECUTE from everything client-side.
-- =========================================================================
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT format('public.%I(%s)', p.proname, pg_get_function_identity_arguments(p.oid)) AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef = true
      AND EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgfoid = p.oid AND NOT t.tgisinternal)
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
  END LOOP;
END $$;

-- =========================================================================
-- 2. SERVICE-ROLE-ONLY FUNCTIONS — admin jobs / internal helpers.
--    Revoke from all client roles, grant only to service_role.
-- =========================================================================
DO $$
DECLARE
  r record;
  service_only text[] := ARRAY[
    '_notif_category_allowed',
    'admin_broadcast_notification',
    'award_xp',
    'check_email_send_failures',
    'create_notification',
    'delete_email',
    'deploy_store_live',
    'enqueue_email',
    'enqueue_notification',
    'gen_participant_reference',
    'move_to_dlq',
    'process_scheduled_store_publishes',
    'process_session_chat_archives',
    'purge_expired_albums',
    'read_email_batch',
    'refresh_venue_signals',
    'rollback_store_version',
    'send_weekly_plan_reminders',
    'storage_collect_orphans',
    'storage_due_for_purge',
    'storage_mark_purged',
    'verification_stats'
  ];
BEGIN
  FOR r IN
    SELECT format('public.%I(%s)', p.proname, pg_get_function_identity_arguments(p.oid)) AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef = true
      AND p.proname = ANY(service_only)
      AND NOT EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgfoid = p.oid AND NOT t.tgisinternal)
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
  END LOOP;
END $$;

-- =========================================================================
-- 3. USER-CALLABLE FUNCTIONS — revoke from PUBLIC + anon, grant to
--    authenticated + service_role. Each function still enforces its own
--    auth.uid() / host / admin / participant checks internally.
-- =========================================================================
DO $$
DECLARE
  r record;
  service_only text[] := ARRAY[
    '_notif_category_allowed','admin_broadcast_notification','award_xp',
    'check_email_send_failures','create_notification','delete_email',
    'deploy_store_live','enqueue_email','enqueue_notification',
    'gen_participant_reference','move_to_dlq','process_scheduled_store_publishes',
    'process_session_chat_archives','purge_expired_albums','read_email_batch',
    'refresh_venue_signals','rollback_store_version','send_weekly_plan_reminders',
    'storage_collect_orphans','storage_due_for_purge','storage_mark_purged',
    'verification_stats'
  ];
BEGIN
  FOR r IN
    SELECT format('public.%I(%s)', p.proname, pg_get_function_identity_arguments(p.oid)) AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef = true
      AND p.proname <> ALL(service_only)
      AND NOT EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgfoid = p.oid AND NOT t.tgisinternal)
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', r.sig);
  END LOOP;
END $$;

-- =========================================================================
-- 4. Verify: no SECURITY DEFINER function in public is still EXECUTE-able
--    by PUBLIC or anon. Migration fails loudly if a future fn is missed.
-- =========================================================================
DO $$
DECLARE
  bad_count int;
  bad_list text;
BEGIN
  SELECT count(*), string_agg(p.proname, ', ')
    INTO bad_count, bad_list
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.prosecdef = true
    AND (has_function_privilege('public', p.oid, 'EXECUTE')
         OR has_function_privilege('anon', p.oid, 'EXECUTE'));
  IF bad_count > 0 THEN
    RAISE EXCEPTION 'PR5 lockdown incomplete: % SECURITY DEFINER function(s) still callable by PUBLIC/anon: %', bad_count, bad_list;
  END IF;
END $$;

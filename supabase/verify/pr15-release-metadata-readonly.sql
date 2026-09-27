-- PR15 initial target-metadata preflight. SELECT only; no application RPC calls.
-- Run one numbered query at a time AFTER managed-backend recovery. Stop on error.
-- Missing objects are evidence, not permission to apply migrations. This is not
-- backup, migration-history reconciliation, legacy-data or runtime proof.
-- Preserve results privately. Never paste cron.command or credentials into logs.

-- 1. Identity and optional metadata surfaces. NULL is distinct from tool failure.
SELECT current_database() AS database_name, current_user AS database_role,
       current_setting('server_version') AS server_version,
       to_regclass('supabase_migrations.schema_migrations')::text AS history_table,
       to_regclass('cron.job')::text AS cron_table;

-- 2. Return every requested relation, even when absent; do not equate zero rows
-- from information_schema with proven absence under a restricted role.
WITH expected(name) AS (VALUES
  ('sessions'), ('flex_matches'), ('flex_players'), ('flex_match_attendance'),
  ('flex_match_results'), ('league_teams'), ('league_seasons'),
  ('league_team_players'), ('order_entitlements'), ('orders'), ('payments'),
  ('refund_requests'), ('support_threads'), ('support_messages'),
  ('support_delivery_jobs'), ('notifications'), ('notification_deliveries'),
  ('notification_history'), ('user_roles')
)
SELECT e.name, c.oid IS NOT NULL AS exists, c.relkind,
       c.relrowsecurity, c.relforcerowsecurity,
       pg_get_userbyid(c.relowner) AS owner, c.relacl::text AS acl
FROM expected e
LEFT JOIN pg_namespace n ON n.nspname = 'public'
LEFT JOIN pg_class c ON c.relnamespace = n.oid AND c.relname = e.name
ORDER BY e.name;

-- 3. Exact types/nullability of the affected relations, without reading data.
SELECT c.relname AS relation, a.attname AS column_name,
       format_type(a.atttypid, a.atttypmod) AS type, a.attnotnull,
       a.attacl::text AS column_acl
FROM pg_attribute a
JOIN pg_class c ON c.oid = a.attrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND a.attnum > 0 AND NOT a.attisdropped
  AND c.relname IN ('sessions', 'flex_matches', 'flex_players',
    'flex_match_attendance', 'flex_match_results', 'league_teams',
    'league_seasons', 'league_team_players', 'order_entitlements',
    'orders', 'payments', 'refund_requests', 'support_threads',
    'support_messages', 'support_delivery_jobs', 'notifications',
    'notification_deliveries', 'notification_history', 'user_roles')
ORDER BY c.relname, a.attnum;

-- 4. Report overload identities and ACLs. Do not execute any listed function.
SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS arguments,
       pg_get_function_result(p.oid) AS result_type, p.prosecdef,
       pg_get_userbyid(p.proowner) AS owner, p.proacl::text AS acl,
       md5(pg_get_functiondef(p.oid)) AS definition_md5
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.prokind IN ('f', 'p')
  AND p.proname IN ('join_session', 'record_flex_scan',
    'guard_flex_match_update', 'guard_flex_match_insert',
    'guard_flex_match_result_update', 'get_flex_match_qr_token',
    'guard_league_team_registration', 'register_league_team',
    'bind_legacy_team_currency', 'create_order_refund_reversal',
    'guard_refund_claim', 'settle_order_refund', 'record_hitpay_refund_snapshot',
    'support_after_message', 'support_notification_preview', 'claim_support_deliveries')
ORDER BY p.proname, arguments;

-- 5. Precondition text required by two migrations that patch existing bodies.
-- A true fragment check is necessary, not a complete semantic/ordering review.
WITH expected(signature, fragment, alternate_fragment) AS (VALUES
  ('public.join_session(uuid)', 'ilwir.join_authorized', NULL),
  ('public.join_session(uuid)', 'IF COALESCE(_joins_locked, false)',
   'IF COALESCE(_joins_locked,false)'),
  ('public.create_order_refund_reversal(uuid)',
   'SELECT * INTO v_orig FROM public.orders WHERE id = _order_id;', NULL)
)
SELECT e.signature, e.fragment, e.alternate_fragment,
       p.oid IS NOT NULL AS function_exists,
       CASE WHEN p.oid IS NULL THEN NULL
         ELSE position(e.fragment IN pg_get_functiondef(p.oid)) > 0
           OR coalesce(position(e.alternate_fragment IN pg_get_functiondef(p.oid)) > 0, false)
       END AS required_fragment_present
FROM expected e LEFT JOIN pg_proc p ON p.oid = to_regprocedure(e.signature)
ORDER BY e.signature, e.fragment;

-- 6. Actual trigger attachments, including duplicate guards and enabled state.
SELECT c.relname AS relation, t.tgname, t.tgenabled,
       pg_get_triggerdef(t.oid, true) AS trigger_definition
FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND NOT t.tgisinternal
  AND c.relname IN ('sessions', 'flex_matches', 'flex_match_attendance',
    'flex_match_results', 'league_teams', 'league_team_players',
    'refund_requests', 'orders', 'support_messages', 'notification_history')
ORDER BY c.relname, t.tgname;

-- 7. Constraint topology for rows affected by new functions/foreign keys.
SELECT c.relname AS relation, k.conname, k.contype,
       pg_get_constraintdef(k.oid, true) AS constraint_definition
FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN ('league_teams', 'league_team_players', 'order_entitlements',
    'payments', 'refund_requests', 'support_messages', 'support_delivery_jobs',
    'notifications', 'notification_deliveries', 'notification_history')
ORDER BY c.relname, k.conname;

-- 8. Effective policy definitions, not a guessed policy name from old prose.
SELECT tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('flex_matches', 'flex_match_attendance', 'flex_match_results',
    'league_teams', 'league_team_players', 'refund_requests', 'support_threads',
    'support_messages', 'support_delivery_jobs', 'notification_history')
ORDER BY tablename, policyname;

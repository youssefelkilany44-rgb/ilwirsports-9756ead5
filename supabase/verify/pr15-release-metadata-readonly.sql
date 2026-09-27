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

-- 9. Historical row shapes that require explicit review, never silent repair.
-- Zero is a point-in-time observation; rerun immediately before cutover.
SELECT
  (SELECT count(*) FROM public.league_teams) AS legacy_team_rows,
  (SELECT count(*) FROM public.refund_requests) AS legacy_refund_rows,
  (SELECT count(*) FROM public.refund_requests WHERE status = 'refunded') AS refunded_legacy_rows,
  (SELECT count(*) FROM (
    SELECT user_id FROM public.preview_carts GROUP BY user_id HAVING count(*) > 1
  ) duplicate_carts) AS preview_users_with_duplicate_carts,
  (SELECT count(*) FROM (
    SELECT cart_id, variant_id FROM public.preview_cart_items
    GROUP BY cart_id, variant_id HAVING count(*) > 1
  ) duplicate_lines) AS preview_duplicate_variant_lines,
  (SELECT count(*) FROM public.orders) AS order_rows,
  (SELECT count(*) FROM public.order_items) AS order_item_rows,
  (SELECT count(*) FROM public.cart_items) AS cart_item_rows;

-- 10. D1/D2 additive-view and line-identity preconditions, plus trigger
-- collisions for the two migrations that CREATE TRIGGER without a prior DROP.
SELECT
  (SELECT array_agg(a.attname::text ORDER BY a.attnum) FROM pg_attribute a
   WHERE a.attrelid = to_regclass('public.store_public_products')
     AND a.attnum > 0 AND NOT a.attisdropped) = string_to_array(
       'id,slug,title,description,price_cents,compare_at_price_cents,currency,club_id,collection_id,is_active,status,publish_at,preorder,drop_at,sort,spin_frames,early_access_until,upsell_product_id,video_url,video_poster_url,video_aspect,video_width,video_height,unlock_level,faq,pillars,primary_media,product_kind,catalog_visible,thumb_url,created_at,updated_at,metadata', ',')
    AS public_products_view_order_matches,
  EXISTS (SELECT 1 FROM pg_constraint
    WHERE conrelid = to_regclass('public.cart_items')
      AND conname = 'cart_items_cart_id_variant_id_key'
      AND pg_get_constraintdef(oid, true) = 'UNIQUE (cart_id, variant_id)')
    AS old_cart_unique_constraint_matches,
  NOT EXISTS (SELECT 1 FROM pg_trigger
    WHERE (tgrelid = to_regclass('public.league_teams')
       AND tgname = 'guard_league_team_registration')
       OR (tgrelid = to_regclass('public.refund_requests')
       AND tgname = 'guard_refund_claim'))
    AS new_trigger_names_available,
  (SELECT count(*) FROM supabase_migrations.schema_migrations
    WHERE version >= '20260925120000') AS later_migrations_recorded;

-- 11. League-team client authority in the old schema. Any true privilege or
-- false guard check is a review signal; this query never mutates a team.
SELECT
  has_table_privilege('authenticated', 'public.league_teams', 'INSERT') AS auth_insert,
  has_table_privilege('authenticated', 'public.league_teams', 'UPDATE') AS auth_update,
  has_table_privilege('authenticated', 'public.league_teams', 'DELETE') AS auth_delete,
  EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
    AND tablename = 'league_teams' AND policyname = 'league_teams organizer manages'
    AND cmd = 'ALL') AS organizer_all_policy,
  EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.league_teams'::regclass
    AND tgname = 'guard_league_team_update' AND tgenabled = 'O') AS old_guard_active,
  position('NEW.featured' IN pg_get_functiondef(
    'public.guard_league_team_update()'::regprocedure)) > 0 AS old_guard_checks_featured,
  position('NEW.approved_by' IN pg_get_functiondef(
    'public.guard_league_team_update()'::regprocedure)) > 0 AS old_guard_checks_approval,
  position('NEW.status' IN pg_get_functiondef(
    'public.guard_league_team_update()'::regprocedure)) > 0 AS old_guard_checks_status;

-- 12. Paid Store email outbox preflight. Missing objects are expected before
-- the new migration, not permission to publish source first. Counts are
-- aggregate only; do not extract recipient addresses or historical order IDs.
SELECT current_setting('server_version') AS postgres_version,
  to_regclass('public.orders')::text AS orders_table,
  to_regclass('public.payments')::text AS payments_table,
  to_regclass('public.user_roles')::text AS roles_table,
  to_regclass('public.store_payment_attempts')::text AS attempts_table,
  to_regclass('public.store_paid_delivery_jobs')::text AS paid_delivery_table,
  to_regprocedure('public.claim_store_paid_deliveries()')::text AS paid_delivery_claim,
  to_regprocedure('public.enqueue_store_paid_delivery()')::text AS paid_delivery_enqueue,
  (SELECT count(*) FROM supabase_migrations.schema_migrations
    WHERE version = '20260927100000') AS paid_delivery_history_count,
  (SELECT count(DISTINCT user_id) FROM public.user_roles
    WHERE role IN ('admin', 'super_admin')) AS merchant_email_recipients,
  (SELECT count(*) FROM public.orders WHERE status = 'paid') AS already_paid_orders;

-- 13. Full D1-D5 object inventory. Before the train these new objects should
-- be absent; base relations and the replacement target are listed separately
-- so an unrecorded partial application cannot be mistaken for a clean target.
WITH checks(kind, name, present) AS (
  SELECT 'relation', x, to_regclass(x) IS NOT NULL
  FROM unnest(ARRAY[
    'public.store_product_input_drafts', 'public.store_paid_delivery_jobs',
    'public.store_public_products', 'public.cart_items', 'public.order_items',
    'public.preview_cart_items', 'public.preview_order_items', 'public.preview_orders'
  ]) AS expected(x)
  UNION ALL
  SELECT 'index', x, to_regclass('public.' || x) IS NOT NULL
  FROM unnest(ARRAY[
    'cart_items_variant_line_uidx', 'preview_cart_line_lookup',
    'store_paid_one_buyer_receipt', 'store_paid_delivery_due'
  ]) AS expected(x)
  UNION ALL
  SELECT 'function', x, to_regprocedure(x) IS NOT NULL
  FROM unnest(ARRAY[
    'public.save_store_product_input_draft(uuid,text,uuid,jsonb,uuid)',
    'public.publish_store_product_input_draft(uuid,text,uuid,uuid)',
    'public.store_inputs_match_config(jsonb,jsonb)',
    'public.guard_store_cart_line()',
    'public.add_store_cart_line(uuid,uuid,uuid,integer,text,jsonb)',
    'public.guard_store_order_line_configuration()',
    'public.guard_store_quote_activation()',
    'public.finalize_personalized_commerce_quote(uuid,jsonb)',
    'public.ensure_store_preview_cart(uuid)',
    'public.mutate_store_preview_cart(uuid,uuid,uuid,integer)',
    'public.add_store_preview_line(uuid,uuid,uuid,integer,text,jsonb)',
    'public.checkout_store_preview_cart(uuid,uuid,jsonb,jsonb,jsonb,jsonb)',
    'public.guard_store_item_manufacturing()',
    'public.record_store_item_manufacturing(uuid,uuid,text,boolean,boolean,boolean)',
    'public.enqueue_store_paid_delivery()',
    'public.claim_store_paid_deliveries()'
  ]) AS expected(x)
  UNION ALL
  SELECT 'column', x, EXISTS (
    SELECT 1 FROM information_schema.columns c
    WHERE c.table_schema = 'public'
      AND c.table_name = split_part(x, '.', 1)
      AND c.column_name = split_part(x, '.', 2)
  )
  FROM unnest(ARRAY[
    'products.customer_input_schema', 'store_public_products.customer_input_schema',
    'cart_items.line_key', 'cart_items.customer_input_snapshot',
    'order_items.line_key', 'order_items.customer_input_snapshot',
    'order_items.manufacturing_tracked', 'order_items.printing_started_at',
    'order_items.printing_started_by', 'order_items.blank_inspected_at',
    'order_items.blank_inspected_by', 'order_items.restock_disposition',
    'preview_cart_items.line_key', 'preview_cart_items.customer_input_snapshot',
    'preview_order_items.line_key', 'preview_order_items.customer_input_snapshot',
    'preview_orders.commerce_quote'
  ]) AS expected(x)
  UNION ALL
  SELECT 'constraint', x, EXISTS (
    SELECT 1 FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = split_part(x, '.', 1)
      AND c.conname = split_part(x, '.', 2)
  )
  FROM unnest(ARRAY[
    'cart_items.cart_items_input_line_pair_check',
    'order_items.order_items_input_line_pair_check',
    'store_paid_delivery_jobs.store_paid_delivery_recipient_shape'
  ]) AS expected(x)
  UNION ALL
  SELECT 'trigger', x, EXISTS (
    SELECT 1 FROM pg_trigger t
    JOIN pg_class r ON r.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = r.relnamespace
    WHERE n.nspname = 'public'
      AND r.relname = split_part(x, '.', 1)
      AND t.tgname = split_part(x, '.', 2)
      AND NOT t.tgisinternal
  )
  FROM unnest(ARRAY[
    'cart_items.guard_store_cart_line',
    'order_items.guard_store_order_line_configuration',
    'order_items.guard_store_item_manufacturing',
    'orders.guard_store_quote_activation',
    'orders.enqueue_store_paid_delivery'
  ]) AS expected(x)
)
SELECT jsonb_agg(jsonb_build_object('kind', kind, 'name', name, 'present', present)
  ORDER BY kind, name) AS object_presence
FROM checks;

-- 14. D4 replaces a pre-existing service-only refund restock function. It
-- must still match the reviewed 20260923093000 predecessor immediately before
-- cutover; an unexpected body, owner or grant is a STOP, not an auto-repair.
SELECT p.oid IS NOT NULL AS function_exists,
       p.prosecdef AS security_definer,
       pg_get_userbyid(p.proowner) AS function_owner,
       p.proacl::text AS function_acl,
       md5(pg_get_functiondef(p.oid)) AS target_definition_md5,
       md5(pg_get_functiondef(p.oid)) = 'd9f0d21fb68a04390a7315e3220c38f2'
         AS matches_reviewed_20260923093000_baseline,
       CASE WHEN p.oid IS NULL THEN NULL
         ELSE has_function_privilege('anon', p.oid, 'EXECUTE') END AS anon_execute,
       CASE WHEN p.oid IS NULL THEN NULL
         ELSE has_function_privilege('authenticated', p.oid, 'EXECUTE') END AS authenticated_execute,
       CASE WHEN p.oid IS NULL THEN NULL
         ELSE has_function_privilege('service_role', p.oid, 'EXECUTE') END AS service_role_execute
FROM (SELECT to_regprocedure('public.restock_order_items(uuid)') AS oid) target
LEFT JOIN pg_proc p ON p.oid = target.oid;

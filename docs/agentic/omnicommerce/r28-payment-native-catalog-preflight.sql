-- R28 READ-ONLY preflight query. Run only on approved disposable target, never production.
BEGIN READ ONLY;
SET LOCAL statement_timeout='15s';
SET LOCAL lock_timeout='2s';
SELECT current_database() AS database_name, current_setting('server_version') AS version;
SELECT n.nspname, p.oid::regprocedure AS signature, pg_get_userbyid(p.proowner) AS owner,
       p.prosecdef, p.proconfig, p.proacl, pg_get_functiondef(p.oid) AS definition
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='public' AND p.proname IN (
'begin_store_payment_attempt','complete_store_payment_attempt','claim_whatsapp_order',
'submit_store_duitnow_proof_v1','submit_competition_duitnow_proof_v1','guard_commerce_payment_owner',
'create_store_checkout_once_v1','recover_store_checkout_creation_v1','finalize_commerce_quote',
'finalize_personalized_commerce_quote','claim_free_product','commerce_free_reward_quote_v1',
'assert_commerce_free_reward_v1','guard_commerce_free_reward_grant_terms_v1')
ORDER BY p.oid::regprocedure::text;
SELECT n.nspname,c.relname,pg_get_userbyid(c.relowner) AS owner,c.relacl,c.relrowsecurity,c.relforcerowsecurity
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE (n.nspname='public' AND c.relname IN ('orders','order_items','order_entitlements','payments','store_payment_attempts','store_checkout_creation_receipts','store_audit_log','commerce_welcome_claims','commerce_free_reward_policies','commerce_free_reward_grants')) OR (n.nspname='storage' AND c.relname='objects')
ORDER BY n.nspname,c.relname;
SELECT schemaname,tablename,policyname,permissive,roles,cmd,qual,with_check FROM pg_policies
WHERE (schemaname='public' AND tablename IN ('orders','order_items','order_entitlements','payments','store_payment_attempts','store_checkout_creation_receipts','store_audit_log','commerce_welcome_claims','commerce_free_reward_policies','commerce_free_reward_grants')) OR (schemaname='storage' AND tablename='objects')
ORDER BY schemaname,tablename,policyname;
SELECT t.tgrelid::regclass AS relation,t.tgname,t.tgenabled,pg_get_triggerdef(t.oid) AS definition
FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE NOT t.tgisinternal AND ((n.nspname='public' AND c.relname IN ('orders','order_items','order_entitlements','payments','store_payment_attempts','store_checkout_creation_receipts','store_audit_log','commerce_welcome_claims','commerce_free_reward_policies','commerce_free_reward_grants')) OR (n.nspname='storage' AND c.relname='objects'))
ORDER BY t.tgrelid::regclass::text,t.tgname;
SELECT c.conrelid::regclass AS relation,c.conname,c.contype,pg_get_constraintdef(c.oid) AS definition
FROM pg_constraint c JOIN pg_class r ON r.oid=c.conrelid JOIN pg_namespace n ON n.oid=r.relnamespace
WHERE n.nspname='public' AND r.relname IN ('orders','order_items','order_entitlements','payments','store_payment_attempts','store_checkout_creation_receipts','store_audit_log','commerce_welcome_claims','commerce_free_reward_policies','commerce_free_reward_grants')
ORDER BY c.conrelid::regclass::text,c.conname;
SELECT r.rolname,n.nspname,p.oid::regprocedure AS signature,has_function_privilege(r.oid,p.oid,'EXECUTE') AS can_execute
FROM pg_roles r CROSS JOIN pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE r.rolname IN ('anon','authenticated','service_role') AND n.nspname='public'
AND p.proname IN ('begin_store_payment_attempt','complete_store_payment_attempt','claim_whatsapp_order','submit_store_duitnow_proof_v1','submit_competition_duitnow_proof_v1','guard_commerce_payment_owner','create_store_checkout_once_v1','recover_store_checkout_creation_v1','commerce_free_reward_quote_v1')
ORDER BY r.rolname,p.oid::regprocedure::text;
ROLLBACK;

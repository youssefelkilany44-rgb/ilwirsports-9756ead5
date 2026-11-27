-- Native test-only controls. Synthetic payment data and keys only.
DO $$ BEGIN IF current_database()<>'r75_payment_fixture' OR session_user<>'r75_bootstrap' OR current_setting('listen_addresses')<>'' THEN RAISE EXCEPTION 'WRONG_DATABASE'; END IF; END $$;
SET ROLE service_role;
SELECT set_config('request.jwt.claim.role','service_role',false);
DO $test$ DECLARE v jsonb; rev text; receipt jsonb; replay jsonb; k text:=repeat('a',64); actor uuid:='11111111-1111-4111-8111-111111111111'; other_actor uuid:='22222222-2222-4222-8222-222222222222'; BEGIN
 v:=public.admin_payment_readiness_v2();
 IF v->>'authority_version'<>'payment-authority-v2' OR v->>'mode'<>'sandbox' OR v->'ready'->>'hitpay'<>'false' THEN RAISE EXCEPTION 'MISSING_KEY_NOT_FAIL_CLOSED %',v; END IF;
 RAISE NOTICE 'PASS missing sandbox pair does not offer HitPay';
 BEGIN
  PERFORM public.hitpay_admin_set_secret('sandbox_api_key','fixture-invalid-nonadmin',other_actor);
  RAISE EXCEPTION 'NON_ADMIN_MUTATED';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM public.hitpay_admin_set_secret('sandbox_api_key','fixture-not-a-real-key',actor);
 PERFORM public.hitpay_admin_set_secret('sandbox_salt','fixture-not-a-real-salt',actor);
 v:=public.admin_payment_readiness_v2();
 IF v->'ready'->>'hitpay'<>'true' OR v->'hitpay_evidence'->>'source'<>'vault' THEN RAISE EXCEPTION 'SYNTHETIC_VAULT_PAIR_NOT_READY %',v; END IF;
 IF v->'domain_rules'->'memberships'->>'whatsapp'<>'false' OR v->'domain_rules'->'boosts'->>'duitnow'<>'false' THEN RAISE EXCEPTION 'LOCKED_DOMAIN_REGRESSION'; END IF;
 RAISE NOTICE 'PASS synthetic Vault pair + HitPay-only membership/boost policy';
 rev:=public.hitpay_config_revision_v1();
 receipt:=public.hitpay_confirm_config_v1(actor,rev,k,'{"kind":"rail","rail":"whatsapp","enabled":false}'::jsonb,NULL);
 IF receipt->>'receipt_id' IS NULL OR receipt->>'replayed'<>'false' OR public.admin_payment_readiness_v2()->'enabled'->>'whatsapp'<>'false' THEN RAISE EXCEPTION 'RAIL_CONFIRM_FAILED %',receipt; END IF;
 replay:=public.hitpay_confirm_config_v1(actor,rev,k,'{"kind":"rail","rail":"whatsapp","enabled":false}'::jsonb,NULL);
 IF replay->>'receipt_id' IS DISTINCT FROM receipt->>'receipt_id' OR replay->>'replayed'<>'true' THEN RAISE EXCEPTION 'REPLAY_FAILED'; END IF;
 RAISE NOTICE 'PASS editable global rail with durable receipt and replay';
 BEGIN
  PERFORM public.hitpay_confirm_config_v1(actor,rev,repeat('b',64),'{"kind":"rail","rail":"whatsapp","enabled":true}'::jsonb,NULL);
  RAISE EXCEPTION 'STALE_REVISION_MUTATED';
 EXCEPTION WHEN serialization_failure THEN NULL; END;
 BEGIN
  PERFORM public.hitpay_confirm_config_v1(other_actor,public.hitpay_config_revision_v1(),repeat('c',64),'{"kind":"rail","rail":"whatsapp","enabled":true}'::jsonb,NULL);
  RAISE EXCEPTION 'NON_ADMIN_MUTATED';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.hitpay_confirm_config_v1(actor,public.hitpay_config_revision_v1(),repeat('d',64),'{"kind":"mode","target":"live"}'::jsonb,'ok');
  RAISE EXCEPTION 'LIVE_SWITCH_BYPASSED';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS stale revision, unauthorized actor and unreleased Live switch refused';
END $test$;
RESET ROLE;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.role','authenticated',false);
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
DO $$ BEGIN
 BEGIN UPDATE public.hitpay_settings SET mode='live' WHERE id=1; RAISE EXCEPTION 'DIRECT_SETTINGS_WRITE_ALLOWED'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.hitpay_admin_set_mode('live','11111111-1111-4111-8111-111111111111','ok'); RAISE EXCEPTION 'LEGACY_MODE_WRITER_ALLOWED'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS direct table and legacy mode writes denied';
END $$;
RESET ROLE;
SELECT count(*) AS confirmed_config_audit_receipts FROM public.admin_audit_log WHERE action='hitpay.config_confirmed_v1';
SELECT mode,hitpay_enabled,whatsapp_enabled,duitnow_enabled FROM public.hitpay_settings WHERE id=1;

CREATE FUNCTION public.fixture_draft_payload(product_id uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE p public.products;
BEGIN
 IF product_id IS NOT NULL THEN SELECT * INTO STRICT p FROM products WHERE id = product_id; END IF;
 RETURN jsonb_build_object('title',CASE WHEN product_id IS NULL THEN 'Fixture promo' ELSE p.title || ' — New Drop' END,
  'body','Fixture copy only','url',CASE WHEN product_id IS NULL THEN 'https://ilwirsports.app/store' ELSE '/product/' || p.slug END,
  'icon_url',NULL,'image_url',NULL,'audience','{"type":"all"}'::jsonb,'category','promos',
  'deep_link_target',jsonb_build_object('type','store','id',product_id),'is_test',false,
  'created_by','00000000-0000-4000-8000-000000000001','scheduled_at',NULL);
END;
$$;
CREATE FUNCTION public.fixture_save_draft(nonce text,product_id uuid DEFAULT NULL) RETURNS jsonb LANGUAGE sql AS $$
 SELECT public.omni_save_mcp_push_draft('00000000-0000-4000-8000-000000000001',
  CASE WHEN product_id IS NULL THEN 'admin_send_promo_campaign' ELSE 'admin_broadcast_product_launch' END,
  nonce,repeat('f',64),repeat('e',64),public.fixture_draft_payload(product_id),product_id,
  CASE WHEN product_id IS NULL THEN NULL ELSE (SELECT public.omni_mcp_product_launch_source(p) FROM public.products p WHERE id = product_id) END,
  CASE WHEN product_id IS NULL THEN NULL ELSE 'all_athletes' END,'[]','Fixture reviewed draft','native-fixture')
$$;
CREATE FUNCTION public.fixture_approve_draft(c uuid,nonce text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE preview jsonb; users uuid[];
BEGIN
 preview := public.omni_preview_push_campaign_approval('00000000-0000-4000-8000-000000000001',c,NULL);
 SELECT array_agg(value::uuid ORDER BY value::uuid) INTO users FROM jsonb_array_elements_text(preview->'approved_users');
 RETURN public.omni_confirm_push_campaign_approval('00000000-0000-4000-8000-000000000001',c,(preview->>'revision')::bigint,
  preview->'payload',users,NULL,nonce,repeat('c',64));
END;
$$;
CREATE FUNCTION public.fixture_cancel_drafts() RETURNS void LANGUAGE sql AS $$
 UPDATE public.push_campaigns SET status = 'cancelled' WHERE status IN ('draft','queued','scheduled','sending')
$$;
-- Only this disposable fixture moves timestamps, with its evidence guard restored
-- immediately, to exercise delayed approval without a 25-hour sleep.
CREATE FUNCTION public.fixture_age_draft(c uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 ALTER TABLE public.omni_mcp_push_draft_receipts DISABLE TRIGGER omni_mcp_push_draft_evidence_guard;
 UPDATE public.omni_mcp_push_draft_receipts SET created_at = now()-interval '25 hours' WHERE campaign_id = c;
 ALTER TABLE public.omni_mcp_push_draft_receipts ENABLE TRIGGER omni_mcp_push_draft_evidence_guard;
 UPDATE public.push_campaigns SET created_at = now()-interval '25 hours' WHERE id = c;
END;
$$;
CREATE FUNCTION public.fixture_prepare(c uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 PERFORM public.prepare_push_campaign_snapshot(c);
 PERFORM public.prepare_push_campaign_recipients(c,preparation_token,
  ARRAY(SELECT registration_id FROM public.push_delivery_attempts WHERE campaign_id = c),'promos',NULL)
 FROM public.push_campaigns WHERE id = c;
 -- Fixture models the already completed root recipient reservation. Production
 -- reservation authority is unchanged; final start below is the real root RPC.
 INSERT INTO public.promo_delivery_reservations(user_id,event_key,source,campaign_id)
 SELECT DISTINCT d.recipient_id,'store_launch:'||(pc.deep_link_target->>'id'),'campaign_dispatch',c
 FROM public.push_delivery_attempts d JOIN public.push_campaigns pc ON pc.id = d.campaign_id WHERE pc.id = c;
 PERFORM public.claim_push_delivery_batch(c);
END;
$$;

SELECT test_assert(NOT has_function_privilege('anon','public.omni_save_mcp_push_draft(uuid,text,text,text,text,jsonb,uuid,jsonb,text,jsonb,text,text)','EXECUTE'),'anonymous draft denied');
SELECT test_assert(NOT has_function_privilege('authenticated','public.omni_save_mcp_push_draft(uuid,text,text,text,text,jsonb,uuid,jsonb,text,jsonb,text,text)','EXECUTE'),'authenticated SQL draft denied');
SELECT test_assert(has_function_privilege('service_role','public.omni_save_mcp_push_draft(uuid,text,text,text,text,jsonb,uuid,jsonb,text,jsonb,text,text)','EXECUTE'),'service draft RPC granted');
SELECT test_assert(NOT has_table_privilege('service_role','public.omni_mcp_push_draft_receipts','INSERT,UPDATE,DELETE'),'receipt direct mutation denied');
SELECT test_assert(NOT has_function_privilege('anon','public.omni_mcp_push_producer_source_allowed(uuid)','EXECUTE')
 AND NOT has_function_privilege('authenticated','public.omni_mcp_push_producer_source_allowed(uuid)','EXECUTE')
 AND NOT has_function_privilege('service_role','public.omni_mcp_push_producer_source_allowed(uuid)','EXECUTE'),'source hook is private to canonical definer');
SELECT test_assert(NOT public.omni_mcp_push_producer_source_allowed('ffffffff-ffff-4fff-8fff-ffffffffffff'),'missing campaign is not source-authorized');

DO $$
DECLARE r jsonb; c uuid; n integer; old_payload jsonb;
BEGIN
 r := fixture_save_draft(repeat('a',22)); c := (r->>'campaign_id')::uuid;
 PERFORM test_assert(r->>'campaign_status' = 'draft' AND r->>'replayed' = 'false','confirmed promo creates draft');
 PERFORM test_assert((SELECT count(*) = 1 FROM store_audit_log WHERE id = (r->>'audit_id')::uuid),'required draft audit');
 PERFORM test_assert(NOT EXISTS (SELECT 1 FROM omni_push_campaign_approvals WHERE campaign_id = c),'producer token is not approval');
 PERFORM test_assert(NOT EXISTS (SELECT 1 FROM push_delivery_attempts WHERE campaign_id = c),'producer does not create attempts');
 PERFORM test_assert(NOT EXISTS (SELECT 1 FROM promo_delivery_reservations),'draft consumes no recipient cap');
 PERFORM test_error(format('UPDATE push_campaigns SET status=''queued'' WHERE id=%L',c),'push_campaign_approval_required');
 PERFORM test_error(format('SELECT fixture_approve_draft(%L,repeat(''b'',22))',c),'push_approval_activation_disabled');
 PERFORM test_assert((fixture_save_draft(repeat('a',22))->>'campaign_id')::uuid = c,'same-token replay returns original');
 PERFORM test_assert((fixture_save_draft(repeat('a',22))->>'replayed')::boolean,'replay classified');
 SELECT count(*) INTO n FROM push_campaigns;
 PERFORM test_error($q$SELECT omni_save_mcp_push_draft('00000000-0000-4000-8000-000000000001','admin_send_promo_campaign',repeat('a',22),repeat('f',64),repeat('e',64),jsonb_set(fixture_draft_payload(),'{body}','"Changed"'),NULL,NULL,NULL,'[]','Fixture reviewed draft','native-fixture')$q$,'mcp_push_draft_replay_mismatch');
 PERFORM test_assert((SELECT count(*) = n FROM push_campaigns),'changed intent creates nothing');
 PERFORM test_error(format('UPDATE omni_mcp_push_draft_receipts SET reason=''Changed reason'' WHERE campaign_id=%L',c),'mcp_push_draft_evidence_immutable');
 UPDATE omni_push_campaign_policy SET enabled = true;
 PERFORM fixture_approve_draft(c,repeat('b',22));
 PERFORM test_assert((SELECT status = 'queued' FROM push_campaigns WHERE id = c),'separate canonical token queues');
 PERFORM test_assert((omni_get_mcp_push_draft('00000000-0000-4000-8000-000000000001','admin_send_promo_campaign',repeat('a',22),repeat('f',64),repeat('e',64))->>'campaign_status') = 'queued','draft replay reports current status without sending');
 PERFORM fixture_cancel_drafts();
END;
$$;
SELECT 'PASS draft only, canonical policy, exact replay and evidence retention';

SELECT test_error($q$SELECT omni_save_mcp_push_draft('00000000-0000-4000-8000-000000000001','admin_send_promo_campaign',repeat('0',22),repeat('f',64),repeat('e',64),jsonb_set(fixture_draft_payload(),'{title}',to_jsonb(repeat('T',81))),NULL,NULL,NULL,'[]','Fixture reviewed draft','native-fixture')$q$,'mcp_push_draft_input_invalid');
SELECT test_error($q$SELECT omni_save_mcp_push_draft('00000000-0000-4000-8000-000000000001','admin_send_promo_campaign',repeat('0',22),repeat('f',64),repeat('e',64),jsonb_set(fixture_draft_payload(),'{body}',to_jsonb(repeat('B',241))),NULL,NULL,NULL,'[]','Fixture reviewed draft','native-fixture')$q$,'mcp_push_draft_input_invalid');
SELECT test_error($q$SELECT omni_save_mcp_push_draft('00000000-0000-4000-8000-000000000001','admin_send_promo_campaign',repeat('0',22),repeat('f',64),repeat('e',64),fixture_draft_payload()||'{"status":"queued"}',NULL,NULL,NULL,'[]','Fixture reviewed draft','native-fixture')$q$,'mcp_push_draft_input_invalid');
SELECT test_assert(NOT EXISTS(SELECT 1 FROM mcp_confirm_token_uses WHERE nonce=repeat('0',22)),'oversize or queue-injecting payload cannot consume nonce');
SELECT 'PASS canonical copy bounds and draft-only payload allowlist';

CREATE FUNCTION public.fixture_fail_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture audit unavailable'; END; $$;
CREATE TRIGGER fixture_fail_audit BEFORE INSERT ON public.store_audit_log FOR EACH ROW EXECUTE FUNCTION public.fixture_fail_audit();
SELECT test_error($q$SELECT fixture_save_draft(repeat('d',22))$q$,'mcp_push_draft_audit_failed');
SELECT test_assert(NOT EXISTS(SELECT 1 FROM mcp_confirm_token_uses WHERE nonce=repeat('d',22)),'failed audit leaves nonce unspent');
SELECT test_assert(NOT EXISTS(SELECT 1 FROM push_campaigns WHERE status='draft'),'failed audit rolls back draft');
DROP TRIGGER fixture_fail_audit ON public.store_audit_log;
SELECT test_assert(fixture_save_draft(repeat('d',22))->>'campaign_status'='draft','same token succeeds after audit recovery');
SELECT fixture_cancel_drafts();
SELECT 'PASS atomic mandatory audit rollback and same-token recovery';

DO $$
DECLARE c uuid; p uuid := '00000000-0000-4000-8000-000000000010'; source jsonb; before_count bigint;
BEGIN
 SELECT omni_mcp_product_launch_source(products) INTO source FROM products WHERE id = p;
 UPDATE products SET currency = NULL WHERE id = p;
 PERFORM test_error(format('SELECT fixture_save_draft(repeat(''e'',22),%L)',p),'mcp_product_launch_source_invalid');
 UPDATE products SET currency = 'MYR',price_cents = NULL WHERE id = p;
 PERFORM test_error(format('SELECT fixture_save_draft(repeat(''e'',22),%L)',p),'mcp_product_launch_source_invalid');
 UPDATE products SET price_cents = 8500 WHERE id = p;
 UPDATE products SET title = 'Changed title' WHERE id = p;
 PERFORM test_error(format('SELECT omni_save_mcp_push_draft(''00000000-0000-4000-8000-000000000001'',''admin_broadcast_product_launch'',repeat(''e'',22),repeat(''f'',64),repeat(''e'',64),fixture_draft_payload(%L),%L,%L,''all_athletes'',''[]'',''Fixture reviewed draft'',''native-fixture'')',p,p,source),'mcp_product_launch_source_changed');
 UPDATE products SET title = 'Training Tee' WHERE id = p;
 c := (fixture_save_draft(repeat('e',22),p)->>'campaign_id')::uuid;
 PERFORM test_error(format('SELECT fixture_save_draft(repeat(''f'',22),%L)',p),'mcp_product_launch_cap_reached');
 PERFORM test_assert(NOT EXISTS(SELECT 1 FROM mcp_confirm_token_uses WHERE nonce=repeat('f',22)),'cap failure leaves nonce unspent');
 UPDATE products SET is_active = false WHERE id = p;
 PERFORM test_error(format('SELECT fixture_approve_draft(%L,repeat(''g'',22))',c),'mcp_product_launch_source_changed');
 PERFORM test_assert(NOT EXISTS(SELECT 1 FROM mcp_confirm_token_uses WHERE nonce=repeat('g',22)),'source revocation rolls back canonical nonce');
 PERFORM test_assert(NOT EXISTS(SELECT 1 FROM omni_push_campaign_approvals WHERE campaign_id=c),'source revocation rolls back approval');
 UPDATE products SET is_active = true WHERE id = p;
 PERFORM fixture_approve_draft(c,repeat('g',22));
 PERFORM test_assert((SELECT count(*)=1 FROM omni_mcp_product_launch_admissions WHERE campaign_id=c),'fresh launch admission recorded');
 PERFORM fixture_cancel_drafts();
END;
$$;
SELECT 'PASS verified source, no money defaults, draft cap and revocation before approval';

DO $$
DECLARE old_c uuid; competing uuid; p uuid := '00000000-0000-4000-8000-000000000010';
BEGIN
 old_c := (fixture_save_draft(repeat('h',22),p)->>'campaign_id')::uuid;
 PERFORM fixture_age_draft(old_c);
 competing := (fixture_save_draft(repeat('i',22))->>'campaign_id')::uuid;
 PERFORM fixture_approve_draft(competing,repeat('j',22));
 PERFORM test_error(format('SELECT fixture_approve_draft(%L,repeat(''k'',22))',old_c),'mcp_product_launch_cap_reached');
 PERFORM test_assert(NOT EXISTS(SELECT 1 FROM mcp_confirm_token_uses WHERE nonce=repeat('k',22)),'delayed cap denial rolls back approval nonce');
 UPDATE push_campaigns SET status='cancelled' WHERE id=competing;
 PERFORM fixture_approve_draft(old_c,repeat('k',22));
 PERFORM test_assert((SELECT admitted_at>now()-interval '1 minute' FROM omni_mcp_product_launch_admissions WHERE campaign_id=old_c),'old draft admitted in fresh window');
 PERFORM test_error(format('SELECT fixture_save_draft(repeat(''l'',22),%L)',p),'mcp_product_launch_cap_reached');
 PERFORM fixture_cancel_drafts();
END;
$$;
SELECT 'PASS delayed approval checks current cap and reserves fresh admission time';

DO $$
DECLARE c uuid; first_id uuid; second_id uuid; p uuid := '00000000-0000-4000-8000-000000000010'; before_reserved timestamptz;
BEGIN
 c := (fixture_save_draft(repeat('m',22),p)->>'campaign_id')::uuid;
 PERFORM fixture_approve_draft(c,repeat('n',22));
 PERFORM fixture_prepare(c);
 SELECT id INTO first_id FROM push_delivery_attempts WHERE campaign_id=c ORDER BY id LIMIT 1;
 SELECT id INTO second_id FROM push_delivery_attempts WHERE campaign_id=c ORDER BY id DESC LIMIT 1;
 PERFORM test_assert((SELECT start_push_delivery(id,claim_token) FROM push_delivery_attempts WHERE id=first_id),'current product permits real root provider-start');
 SELECT reserved_at INTO before_reserved FROM promo_delivery_reservations WHERE campaign_id=c;
 UPDATE products SET catalog_visible=false WHERE id=p;
 PERFORM test_error(format('SELECT start_push_delivery(id,claim_token) FROM push_delivery_attempts WHERE id=%L',second_id),'mcp_product_launch_source_changed');
 PERFORM test_assert((SELECT state='claimed' AND provider_started_at IS NULL FROM push_delivery_attempts WHERE id=second_id),'revocation refuses next start');
 PERFORM test_assert((SELECT reserved_at=before_reserved FROM promo_delivery_reservations WHERE campaign_id=c),'failed source fence rolls back cap retime');
 PERFORM settle_push_delivery(id,claim_token,'accepted','projects/fixture/messages/accepted') FROM push_delivery_attempts WHERE id=first_id;
 PERFORM record_push_tracking_receipt(id,notification_id,campaign_id,recipient_id,registration_id,registration_version,now()+interval '1 day','received') FROM push_delivery_attempts WHERE id=first_id;
 PERFORM test_assert((SELECT provider_accepted_count=1 AND received_count=1 FROM push_campaigns WHERE id=c),'late actual provider/device evidence survives source revocation');
 PERFORM fixture_cancel_drafts();
 UPDATE products SET catalog_visible=true WHERE id=p;
 DELETE FROM promo_delivery_reservations;
END;
$$;
SELECT 'PASS per-device source fence, cap rollback and late settlement after revocation';

SET request.jwt.claim.role = 'authenticated';
SELECT test_error($q$SELECT fixture_save_draft(repeat('p',22))$q$,'push_approval_forbidden');
SET request.jwt.claim.role = 'service_role';
DELETE FROM user_roles WHERE user_id='00000000-0000-4000-8000-000000000001';
SELECT test_error($q$SELECT fixture_save_draft(repeat('p',22))$q$,'push_approval_forbidden');
INSERT INTO user_roles VALUES ('00000000-0000-4000-8000-000000000001','admin');
SELECT 'PASS strict service/admin authority at the transaction boundary';

CREATE FUNCTION public.fixture_fail_nonce() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN IF NEW.nonce=repeat('q',22) THEN RAISE EXCEPTION 'fixture nonce unavailable'; END IF; RETURN NEW; END;
$$;
CREATE TRIGGER fixture_fail_nonce BEFORE INSERT ON public.mcp_confirm_token_uses FOR EACH ROW EXECUTE FUNCTION public.fixture_fail_nonce();
SELECT test_error($q$SELECT fixture_save_draft(repeat('q',22))$q$,'fixture nonce unavailable');
SELECT test_assert(NOT EXISTS(SELECT 1 FROM mcp_confirm_token_uses WHERE nonce=repeat('q',22)),'nonce failure rolls back nonce');
SELECT test_assert(NOT EXISTS(SELECT 1 FROM push_campaigns WHERE status='draft'),'nonce failure rolls back campaign');
SELECT test_assert((SELECT count(*) FROM store_audit_log)=(SELECT count(*) FROM omni_mcp_push_draft_receipts),'nonce failure rolls back audit');
DROP TRIGGER fixture_fail_nonce ON public.mcp_confirm_token_uses;
INSERT INTO mcp_confirm_token_uses(nonce,actor_id,tool) VALUES(repeat('q',22),'00000000-0000-4000-8000-000000000001','legacy_tool');
SELECT test_error($q$SELECT fixture_save_draft(repeat('q',22))$q$,'mcp_push_draft_token_used');
SELECT 'PASS nonce write failure and cross-tool replay leave no orphan draft/audit';

-- Prepare durable ids for the shell's independent-session contention cases.
CREATE TABLE fixture_saved(name text PRIMARY KEY,campaign_id uuid);
INSERT INTO fixture_saved VALUES('delayed-first',(fixture_save_draft(repeat('r',22),'00000000-0000-4000-8000-000000000010')->>'campaign_id')::uuid);
SELECT fixture_age_draft(campaign_id) FROM fixture_saved WHERE name='delayed-first';
INSERT INTO fixture_saved VALUES('delayed-second',(fixture_save_draft(repeat('s',22),'00000000-0000-4000-8000-000000000010')->>'campaign_id')::uuid);
SELECT fixture_age_draft(campaign_id) FROM fixture_saved WHERE name='delayed-second';

-- These are fixture observations, not a new dispatch path. Each contention
-- case has a fresh recipient, the real approval/snapshot/claim RPCs and one
-- selected actual attempt. Only the lease duration or custom quiet boundary is
-- shortened so an observed row wait can cross it without sleeping two minutes.
CREATE TABLE fixture_start_waits (
 name text PRIMARY KEY,campaign_id uuid NOT NULL,attempt_id uuid NOT NULL,
 user_id uuid NOT NULL,history_id uuid NOT NULL,boundary_at timestamptz,reserved_at timestamptz NOT NULL
);
CREATE FUNCTION public.fixture_prepare_start_wait(p_name text,p_nonce text,p_approval_nonce text,p_kind text) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE u uuid := gen_random_uuid(); c uuid; a uuid; h uuid; boundary timestamptz; reserved timestamptz;
BEGIN
 PERFORM fixture_cancel_drafts();
 DELETE FROM promo_delivery_reservations;
 INSERT INTO profiles(id,display_name,username) VALUES(u,'Fixture wait recipient','fixture-wait-'||u);
 INSERT INTO profiles_private(id) VALUES(u);
 IF p_kind='quiet' THEN
  boundary := clock_timestamp()+interval '3 seconds';
  UPDATE profiles_private SET notif_quiet_start=(boundary AT TIME ZONE 'UTC')::time,
   notif_quiet_end=((boundary+interval '1 minute') AT TIME ZONE 'UTC')::time,reminder_timezone='UTC' WHERE id=u;
 END IF;
 INSERT INTO fcm_tokens(user_id,token) VALUES(u,'fixture-wait-device-'||u);
 c := (fixture_save_draft(p_nonce,'00000000-0000-4000-8000-000000000010')->>'campaign_id')::uuid;
 PERFORM fixture_approve_draft(c,p_approval_nonce);
 PERFORM fixture_prepare(c);
 SELECT id,notification_id INTO STRICT a,h FROM push_delivery_attempts WHERE campaign_id=c AND recipient_id=u;
 IF p_kind='lease' THEN
  boundary := clock_timestamp()+interval '1 second';
  UPDATE push_delivery_attempts SET lease_until=boundary WHERE id=a;
 END IF;
 SELECT reserved_at INTO STRICT reserved FROM promo_delivery_reservations WHERE campaign_id=c AND user_id=u;
 INSERT INTO fixture_start_waits VALUES(p_name,c,a,u,h,boundary,reserved);
END;
$$;

-- Observe all history cases before asserting, so the old implementation's
-- lease and quiet failures are both retained. The real start RPC is unchanged;
-- an exception subtransaction preserves its atomic rollback evidence.
CREATE TABLE fixture_history_wait_results(name text PRIMARY KEY,result jsonb NOT NULL);
CREATE FUNCTION fixture_history_start_result(p_name text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE w fixture_start_waits; d push_delivery_attempts; c push_campaigns;
 h notification_history; r promo_delivery_reservations; allowed boolean; failure text; failure_state text; result jsonb;
BEGIN
 SELECT * INTO STRICT w FROM fixture_start_waits WHERE name=p_name;
 SELECT * INTO STRICT d FROM push_delivery_attempts WHERE id=w.attempt_id;
 BEGIN
  allowed:=start_push_delivery(d.id,d.claim_token);
 EXCEPTION WHEN OTHERS THEN failure:=SQLERRM; failure_state:=SQLSTATE;
 END;
 SELECT * INTO STRICT d FROM push_delivery_attempts WHERE id=w.attempt_id;
 SELECT * INTO STRICT c FROM push_campaigns WHERE id=w.campaign_id;
 SELECT * INTO STRICT h FROM notification_history WHERE id=w.history_id;
 SELECT * INTO STRICT r FROM promo_delivery_reservations WHERE campaign_id=w.campaign_id AND user_id=w.user_id;
 result:=jsonb_build_object('case',p_name,'start_allowed',allowed,'error',failure,'sqlstate',failure_state,
  'attempt_state',d.state,'attempt_error',d.error_code,'provider_started',d.provider_started_at IS NOT NULL,
  'provider_count',c.provider_started_count,'cap_retimed',r.reserved_at IS DISTINCT FROM w.reserved_at,
  'cap_original_retained',r.initial_reserved_at IS NOT DISTINCT FROM w.reserved_at,
  'history_state',h.push_state,'inbox_opened',h.opened_at IS NOT NULL,'inbox_clicked',h.clicked_at IS NOT NULL,
  'device_received',h.push_received_at IS NOT NULL,'observed_at',clock_timestamp());
 INSERT INTO fixture_history_wait_results VALUES(p_name,result);
 RETURN result;
END $$;
CREATE FUNCTION fixture_assert_history_waits() RETURNS void LANGUAGE plpgsql AS $$
DECLARE result jsonb; case_name text;
BEGIN
 PERFORM test_assert((SELECT count(*)=3 FROM fixture_history_wait_results),'all three history outcomes observed');
 SELECT r.result INTO STRICT result FROM fixture_history_wait_results r WHERE r.name='history-lease';
 PERFORM test_assert(result->>'error'='push_claim_expired_before_provider' AND result->>'sqlstate'='P0001'
  AND result->>'start_allowed' IS NULL AND result->>'attempt_state'='claimed','history wait crossing lease rolls back with exact final authorization failure');
 SELECT r.result INTO STRICT result FROM fixture_history_wait_results r WHERE r.name='history-quiet';
 PERFORM test_assert(result->>'start_allowed'='false' AND result->>'error' IS NULL
  AND result->>'attempt_state'='skipped' AND result->>'attempt_error'='promotional_policy_changed','history wait crossing quiet hours refuses provider');
 FOR case_name IN SELECT unnest(ARRAY['history-lease','history-quiet']) LOOP
  SELECT r.result INTO STRICT result FROM fixture_history_wait_results r WHERE r.name=case_name;
  PERFORM test_assert(result->>'provider_started'='false' AND result->>'provider_count'='0'
   AND result->>'cap_retimed'='false' AND result->>'cap_original_retained'='false'
   AND result->>'history_state'='claimed','history refusal has no provider/history/cap mutation: '||case_name);
 END LOOP;
 SELECT r.result INTO STRICT result FROM fixture_history_wait_results r WHERE r.name='history-current';
 PERFORM test_assert(result->>'start_allowed'='true' AND result->>'error' IS NULL
  AND result->>'attempt_state'='provider_started' AND result->>'provider_started'='true' AND result->>'provider_count'='1'
  AND result->>'cap_retimed'='true' AND result->>'cap_original_retained'='true'
  AND result->>'history_state'='provider_started','valid history waiter records exactly one provider start and retimes the original cap');
 PERFORM test_assert((SELECT bool_and(r.result->>'device_received'='false'
  AND (r.result->>'inbox_opened'='true' OR r.result->>'inbox_clicked'='true')) FROM fixture_history_wait_results r),'authorized inbox actions persist without inventing device delivery');
END $$;

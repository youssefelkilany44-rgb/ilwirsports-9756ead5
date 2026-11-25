-- Actual journey SQL, Agent02 quote read contract, root FCM/approval functions.
-- Deterministic journey clock only; provider/network IO is never performed.
CREATE OR REPLACE FUNCTION public.omni_free_journey_now() RETURNS timestamptz
LANGUAGE sql VOLATILE SET search_path=pg_catalog,public AS $$ SELECT now_at FROM public.test_clock $$;
INSERT INTO user_roles VALUES('00000000-0000-4000-8000-000000000001','admin');
UPDATE omni_push_campaign_policy SET enabled=true;
CREATE FUNCTION test_seed(channel_name text DEFAULT 'email',age_days integer DEFAULT 0,has_access boolean DEFAULT true,activate boolean DEFAULT true,scoped boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE u uuid:=gen_random_uuid(); product uuid:=gen_random_uuid(); variant uuid:=gen_random_uuid(); claim uuid:=gen_random_uuid(); ord uuid:=gen_random_uuid(); item uuid:=gen_random_uuid(); ent uuid:=gen_random_uuid(); grant_key uuid:=gen_random_uuid(); rev uuid:=gen_random_uuid(); at_time timestamptz:=omni_free_journey_now()-make_interval(days=>age_days); j uuid; r jsonb;
 target_product uuid:=gen_random_uuid(); target_variant uuid:=gen_random_uuid(); targets jsonb; issued_scope jsonb;
BEGIN
 INSERT INTO auth.users VALUES(u,'fixture-'||u::text||'@example.test',clock_timestamp());
 INSERT INTO profiles VALUES(u,'Fixture','fixture-'||left(u::text,8)); INSERT INTO profiles_private(id) VALUES(u);
 INSERT INTO marketing_email_consent VALUES(u,true,clock_timestamp(),NULL);
 INSERT INTO products(id,product_kind,billing_model) VALUES(product,CASE WHEN has_access THEN 'digital_download' ELSE 'physical' END,'free');
 INSERT INTO product_variants(id,product_id) VALUES(variant,product);
 INSERT INTO products(id) VALUES(target_product);
 INSERT INTO product_variants(id,product_id) VALUES(target_variant,target_product);
 targets:=jsonb_build_array(jsonb_build_object('variant_id',target_variant,'unit_cost_cents',20));
 IF scoped THEN issued_scope:=jsonb_build_object('version',1,'product_ids',jsonb_build_array(target_product),'collection_ids','[]'::jsonb,
  'catalog_revision',repeat('a',64),'resolved_targets',jsonb_build_array(jsonb_build_object('variant_id',target_variant,'product_id',target_product,'collection_id',NULL))); END IF;
 INSERT INTO orders(id,user_id,status,payment_mode) VALUES(ord,u,CASE WHEN has_access THEN 'paid' ELSE 'delivered' END,'free');
 INSERT INTO order_items VALUES(item,ord,variant,0,1);INSERT INTO free_claims VALUES(claim,product,variant,u,NULL,ord);
 IF has_access THEN INSERT INTO product_entitlements(id,product_id,order_id,order_item_id,user_id,status,created_at) VALUES(ent,product,ord,item,u,'active',at_time); END IF;
 INSERT INTO commerce_free_reward_policies VALUES(product,true,10,60,'MYR',1000,targets,'fixture approved terms',rev,issued_scope);
 INSERT INTO commerce_free_reward_grants VALUES(grant_key,u,claim,product,rev,targets,1000,10,'MYR',at_time,omni_free_journey_now()+interval '60 days',issued_scope);
 r:=omni_configure_free_journey('00000000-0000-4000-8000-000000000001',product,NULL,jsonb_build_object('channel',channel_name,'locale','en','stages',
 '[{"day":0,"title":"Your free product","body":"Open your library."},{"day":3,"title":"A useful next step","body":"Your library remains available."},{"day":7,"title":"Account reward","body":"Review details before checkout."}]'::jsonb));
 PERFORM test_assert(r->>'state'='saved_disabled' AND (r->'policy'->>'enabled')::boolean=false,'configuration never activates');
 IF activate THEN UPDATE omni_free_journey_policies SET enabled=true,activated_at=clock_timestamp() WHERE source_product_id=product; END IF;
 PERFORM omni_enroll_free_journey(grant_key);
 SELECT id INTO j FROM omni_free_journeys WHERE omni_free_journeys.grant_id=grant_key;
 INSERT INTO fcm_tokens(user_id,token) VALUES(u,'fixture-token:'||u::text);
 RETURN jsonb_build_object('user',u,'grant',grant_key,'source',product,'claim',claim,'order',ord,'entitlement',ent,'journey',j,
  'target_product',target_product,'target_variant',target_variant,'issued_revision',rev);
END $$;
CREATE FUNCTION test_contact(s jsonb,stage_number integer DEFAULT 1) RETURNS uuid LANGUAGE sql AS $$
 SELECT id FROM omni_free_journey_contacts WHERE journey_id=(s->>'journey')::uuid AND stage=stage_number
$$;
CREATE FUNCTION test_approve_push(cid uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE p jsonb; users uuid[];
BEGIN
 p:=omni_preview_push_campaign_approval('00000000-0000-4000-8000-000000000001',cid,NULL);
 SELECT array_agg(value::uuid ORDER BY value::uuid) INTO users FROM jsonb_array_elements_text(p->'approved_users');
 PERFORM omni_confirm_push_campaign_approval('00000000-0000-4000-8000-000000000001',cid,(p->>'revision')::bigint,p->'payload',users,NULL,left(replace(gen_random_uuid()::text,'-',''),22),repeat('e',64));
END $$;
CREATE FUNCTION test_prepare_push(cid uuid,uid uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 PERFORM prepare_push_campaign_snapshot(cid);
 -- Reservation is the existing canonical campaign event. The actual root
 -- provider-start function below rechecks/retimes this one row atomically.
 INSERT INTO promo_delivery_reservations(user_id,event_key,source,campaign_id) VALUES(uid,'campaign:'||cid::text,'campaign_dispatch',cid);
 PERFORM prepare_push_campaign_recipients(cid,preparation_token,ARRAY(SELECT registration_id FROM push_delivery_attempts WHERE campaign_id=cid),'promo',NULL) FROM push_campaigns WHERE id=cid;
 PERFORM claim_push_delivery_batch(cid);
END $$;

CREATE TABLE test_saved(name text PRIMARY KEY,seed jsonb,lease jsonb);
DO $$
DECLARE s jsonb; t jsonb; r jsonb; c uuid; cid uuid; u uuid; boundary timestamptz; time0 timestamptz:=(SELECT now_at FROM test_clock); attempt uuid; n integer;
 scoped_case boolean; original_grant jsonb; original_quote jsonb; frozen_reward jsonb; cart jsonb; welcome_state text; expected_quote text; expected_reason text; welcome_order uuid;
BEGIN
 PERFORM test_assert(NOT has_function_privilege('authenticated','omni_enroll_free_journey(uuid)','EXECUTE'),'authenticated cannot enroll');
 PERFORM test_assert(NOT has_function_privilege('authenticated','omni_begin_free_journey_email(uuid,uuid,uuid,text,boolean)','EXECUTE'),'authenticated cannot start');
 PERFORM test_assert(NOT has_table_privilege('service_role','omni_free_journeys','UPDATE'),'service cannot bypass state RPC');
 s:=test_seed('email',0,true,false);
 PERFORM test_assert(s->>'journey' IS NULL,'default-off has no enrollment');
 PERFORM test_assert(NOT omni_enroll_free_journey((s->>'grant')::uuid),'default-off repeated source');
 UPDATE omni_free_journey_policies SET enabled=true WHERE source_product_id=(s->>'source')::uuid;
 PERFORM test_assert(omni_enroll_free_journey((s->>'grant')::uuid),'successful exact access/grant anchor');
 s:=jsonb_set(s,'{journey}',to_jsonb((SELECT id::text FROM omni_free_journeys WHERE grant_id=(s->>'grant')::uuid)));
 PERFORM test_assert(NOT omni_enroll_free_journey((s->>'grant')::uuid),'one grant/family enrollment');
 SELECT ends_at INTO boundary FROM omni_free_journeys WHERE id=(s->>'journey')::uuid;
 UPDATE product_entitlements SET downloads_used=downloads_used+10 WHERE id=(s->>'entitlement')::uuid;
 PERFORM test_assert(NOT omni_enroll_free_journey((s->>'grant')::uuid),'downloads do not enroll again');
 PERFORM test_assert((SELECT ends_at=boundary FROM omni_free_journeys WHERE id=(s->>'journey')::uuid),'downloads do not extend horizon');
 PERFORM test_error(format('UPDATE omni_free_journeys SET ends_at=ends_at+interval ''1 day'' WHERE id=%L',s->>'journey'),'free_journey_anchor_immutable');
 PERFORM test_assert(jsonb_array_length(omni_free_journey_due_contacts(99,true,true)->'contacts')<=3,'hard bounded due receipt');
 t:=test_seed('email',0,false,true);
 PERFORM test_assert(t->>'journey' IS NULL,'physical delivered status is not digital access');
 PERFORM test_assert(NOT omni_enroll_free_journey((t->>'grant')::uuid),'physical remains unsupported');

 -- Complete three successful stages on the unchanged original horizon.
 FOR n IN 1..3 LOOP
  UPDATE test_clock SET now_at=time0+make_interval(days=>CASE n WHEN 1 THEN 0 WHEN 2 THEN 3 ELSE 7 END);
  c:=test_contact(s,n);r:=omni_claim_free_journey_contact(c);
  PERFORM test_assert(r->>'state'='ready',format('due email stage %s lease: %s',n,r));
  PERFORM test_assert(r->'payload'->>'body' !~ '(\+?[0-9][[:space:].-]?){8,}[0-9]','rendered actual reward details pass existing phone privacy guard');
  PERFORM test_assert(position('IFR-' in (r->'payload'->>'body'))=0,'private account code stays in authoritative receipt');
  PERFORM test_assert((SELECT count(*)=n-1 FROM promo_delivery_reservations WHERE user_id=(s->>'user')::uuid),'claim does not consume cap');
  PERFORM test_assert(omni_begin_free_journey_email(c,(r->>'lease_token')::uuid,(s->>'user')::uuid,'fixture-'||(s->>'user')||'@example.test',true),'fresh email fence');
  PERFORM test_assert(NOT omni_begin_free_journey_email(c,(r->>'lease_token')::uuid,(s->>'user')::uuid,'fixture-'||(s->>'user')||'@example.test',true),'single-use email start');
  PERFORM omni_settle_free_journey_email(c,(r->>'lease_token')::uuid,(s->>'user')::uuid,'accepted','fixture-email-'||n::text);
 END LOOP;
 PERFORM test_assert((SELECT state='completed' FROM omni_free_journeys WHERE id=(s->>'journey')::uuid),'three stages complete');
 PERFORM test_assert((SELECT count(*)=3 FROM promo_delivery_reservations WHERE user_id=(s->>'user')::uuid),'exactly three shared slots');
 UPDATE test_clock SET now_at=time0+interval '30 days';
 PERFORM test_assert(NOT omni_enroll_free_journey((s->>'grant')::uuid),'long reward expiry cannot reopen journey');
 UPDATE test_clock SET now_at=time0;

 s:=test_seed();c:=test_contact(s);r:=omni_claim_free_journey_contact(c);
 UPDATE marketing_email_consent SET opted_in=false,unsubscribed_at=now() WHERE user_id=(s->>'user')::uuid;
 UPDATE marketing_email_consent SET opted_in=true,unsubscribed_at=NULL WHERE user_id=(s->>'user')::uuid;
 PERFORM test_assert(NOT omni_begin_free_journey_email(c,(r->>'lease_token')::uuid,(s->>'user')::uuid,'fixture-'||(s->>'user')||'@example.test',true),'withdrawal remains terminal after reconsent');
 PERFORM omni_settle_free_journey_email(c,(r->>'lease_token')::uuid,(s->>'user')::uuid,'skipped');
 PERFORM test_assert((SELECT reason='consent_withdrawn' FROM omni_free_journeys WHERE id=(s->>'journey')::uuid),'permanent consent reason');

 s:=test_seed();c:=test_contact(s);
 UPDATE product_entitlements SET status='revoked' WHERE id=(s->>'entitlement')::uuid;
 UPDATE product_entitlements SET status='active' WHERE id=(s->>'entitlement')::uuid;
 PERFORM test_assert(omni_claim_free_journey_contact(c)->>'state'='skipped','reactivation does not resurrect old journey');
 PERFORM test_assert((SELECT reason='access_revoked' FROM omni_free_journey_stops WHERE journey_id=(s->>'journey')::uuid),'permanent revocation receipt');

 s:=test_seed();c:=test_contact(s);r:=omni_claim_free_journey_contact(c);
 INSERT INTO orders(user_id,status,payment_mode,total_cents,subtotal_cents) VALUES((s->>'user')::uuid,'paid','live',100,100);
 PERFORM test_assert(NOT omni_begin_free_journey_email(c,(r->>'lease_token')::uuid,(s->>'user')::uuid,'fixture-'||(s->>'user')||'@example.test',true),'paid conversion stops before provider');
 PERFORM omni_settle_free_journey_email(c,(r->>'lease_token')::uuid,(s->>'user')::uuid,'skipped');
 PERFORM test_assert((SELECT reason='first_purchase_ineligible' FROM omni_free_journeys WHERE id=(s->>'journey')::uuid),'actual Agent02 quote blocked paid account without inventing a live-revenue metric');

 -- Agent02 30f7ce5 uses immutable issued terms, for both legacy NULL provenance
 -- and an explicit scoped grant. Future policy edits/disable do not revoke it.
 FOR scoped_case IN SELECT unnest(ARRAY[false,true]) LOOP
  s:=test_seed('email',0,true,true,scoped_case);c:=test_contact(s);u:=(s->>'user')::uuid;
  cart:=jsonb_build_array(jsonb_build_object('variant_id',s->>'target_variant','product_id',s->>'target_product','currency','MYR','quantity',1,'unit_price_cents',100));
  SELECT to_jsonb(g) INTO original_grant FROM commerce_free_reward_grants g WHERE id=(s->>'grant')::uuid;
  original_quote:=commerce_free_reward_quote_v1(u,cart,'MYR');
  PERFORM test_assert(original_quote->>'status'='available' AND original_quote->>'amount_cents'='10','issued cart terms are actually eligible');
  PERFORM test_assert(original_quote->>'effective_policy_revision'=s->>'issued_revision','effective revision is the immutable issued revision');
  PERFORM test_assert((original_grant->>'issued_scope' IS NOT NULL)=scoped_case,'legacy NULL provenance is not inferred');
  r:=omni_claim_free_journey_contact(c);
  SELECT reward_receipt INTO frozen_reward FROM omni_free_journey_contacts WHERE id=c;
  -- The later 5% policy can approve an 80% floor at cost15. It must not impose
  -- that floor on the original 10%, cost20, 10%-floor grant (retained77.7%).
  UPDATE commerce_free_reward_policies SET revision=gen_random_uuid(),percent=5,expiry_days=30,min_margin_bps=8000,
   targets=jsonb_build_array(jsonb_build_object('variant_id',s->>'target_variant','unit_cost_cents',15)) WHERE source_product_id=(s->>'source')::uuid;
  PERFORM test_assert(commerce_free_reward_quote_v1(u,cart,'MYR')=original_quote,'later policy revision/percent/expiry/cost/margin do not rewrite issued redemption');
  UPDATE commerce_free_reward_policies SET enabled=false WHERE source_product_id=(s->>'source')::uuid;
  PERFORM test_assert(commerce_free_reward_quote_v1(u,cart,'MYR')=original_quote,'disabling future issuance preserves issued redemption');
  PERFORM test_assert((SELECT to_jsonb(g)=original_grant FROM commerce_free_reward_grants g WHERE id=(s->>'grant')::uuid),'policy edits preserve every stored grant byte');
  PERFORM test_assert(omni_free_journey_reward(u,(s->>'grant')::uuid)=frozen_reward,'journey reward receipt stays stable after future-policy changes');
  PERFORM test_assert(omni_begin_free_journey_email(c,(r->>'lease_token')::uuid,u,'fixture-'||u||'@example.test',true),'issued terms remain valid at provider start after policy disable');
  PERFORM omni_settle_free_journey_email(c,(r->>'lease_token')::uuid,u,'accepted','fixture-issued-terms');
  UPDATE test_clock SET now_at=time0+interval '3 days';
  c:=test_contact(s,2);r:=omni_claim_free_journey_contact(c);
  PERFORM test_assert(r->>'state'='ready' AND (SELECT reward_receipt=frozen_reward FROM omni_free_journey_contacts WHERE id=c),'later contact reads the same issued terms with policy disabled');
  PERFORM test_assert(omni_begin_free_journey_email(c,(r->>'lease_token')::uuid,u,'fixture-'||u||'@example.test',true),'later contact uses unchanged account-bound reward');
  PERFORM omni_settle_free_journey_email(c,(r->>'lease_token')::uuid,u,'accepted','fixture-issued-later');
  UPDATE test_clock SET now_at=time0;
 END LOOP;
 RAISE NOTICE 'PASS issued terms: legacy/scoped current-policy edit and disable preserve original quote, grant and later journey contacts';

 -- A journey policy pause is a separate authority and still blocks dispatch.
 s:=test_seed();c:=test_contact(s);r:=omni_claim_free_journey_contact(c);
 UPDATE omni_free_journey_policies SET enabled=false WHERE source_product_id=(s->>'source')::uuid;
 PERFORM test_assert(NOT omni_begin_free_journey_email(c,(r->>'lease_token')::uuid,(s->>'user')::uuid,'fixture-'||(s->>'user')||'@example.test',true),'explicit journey pause still blocks provider start');
 PERFORM test_assert((SELECT reason='owner_paused' AND provider_started_at IS NULL FROM omni_free_journey_contacts WHERE id=c),'journey pause is distinct from future reward issuance disable');
 PERFORM omni_settle_free_journey_email(c,(r->>'lease_token')::uuid,(s->>'user')::uuid,'skipped');

 -- Inject malformed stored input only in this disposable read-contract schema.
 -- No production CHECK or immutable-grant trigger is disabled or altered.
 FOR n IN 1..3 LOOP
  s:=test_seed('email',0,true,true,true);c:=test_contact(s);r:=omni_claim_free_journey_contact(c);u:=(s->>'user')::uuid;
  UPDATE commerce_free_reward_grants SET issued_scope=CASE n
   WHEN 1 THEN 'null'::jsonb WHEN 2 THEN issued_scope-'catalog_revision'
   ELSE jsonb_set(issued_scope,'{resolved_targets,0,variant_id}',to_jsonb(gen_random_uuid()::text)) END WHERE id=(s->>'grant')::uuid;
  PERFORM test_assert(commerce_free_reward_quote_v1(u,NULL,NULL)->>'status'='source_unavailable','actual scope helper rejects malformed issued scope before no-cart availability');
  PERFORM test_assert(NOT omni_begin_free_journey_email(c,(r->>'lease_token')::uuid,u,'fixture-'||u||'@example.test',true),'malformed issued scope stops a pending provider start');
  PERFORM test_assert((SELECT state='stopped' AND reason='reward_unavailable' FROM omni_free_journeys WHERE id=(s->>'journey')::uuid),'malformed issued scope has a terminal unavailable reason');
  PERFORM test_assert(NOT EXISTS(SELECT 1 FROM promo_delivery_reservations WHERE user_id=u) AND NOT EXISTS(SELECT 1 FROM marketing_email_deliveries WHERE user_id=u),'malformed scope creates no provider intent or reservation');
  PERFORM omni_settle_free_journey_email(c,(r->>'lease_token')::uuid,u,'skipped');
 END LOOP;
 s:=test_seed('email',0,true,false,true);
 UPDATE commerce_free_reward_grants SET issued_scope='{}'::jsonb WHERE id=(s->>'grant')::uuid;
 UPDATE omni_free_journey_policies SET enabled=true WHERE source_product_id=(s->>'source')::uuid;
 PERFORM test_assert(NOT omni_enroll_free_journey((s->>'grant')::uuid),'malformed issued scope also blocks enrollment');
 RAISE NOTICE 'PASS malformed issued scope: JSON null, missing provenance, mismatched target and enrollment refusal';

 s:=test_seed('email',0,true,true,true);c:=test_contact(s);r:=omni_claim_free_journey_contact(c);u:=(s->>'user')::uuid;
 UPDATE orders SET status='cancelled' WHERE id=(s->>'order')::uuid;
 PERFORM test_assert(commerce_free_reward_quote_v1(u,NULL,NULL)->>'status'='source_unavailable','actual quote refuses invalid original free-claim order proof');
 PERFORM test_assert(NOT omni_begin_free_journey_email(c,(r->>'lease_token')::uuid,u,'fixture-'||u||'@example.test',true),'invalid source blocks before provider');
 PERFORM test_assert((SELECT state='stopped' AND reason='access_revoked' FROM omni_free_journeys WHERE id=(s->>'journey')::uuid),'invalid source remains a terminal access stop');
 PERFORM test_assert(NOT EXISTS(SELECT 1 FROM promo_delivery_reservations WHERE user_id=u) AND NOT EXISTS(SELECT 1 FROM marketing_email_deliveries WHERE user_id=u),'invalid source creates no provider intent');
 PERFORM omni_settle_free_journey_email(c,(r->>'lease_token')::uuid,u,'skipped');
 RAISE NOTICE 'PASS source proof: cancelled original order refuses quote and provider start';

 FOR welcome_state,expected_quote IN SELECT * FROM (VALUES
  ('pending','reserved'),('pending_review','reserved'),('paid','redeemed'),('refunded','redeemed'),('cancelled','reservation_review')) AS cases(order_state,quote_state) LOOP
  s:=test_seed('email',0,true,true,true);c:=test_contact(s);r:=omni_claim_free_journey_contact(c);u:=(s->>'user')::uuid;
  INSERT INTO orders(user_id,status,payment_mode,total_cents,subtotal_cents) VALUES(u,welcome_state,'live',100,100) RETURNING id INTO welcome_order;
  INSERT INTO commerce_welcome_claims VALUES(u,welcome_order);
  PERFORM test_assert(commerce_free_reward_quote_v1(u,NULL,NULL)->>'status'=expected_quote,'actual welcome claim remains authoritative: '||welcome_state);
  PERFORM test_assert(NOT omni_begin_free_journey_email(c,(r->>'lease_token')::uuid,u,'fixture-'||u||'@example.test',true),'welcome claim blocks before provider: '||welcome_state);
  expected_reason:=CASE WHEN expected_quote='redeemed' THEN 'reward_redeemed' ELSE 'reward_reserved' END;
  PERFORM test_assert((SELECT reason=expected_reason AND provider_started_at IS NULL FROM omni_free_journey_contacts WHERE id=c),'welcome state has truthful stop/defer reason: '||welcome_state);
  PERFORM test_assert((SELECT state=CASE WHEN expected_quote='redeemed' THEN 'stopped' ELSE 'active' END FROM omni_free_journeys WHERE id=(s->>'journey')::uuid),'redemption is terminal; a welcome reservation only defers: '||welcome_state);
  PERFORM test_assert(NOT EXISTS(SELECT 1 FROM promo_delivery_reservations WHERE user_id=u) AND NOT EXISTS(SELECT 1 FROM marketing_email_deliveries WHERE user_id=u),'welcome conflict creates no provider intent: '||welcome_state);
  PERFORM omni_settle_free_journey_email(c,(r->>'lease_token')::uuid,u,'skipped');
 END LOOP;
 RAISE NOTICE 'PASS welcome ledger: pending/review reservations defer, paid/refunded remain redeemed, unverified release stays reserved';

 UPDATE test_clock SET now_at=date_trunc('day',time0)+interval '13 hours 59 minutes';
 s:=test_seed();c:=test_contact(s);r:=omni_claim_free_journey_contact(c);
 UPDATE test_clock SET now_at=date_trunc('day',time0)+interval '14 hours';
 PERFORM test_assert(NOT omni_begin_free_journey_email(c,(r->>'lease_token')::uuid,(s->>'user')::uuid,'fixture-'||(s->>'user')||'@example.test',true),'MYT quiet begins before provider');
 PERFORM omni_settle_free_journey_email(c,(r->>'lease_token')::uuid,(s->>'user')::uuid,'skipped');
 PERFORM test_assert((SELECT state='waiting' AND reason='quiet_hours' FROM omni_free_journey_contacts WHERE id=c),'fresh quiet denial safely defers an unstarted lease');
 UPDATE test_clock SET now_at=time0;

 s:=test_seed();c:=test_contact(s);
 UPDATE test_clock SET now_at=time0+interval '504 hours';
 PERFORM test_assert(omni_claim_free_journey_contact(c)->>'reason'='journey_window_elapsed','long reward validity cannot extend 504-hour contact horizon');
 UPDATE test_clock SET now_at=time0;

 s:=test_seed('email',4);c:=test_contact(s,2);r:=omni_claim_free_journey_contact(c);
 PERFORM test_assert(r->>'state'='ready','newest due stage can be claimed');
 PERFORM omni_begin_free_journey_email(c,(r->>'lease_token')::uuid,(s->>'user')::uuid,'fixture-'||(s->>'user')||'@example.test',true);
 PERFORM omni_settle_free_journey_email(c,(r->>'lease_token')::uuid,(s->>'user')::uuid,'accepted','fixture-late-stage');
 PERFORM test_assert(omni_claim_free_journey_contact(test_contact(s,1))->>'reason'='newer_stage_due','older missed stages cannot catch up');

 s:=test_seed();c:=test_contact(s);r:=omni_claim_free_journey_contact(c);
 PERFORM omni_cancel_free_journey('00000000-0000-4000-8000-000000000001',(s->>'journey')::uuid);
 PERFORM test_assert(NOT omni_begin_free_journey_email(c,(r->>'lease_token')::uuid,(s->>'user')::uuid,'fixture-'||(s->>'user')||'@example.test',true),'cancel before start');
 PERFORM omni_settle_free_journey_email(c,(r->>'lease_token')::uuid,(s->>'user')::uuid,'skipped');

 s:=test_seed();c:=test_contact(s);r:=omni_claim_free_journey_contact(c);
 PERFORM test_assert(omni_begin_free_journey_email(c,(r->>'lease_token')::uuid,(s->>'user')::uuid,'fixture-'||(s->>'user')||'@example.test',true),'unknown test starts once');
 DELETE FROM user_roles WHERE user_id='00000000-0000-4000-8000-000000000001';
 PERFORM omni_settle_free_journey_email(c,(r->>'lease_token')::uuid,(s->>'user')::uuid,'ambiguous');
 INSERT INTO user_roles VALUES('00000000-0000-4000-8000-000000000001','admin');
 PERFORM test_assert((SELECT state='review' FROM omni_free_journeys WHERE id=(s->>'journey')::uuid),'unknown retains evidence after role revocation');
 PERFORM test_assert(omni_claim_free_journey_contact(c)->>'state'='done','unknown never retries');
 PERFORM test_assert((SELECT count(*)=1 FROM promo_delivery_reservations WHERE user_id=(s->>'user')::uuid),'unknown keeps shared reservation');

 s:=test_seed();c:=test_contact(s);r:=omni_claim_free_journey_contact(c);
 INSERT INTO promo_delivery_reservations(user_id,event_key,source,campaign_id,reserved_at) VALUES((s->>'user')::uuid,'fixture:other','campaign_dispatch',gen_random_uuid(),time0);
 PERFORM test_assert(NOT omni_begin_free_journey_email(c,(r->>'lease_token')::uuid,(s->>'user')::uuid,'fixture-'||(s->>'user')||'@example.test',true),'push shared cap blocks email at final start');
 PERFORM omni_settle_free_journey_email(c,(r->>'lease_token')::uuid,(s->>'user')::uuid,'skipped');
 PERFORM test_assert((SELECT state='waiting' FROM omni_free_journey_contacts WHERE id=c),'cap denial defers only before any provider start');

 -- Root canonical approval + exact linked audience + provider-start authority.
 s:=test_seed('push');c:=test_contact(s);r:=omni_claim_free_journey_contact(c);cid:=(r->>'campaign_id')::uuid;u:=(s->>'user')::uuid;
 INSERT INTO fcm_tokens(user_id,token) VALUES(u,'fixture-second-device:'||u::text);
 PERFORM test_assert(r->>'state'='push_ready','push creates only a linked draft');
 PERFORM test_assert((SELECT status='draft' AND journey_stage_id=c FROM push_campaigns WHERE id=cid),'stable stage link');
 PERFORM test_error(format('UPDATE push_campaigns SET body=''changed'' WHERE id=%L',cid),'free_journey_campaign_payload_immutable');
 PERFORM test_assert(omni_validate_free_journey_push_draft(c,cid,(r->>'lease_token')::uuid),'fresh standing approval policy');
 PERFORM test_approve_push(cid);
 PERFORM omni_finish_free_journey_push_approval(c,cid,(r->>'lease_token')::uuid);
 PERFORM test_prepare_push(cid,u);
 SELECT id INTO attempt FROM push_delivery_attempts WHERE campaign_id=cid ORDER BY id LIMIT 1;
 PERFORM test_assert((SELECT start_push_delivery(id,claim_token) FROM push_delivery_attempts WHERE id=attempt),'root exact final stage guard starts provider once');
 PERFORM test_assert(start_push_delivery(id,claim_token),'same contact permits its second approved device') FROM push_delivery_attempts WHERE campaign_id=cid AND id<>attempt;
 PERFORM test_assert((SELECT provider_started_at IS NOT NULL FROM omni_free_journey_contacts WHERE id=c),'one stage start receipt');
 PERFORM settle_push_delivery(id,claim_token,'accepted','projects/fixture/messages/'||id::text) FROM push_delivery_attempts WHERE campaign_id=cid;
 PERFORM test_assert(omni_claim_free_journey_contact(c)->>'state'='accepted','journey reconciles real provider receipt');
 PERFORM test_assert((SELECT count(*)=1 FROM promo_delivery_reservations WHERE user_id=u),'push uses only root canonical reservation');
 PERFORM test_assert((SELECT provider_started_count=2 AND provider_accepted_count=2 FROM push_campaigns WHERE id=cid),'two devices remain one journey contact');
 PERFORM test_assert((SELECT received_count=0 FROM push_campaigns WHERE id=cid),'provider acceptance is not device delivery');

 s:=test_seed('push');c:=test_contact(s);r:=omni_claim_free_journey_contact(c);cid:=(r->>'campaign_id')::uuid;u:=(s->>'user')::uuid;
 PERFORM test_approve_push(cid);PERFORM omni_finish_free_journey_push_approval(c,cid,(r->>'lease_token')::uuid);PERFORM test_prepare_push(cid,u);
 UPDATE product_entitlements SET status='revoked' WHERE id=(s->>'entitlement')::uuid;
 SELECT id INTO attempt FROM push_delivery_attempts WHERE campaign_id=cid;
 PERFORM test_assert(NOT (SELECT start_push_delivery(id,claim_token) FROM push_delivery_attempts WHERE id=attempt),'access revoked after snapshot blocks root provider start');
 PERFORM test_assert((SELECT provider_started_at IS NULL FROM omni_free_journey_contacts WHERE id=c),'failed guard does not consume stage start');

 s:=test_seed('push');c:=test_contact(s);r:=omni_claim_free_journey_contact(c);cid:=(r->>'campaign_id')::uuid;u:=(s->>'user')::uuid;
 PERFORM test_approve_push(cid);PERFORM omni_finish_free_journey_push_approval(c,cid,(r->>'lease_token')::uuid);PERFORM test_prepare_push(cid,u);
 SELECT id INTO attempt FROM push_delivery_attempts WHERE campaign_id=cid;
 PERFORM start_push_delivery(id,claim_token) FROM push_delivery_attempts WHERE id=attempt;
 PERFORM settle_push_delivery(id,claim_token,'unknown',NULL,'fixture_timeout') FROM push_delivery_attempts WHERE id=attempt;
 PERFORM test_assert(omni_claim_free_journey_contact(c)->>'state'='ambiguous','root unknown is permanent journey review');
 PERFORM test_assert(omni_claim_free_journey_contact(c)->>'state'='done','unknown push cannot create a replacement campaign');
 PERFORM test_assert((SELECT count(*)=1 FROM push_campaigns WHERE journey_stage_id=c),'one immutable campaign per stage');

 s:=test_seed('push');c:=test_contact(s);r:=omni_claim_free_journey_contact(c);cid:=(r->>'campaign_id')::uuid;u:=(s->>'user')::uuid;
 PERFORM test_approve_push(cid);PERFORM omni_finish_free_journey_push_approval(c,cid,(r->>'lease_token')::uuid);PERFORM test_prepare_push(cid,u);
 INSERT INTO promo_delivery_reservations(user_id,event_key,source,campaign_id) VALUES(u,'fixture:email','marketing_email',gen_random_uuid());
 SELECT id INTO attempt FROM push_delivery_attempts WHERE campaign_id=cid;
 PERFORM test_assert(NOT (SELECT start_push_delivery(id,claim_token) FROM push_delivery_attempts WHERE id=attempt),'email shared cap blocks root before journey start');
 PERFORM test_assert((SELECT provider_started_at IS NULL FROM omni_free_journey_contacts WHERE id=c),'failed shared cap never marks journey started');

 -- Exact-hour horizon stays 504 hours across a session DST boundary, while
 -- the frozen reward receipt remains comparable after another timezone change.
 UPDATE test_clock SET now_at='2027-03-01T02:00:00Z';
 PERFORM set_config('TimeZone','America/New_York',true);
 s:=test_seed();c:=test_contact(s);r:=omni_claim_free_journey_contact(c);
 PERFORM test_assert((SELECT extract(epoch FROM ends_at-access_at)=504*3600 FROM omni_free_journeys WHERE id=(s->>'journey')::uuid),'DST cannot extend or shorten the 21-day horizon');
 PERFORM set_config('TimeZone','UTC',true);
 PERFORM test_assert(omni_begin_free_journey_email(c,(r->>'lease_token')::uuid,(s->>'user')::uuid,'fixture-'||(s->>'user')||'@example.test',true),'timezone-independent frozen reward receipt');
 PERFORM omni_settle_free_journey_email(c,(r->>'lease_token')::uuid,(s->>'user')::uuid,'accepted','fixture-timezone');
 UPDATE test_clock SET now_at=time0;

 -- Known ineligible sources are filtered before the 100-grant enrollment
 -- bound, so a leading paid cohort cannot permanently starve a later account.
 FOR n IN 1..101 LOOP
  t:=test_seed('email',0,true,false);
  INSERT INTO orders(user_id,status,payment_mode,total_cents,subtotal_cents) VALUES((t->>'user')::uuid,'paid','live',100,100);
  UPDATE commerce_free_reward_grants SET issued_at=issued_at-interval '1 hour' WHERE id=(t->>'grant')::uuid;
  UPDATE omni_free_journey_policies SET enabled=true WHERE source_product_id=(t->>'source')::uuid;
 END LOOP;
 t:=test_seed('email',0,true,false);
 UPDATE omni_free_journey_policies SET enabled=true WHERE source_product_id=(t->>'source')::uuid;
 PERFORM test_assert((omni_free_journey_due_contacts(3,true,true)->>'enrolled')::int=1,'ineligible leading cohort cannot starve valid enrollment');
 PERFORM test_assert(EXISTS(SELECT 1 FROM omni_free_journeys WHERE grant_id=(t->>'grant')::uuid),'later valid source is anchored');

 s:=test_seed();c:=test_contact(s);r:=omni_claim_free_journey_contact(c);
 INSERT INTO test_saved VALUES('concurrent-email',s,r);
 s:=test_seed();c:=test_contact(s);r:=omni_claim_free_journey_contact(c);
 INSERT INTO test_saved VALUES('concurrent-revoke',s,r);
END $$;

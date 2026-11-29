-- R136 native-target transaction fixture. No provider calls or real credentials.
-- Only use with the exact R136 migration in a single transaction, ending ROLLBACK.
DO $r136_fixture_guard$ BEGIN
 IF to_regclass('pg_temp.r136_rehearsal_token') IS NULL OR current_setting('ilwir.r136_rollback_rehearsal',true) IS DISTINCT FROM 'yes'
 THEN RAISE EXCEPTION 'R136_FIXTURE_REQUIRES_ROLLBACK_WRAPPER'; END IF;
END $r136_fixture_guard$;
CREATE TEMP TABLE r136_lifecycle_results(tier text,cycle text,amount_cents integer,assertions integer) ON COMMIT DROP;
DO $r136_lifecycle$
DECLARE t record; c text; u uuid; intent uuid; sub text; charge1 uuid; charge2 uuid; op uuid; v jsonb; claim jsonb; amt integer; at_ timestamptz; period_ timestamptz; new_period timestamptz; n integer;
BEGIN
 PERFORM set_config('request.jwt.claim.role','service_role',true);
 FOR t IN SELECT tier,price_monthly_cents,price_yearly_cents,currency FROM public.membership_tiers WHERE active AND tier IN ('plus','pro','elite') ORDER BY tier LOOP
  FOREACH c IN ARRAY ARRAY['monthly','yearly'] LOOP
   u:=gen_random_uuid(); sub:=gen_random_uuid()::text; charge1:=gen_random_uuid();charge2:=gen_random_uuid();n:=0;
   amt:=CASE WHEN c='monthly' THEN t.price_monthly_cents ELSE t.price_yearly_cents END;
   INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES(u,'r136-fixture-'||u::text||'@example.invalid',jsonb_build_object('display_name','r136_'||substr(replace(u::text,'-',''),1,11)));
   v:=public.claim_membership_checkout_slot_v2(u,t.tier,c,amt,t.currency,'sandbox');
   IF v->>'reason' IS DISTINCT FROM 'sandbox_test_actor_required' THEN RAISE EXCEPTION 'R136_REAL_ACTOR_GATE % % %',t.tier,c,v; END IF;n:=n+1;
   UPDATE public.account_classifications SET account_kind='test',reason='R136 rolled-back synthetic fixture' WHERE user_id=u;
   claim:=public.claim_membership_checkout_slot_v2(u,t.tier,c,amt,t.currency,'sandbox');
   IF claim->>'state' IS DISTINCT FROM 'create_provider' THEN RAISE EXCEPTION 'R136_CLAIM % % %',t.tier,c,claim; END IF;n:=n+1;
   intent:=(claim->>'intent_id')::uuid;
   v:=public.claim_membership_checkout_slot_v2(u,t.tier,c,amt,t.currency,'sandbox');
   IF v->>'state' IS DISTINCT FROM 'in_progress' OR v->>'intent_id' IS DISTINCT FROM intent::text THEN RAISE EXCEPTION 'R136_REPLAY_CLAIM % % %',t.tier,c,v; END IF;n:=n+1;
   v:=public.resolve_membership_checkout_slot_v2(u,intent,claim->>'lease_token','sandbox',sub,'https://sandbox.example.invalid/fixture');
   IF v->>'state' IS DISTINCT FROM 'ready' THEN RAISE EXCEPTION 'R136_RESOLVE % % %',t.tier,c,v; END IF;n:=n+1;
   IF public.membership_paid_return_v2(u,intent)->>'ok' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'R136_SETUP_GRANTED % %',t.tier,c; END IF;n:=n+1;
   at_:=statement_timestamp()+interval '1 second';
   v:=public.apply_membership_charge_v2('live',sub,charge1,'mem_'||intent,amt,t.currency,at_,'succeeded');
   IF v->>'state' IS DISTINCT FROM 'held' THEN RAISE EXCEPTION 'R136_MODE % % %',t.tier,c,v; END IF;n:=n+1;
   v:=public.apply_membership_charge_v2('sandbox',sub,charge1,'mem_'||intent,amt+1,t.currency,at_,'succeeded');
   IF v->>'state' IS DISTINCT FROM 'held' THEN RAISE EXCEPTION 'R136_AMOUNT % % %',t.tier,c,v; END IF;n:=n+1;
   v:=public.apply_membership_charge_v2('sandbox',sub,charge1,'mem_'||intent,amt,t.currency,at_,'succeeded');
   IF v->>'state' IS DISTINCT FROM 'applied' OR v->>'phase' IS DISTINCT FROM 'initial' THEN RAISE EXCEPTION 'R136_INITIAL % % %',t.tier,c,v; END IF;n:=n+1;
   IF public._internal_membership_tier(u) IS NOT NULL OR (SELECT display_tier FROM public.profiles WHERE id=u) IS DISTINCT FROM 'free' THEN RAISE EXCEPTION 'R136_SANDBOX_ENTITLEMENT % %',t.tier,c; END IF;n:=n+1;
   IF public.membership_paid_return_v2(u,intent)->>'payment_mode' IS DISTINCT FROM 'sandbox' OR public.membership_paid_return_v2(gen_random_uuid(),intent)->>'ok' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'R136_RETURN % %',t.tier,c; END IF;n:=n+1;
   SELECT period_end INTO period_ FROM public.memberships WHERE user_id=u AND tier=t.tier;
   v:=public.apply_membership_charge_v2('sandbox',sub,charge1,'mem_'||intent,amt,t.currency,at_,'succeeded');
   IF v->>'state' IS DISTINCT FROM 'duplicate' OR (SELECT period_end FROM public.memberships WHERE user_id=u AND tier=t.tier) IS DISTINCT FROM period_ THEN RAISE EXCEPTION 'R136_DUPLICATE % % %',t.tier,c,v; END IF;n:=n+1;
   v:=public.apply_membership_charge_v2('sandbox',sub,charge2,'mem_'||intent,amt,t.currency,at_+interval '1 second','succeeded');
   IF v->>'state' IS DISTINCT FROM 'applied' OR v->>'phase' IS DISTINCT FROM 'renewal' THEN RAISE EXCEPTION 'R136_RENEWAL % % %',t.tier,c,v; END IF;n:=n+1;
   SELECT period_end INTO new_period FROM public.memberships WHERE user_id=u AND tier=t.tier;
   IF new_period IS DISTINCT FROM (period_+(CASE WHEN c='yearly' THEN interval '1 year' ELSE interval '1 month' END)) THEN RAISE EXCEPTION 'R136_PERIOD % %',t.tier,c; END IF;n:=n+1;
   v:=public.membership_begin_cancel_v2(u,t.tier,sub,'sandbox');
   IF v->>'state' IS DISTINCT FROM 'pending' THEN RAISE EXCEPTION 'R136_CANCEL_BEGIN % % %',t.tier,c,v; END IF;n:=n+1;
   op:=(v->>'operation_id')::uuid;
   IF public.membership_finalize_cancel_v2(gen_random_uuid(),op,sub,'sandbox') IS DISTINCT FROM false THEN RAISE EXCEPTION 'R136_CANCEL_CROSS_ACTOR % %',t.tier,c; END IF;n:=n+1;
   IF public.membership_finalize_cancel_v2(u,op,sub,'sandbox') IS DISTINCT FROM true OR public.membership_finalize_cancel_v2(u,op,sub,'sandbox') IS DISTINCT FROM true THEN RAISE EXCEPTION 'R136_CANCEL_FINALIZE % %',t.tier,c; END IF;n:=n+1;
   IF NOT EXISTS(SELECT 1 FROM public.memberships WHERE user_id=u AND tier=t.tier AND cancel_at_period_end AND period_end=new_period AND status='active') THEN RAISE EXCEPTION 'R136_CANCEL_PERIOD % %',t.tier,c; END IF;n:=n+1;
   IF (SELECT count(*) FROM public.membership_charge_receipts_v2 WHERE intent_id=intent)<>2 THEN RAISE EXCEPTION 'R136_RECEIPTS % %',t.tier,c; END IF;n:=n+1;
   v:=public.apply_membership_charge_v2('sandbox',sub,gen_random_uuid(),'mem_'||intent,amt,t.currency,at_+interval '2 seconds','succeeded');
   IF v->>'state' IS DISTINCT FROM 'held' THEN RAISE EXCEPTION 'R136_CANCEL_RENEWAL % %',t.tier,c; END IF;n:=n+1;
   INSERT INTO r136_lifecycle_results VALUES(t.tier::text,c,amt,n);
  END LOOP;
 END LOOP;
 IF (SELECT count(*) FROM r136_lifecycle_results)<>6 THEN RAISE EXCEPTION 'R136_SIX_PATHS_INCOMPLETE'; END IF;
 IF public.grant_monthly_membership_boosts()<>0 THEN RAISE EXCEPTION 'R136_SANDBOX_BOOST'; END IF;
END $r136_lifecycle$;
SELECT tier,cycle,amount_cents,assertions FROM r136_lifecycle_results ORDER BY tier,cycle;

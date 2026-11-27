-- Disposable synthetic runtime regression for Spec 028 / Spec 038 T087.
DO $$ BEGIN IF current_database()<>'r75_payment_fixture' OR session_user<>'r75_bootstrap' OR current_setting('listen_addresses')<>'' THEN RAISE EXCEPTION 'WRONG_DATABASE'; END IF; END $$;
SET ROLE postgres;
INSERT INTO public.membership_tiers(tier,price_monthly_cents,price_yearly_cents,currency,active) VALUES ('pro',500,5000,'MYR',true);
RESET ROLE;
SET ROLE service_role;
SELECT set_config('request.jwt.claim.role','service_role',false);
DO $test$ DECLARE
 actor uuid:='22222222-2222-4222-8222-222222222222';
 other_actor uuid:='11111111-1111-4111-8111-111111111111';
 subscription text:='33333333-3333-4333-8333-333333333333';
 charge1 uuid:='44444444-4444-4444-8444-444444444444';
 charge2 uuid:='55555555-5555-4555-8555-555555555555';
 request_id uuid:='66666666-6666-4666-8666-666666666666';
 v jsonb; first_claim jsonb; intent uuid; started timestamptz; op uuid; initial_end timestamptz;
BEGIN
 v:=public.recover_store_checkout_creation_v1(request_id,actor,NULL,repeat('a',64),repeat('b',64));
 IF v IS NOT NULL THEN RAISE EXCEPTION 'EMPTY_CHECKOUT_RECOVERY_INCORRECT'; END IF;
 BEGIN
  PERFORM public.create_store_checkout_once_v1(request_id,actor,NULL,repeat('a',64),repeat('b',64),'invalid','{}','[]','{}',NULL,'[]');
  RAISE EXCEPTION 'INVALID_CHECKOUT_ACCEPTED';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'request_digest_mismatch' THEN RAISE; END IF; END;
 RAISE NOTICE 'PASS checkout empty recovery and request digest rejection';
 first_claim:=public.claim_membership_checkout_slot_v2(actor,'pro','monthly',500,'MYR','sandbox');
 IF first_claim->>'state' IS DISTINCT FROM 'create_provider' THEN RAISE EXCEPTION 'MEMBERSHIP_CLAIM_FAILED %',first_claim->>'reason'; END IF;
 intent:=(first_claim->>'intent_id')::uuid;
 v:=public.claim_membership_checkout_slot_v2(actor,'pro','monthly',500,'MYR','sandbox');
 IF v->>'state' IS DISTINCT FROM 'in_progress' OR (v->>'intent_id')::uuid IS DISTINCT FROM intent THEN RAISE EXCEPTION 'DUPLICATE_PROVIDER_CLAIM'; END IF;
 v:=public.resolve_membership_checkout_slot_v2(actor,intent,first_claim->>'lease_token','sandbox',subscription,'https://sandbox.example.invalid/fixture');
 IF v->>'state' IS DISTINCT FROM 'ready' THEN RAISE EXCEPTION 'MEMBERSHIP_RESOLVE_FAILED %',v->>'reason'; END IF;
 IF public.membership_paid_return_v2(actor,intent)->>'ok' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'UNPAID_MEMBERSHIP_GRANTED'; END IF;
 SELECT created_at INTO started FROM public.membership_billing_intents WHERE id=intent;
 started:=greatest(started,statement_timestamp())+interval '1 second';
 v:=public.apply_membership_charge_v2('live',subscription,charge1,'mem_'||intent,500,'MYR',started,'succeeded');
 IF v->>'state' IS DISTINCT FROM 'held' THEN RAISE EXCEPTION 'WRONG_MODE_GRANTED'; END IF;
 v:=public.apply_membership_charge_v2('sandbox',subscription,charge1,'mem_'||intent,500,'MYR',started,'succeeded');
 IF v->>'state' IS DISTINCT FROM 'applied' OR v->>'phase' IS DISTINCT FROM 'initial' THEN RAISE EXCEPTION 'INITIAL_CHARGE_FAILED %',v->>'reason'; END IF;
 v:=public.apply_membership_charge_v2('sandbox',subscription,charge1,'mem_'||intent,500,'MYR',started,'succeeded');
 IF v->>'state' IS DISTINCT FROM 'duplicate' THEN RAISE EXCEPTION 'DUPLICATE_CHARGE_APPLIED'; END IF;
 IF public.membership_paid_return_v2(actor,intent)->>'ok' IS DISTINCT FROM 'true' OR public.membership_paid_return_v2(other_actor,intent)->>'ok' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'PAID_RETURN_SCOPE_WRONG'; END IF;
 SELECT period_end INTO initial_end FROM public.memberships WHERE user_id=actor AND tier='pro';
 v:=public.apply_membership_charge_v2('sandbox',subscription,charge2,'mem_'||intent,500,'MYR',started+interval '1 second','succeeded');
 IF v->>'state' IS DISTINCT FROM 'applied' OR v->>'phase' IS DISTINCT FROM 'renewal' THEN RAISE EXCEPTION 'RENEWAL_FAILED %',v->>'reason'; END IF;
 IF (SELECT period_end FROM public.memberships WHERE user_id=actor AND tier='pro') IS DISTINCT FROM initial_end+interval '1 month' THEN RAISE EXCEPTION 'RENEWAL_PERIOD_WRONG'; END IF;
 v:=public.membership_begin_cancel_v2(actor,'pro',subscription,'sandbox');
 IF v->>'state' IS DISTINCT FROM 'pending' THEN RAISE EXCEPTION 'CANCEL_CLAIM_FAILED'; END IF;
 op:=(v->>'operation_id')::uuid;
 IF public.membership_finalize_cancel_v2(other_actor,op,subscription,'sandbox') IS DISTINCT FROM false THEN RAISE EXCEPTION 'CROSS_ACTOR_CANCEL'; END IF;
 IF public.membership_finalize_cancel_v2(actor,op,subscription,'sandbox') IS DISTINCT FROM true OR public.membership_finalize_cancel_v2(actor,op,subscription,'sandbox') IS DISTINCT FROM true THEN RAISE EXCEPTION 'CANCEL_FINALIZATION_FAILED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.memberships WHERE user_id=actor AND tier='pro' AND cancel_at_period_end IS TRUE AND status='active') THEN RAISE EXCEPTION 'CANCEL_REMOVED_PAID_ACCESS'; END IF;
 IF (SELECT count(*) FROM public.membership_charge_receipts_v2 WHERE intent_id=intent)<>2 THEN RAISE EXCEPTION 'CHARGE_RECEIPTS_WRONG'; END IF;
 RAISE NOTICE 'PASS membership claim, duplicate claim, resolved intent, no early access, mode fence, initial charge, replay, renewal, actor scope, cancellation and paid period';
END $test$;
RESET ROLE;
-- Only the local fixture is allowed to contain these synthetic receipts.

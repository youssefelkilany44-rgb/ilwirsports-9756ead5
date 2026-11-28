-- Run after replacing COMMIT of the R103 migration with this rollback-only fixture. No provider calls; all fixtures roll back.

SELECT set_config('request.jwt.claim.role','service_role',true);
INSERT INTO public.products(id,slug,title,price_cents,currency,is_active,status,product_kind,payment_rails)
 VALUES('77777777-7777-4777-8777-777777777777','r103-rollback-fixture-only','Fixture shirt',1000,'MYR',false,'draft','physical','{"hitpay":false,"whatsapp":false,"duitnow":false}');
INSERT INTO public.product_variants(id,product_id,size,stock,price_cents)
 VALUES('88888888-8888-4888-8888-888888888888','77777777-7777-4777-8777-777777777777','M',20,1000);
UPDATE public.store_sandbox_release_v1 SET enabled=true WHERE id=1;
DO $setup$ DECLARE snap jsonb; result jsonb; actor uuid;
BEGIN
 SELECT user_id INTO actor FROM public.user_roles WHERE role::text IN ('admin','super_admin') LIMIT 1;
 IF actor IS NULL THEN RAISE EXCEPTION 'NO_TEST_ADMIN'; END IF;
 snap:=public.admin_product_rail_snapshot_v1('77777777-7777-4777-8777-777777777777');
 result:=public.admin_confirm_product_payment_rails_v1(actor,'77777777-7777-4777-8777-777777777777',
 '{"hitpay":true,"whatsapp":false,"duitnow":false}',snap->>'revision',snap->>'configuration_revision',repeat('f',64),
 '{"hitpay":true,"whatsapp":false,"duitnow":false}');
 IF result->>'audit_id' IS NULL THEN RAISE EXCEPTION 'RAIL_CONFIRM_FAILED'; END IF;
END $setup$;
UPDATE public.products SET is_active=true,status='published' WHERE id='77777777-7777-4777-8777-777777777777';
DO $test$
DECLARE product uuid:='77777777-7777-4777-8777-777777777777'; variant uuid:='88888888-8888-4888-8888-888888888888';
 guest_id uuid:='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'; qhash text:=repeat('a',64);secret text:=repeat('c',64);
 quote jsonb;items jsonb;guest_order jsonb;req text;digest text;got jsonb;guest_order_id uuid;a jsonb;b jsonb;payment_id uuid;retry_id uuid;
BEGIN
 quote:=jsonb_build_object('quote_version','2026-09-06.1','quote_hash',qhash,'currency','MYR',
 'shipping_region','MY','membership_snapshot',jsonb_build_object('tier','free'),
 'lines',jsonb_build_array(jsonb_build_object('variant_id',variant,'product_id',product,
 'product_kind','physical','preorder',false,'inventory_policy','stock','quantity',1,
 'unit_price_cents',1000,'base_line_cents',1000,'product_discount_cents',0,'eligible_line_cents',1000)),
 'order_discounts','[]'::jsonb,'product_discounts','[]'::jsonb,'shipping_discounts','[]'::jsonb,
 'base_subtotal_cents',1000,'eligible_order_subtotal_cents',1000,'shipping_cents',0,
 'shipping_discount_cents',0,'tax_cents',0,'grand_total_cents',1000,'payable_shipping_cents',0,'merchandise_total_cents',1000);
 items:=jsonb_build_array(jsonb_build_object('variant_id',variant,'quantity',1,'line_key','',
 'customer_input_snapshot',NULL,'unit_price_cents',1000,'product_title','Fixture shirt','variant_label','M','package_snapshot',NULL));
 guest_order:=jsonb_build_object('currency','MYR','payment_mode','sandbox','shipping_country','MY',
 'shipping_name','Fixture guest','shipping_phone','+60000000000','shipping_address','Synthetic address',
 'shipping_city','Fixture city','shipping_postcode','00000','guest_email','guest@example.invalid',
 'member_tier_snapshot','free','member_discount_pct',0);
 req:=jsonb_build_object('expected_quote_hash',qhash,'email','guest@example.invalid',
 'shipping_name','Fixture guest','shipping_phone','+60000000000','shipping_address','Synthetic address',
 'shipping_city','Fixture city','shipping_postcode','00000',
 'items',jsonb_build_array(jsonb_build_object('variant_id',variant,'quantity',1)))::text;
 digest:=encode(sha256(convert_to(req,'UTF8')),'hex');
 got:=public.create_store_checkout_once_v2(guest_id,NULL,secret,digest,qhash,req,guest_order,items,quote,NULL,'[]');
 guest_order_id:=(got->'order'->>'id')::uuid;

 IF got->>'created' IS DISTINCT FROM 'true' OR guest_order_id IS NULL THEN RAISE EXCEPTION 'GUEST_CREATE_FAILED'; END IF;
 a:=public.recover_store_checkout_journey_v1(guest_id,NULL,secret,NULL,qhash);
 IF a->>'disposition' IS DISTINCT FROM 'resume' OR a->>'body_text' IS DISTINCT FROM req THEN RAISE EXCEPTION 'EXACT_RESUME_FAILED'; END IF;
 BEGIN PERFORM public.recover_store_checkout_journey_v1(guest_id,NULL,repeat('d',64),NULL,qhash); RAISE EXCEPTION 'WRONG_GUEST_SECRET_ACCEPTED'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF (SELECT reserved FROM public.product_variants WHERE id=variant) <> 1 THEN RAISE EXCEPTION 'RESERVE_FAILED'; END IF;
 a:=public.begin_store_payment_attempt(guest_order_id,'sandbox',qhash);
 IF a->>'claimed' IS DISTINCT FROM 'true' OR NOT public.is_store_sandbox_simulation_v1(guest_order_id) THEN RAISE EXCEPTION 'ATTEMPT_FAILED'; END IF;
 b:=public.begin_store_payment_attempt(guest_order_id,'sandbox',qhash);
 IF b->>'claimed' IS DISTINCT FROM 'false' OR b->>'attempt_token' IS DISTINCT FROM a->>'attempt_token' THEN RAISE EXCEPTION 'DUPLICATE_ATTEMPT'; END IF;
 payment_id:=public.complete_store_payment_attempt(guest_order_id,'sandbox',(a->>'attempt_token')::uuid,'r103-synthetic-provider-ref','https://example.invalid/sandbox-only');
 retry_id:=public.complete_store_payment_attempt(guest_order_id,'sandbox',(a->>'attempt_token')::uuid,'r103-synthetic-provider-ref','https://example.invalid/sandbox-only');
 IF payment_id IS NULL OR retry_id IS DISTINCT FROM payment_id THEN RAISE EXCEPTION 'LEDGER_REPLAY_FAILED'; END IF;
 BEGIN UPDATE public.orders SET status='paid' WHERE id=guest_order_id; RAISE EXCEPTION 'PAID_WITHOUT_LEDGER'; EXCEPTION WHEN OTHERS THEN IF SQLERRM IS DISTINCT FROM 'SANDBOX_PAYMENT_EVIDENCE_REQUIRED' THEN RAISE; END IF; END;
 UPDATE public.payments SET status='succeeded' WHERE id=payment_id;
 UPDATE public.orders SET status='paid' WHERE id=guest_order_id;
 a:=public.recover_store_checkout_journey_v1(guest_id,NULL,secret,NULL,qhash);
 IF a->>'disposition' IS DISTINCT FROM 'settled' OR a->>'body_text' IS NOT NULL OR EXISTS(SELECT 1 FROM public.store_checkout_resume_requests_v1 WHERE order_id=guest_order_id) THEN RAISE EXCEPTION 'TERMINAL_RESUME_BODY_RETAINED'; END IF;
 IF (SELECT stock FROM public.product_variants WHERE id=variant)<>20 OR (SELECT reserved FROM public.product_variants WHERE id=variant)<>0 THEN RAISE EXCEPTION 'REAL_STOCK_EFFECT'; END IF;
 IF EXISTS(SELECT 1 FROM public.store_paid_delivery_jobs WHERE order_id=guest_order_id) OR EXISTS(SELECT 1 FROM public.product_entitlements WHERE order_id=guest_order_id) OR EXISTS(SELECT 1 FROM public.store_sandbox_welcome_blocking_orders_v1 WHERE id=guest_order_id) THEN RAISE EXCEPTION 'REAL_DELIVERY_EFFECT'; END IF;
 BEGIN UPDATE public.orders SET status='packed' WHERE id=guest_order_id; RAISE EXCEPTION 'PACKED_SANDBOX'; EXCEPTION WHEN OTHERS THEN IF SQLERRM IS DISTINCT FROM 'SANDBOX_ORDER_NOT_REAL_FULFILMENT' THEN RAISE; END IF; END;
 IF public.grant_product_entitlements_for_order(guest_order_id)<>0 OR public.restock_order_items(guest_order_id)<>0 THEN RAISE EXCEPTION 'REAL_REPLAY_EFFECT'; END IF;
END $test$;

ROLLBACK;
SELECT 'R103 exact guest resume, wrong secret, settled cleanup and sandbox isolation passed' AS result;

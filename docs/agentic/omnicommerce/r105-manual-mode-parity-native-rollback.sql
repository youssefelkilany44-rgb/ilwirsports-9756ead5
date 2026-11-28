-- Run after replacing COMMIT of the R102 migration with this rollback-only fixture. No provider calls; all fixtures roll back.

SELECT set_config('request.jwt.claim.role','service_role',true);
INSERT INTO public.products(id,slug,title,price_cents,currency,is_active,status,product_kind,payment_rails)
 VALUES('77777777-7777-4777-8777-777777777777','r102-rollback-fixture-only','Fixture shirt',1000,'MYR',false,'draft','physical','{"hitpay":false,"whatsapp":false,"duitnow":false}');
INSERT INTO public.product_variants(id,product_id,size,stock,price_cents)
 VALUES('88888888-8888-4888-8888-888888888888','77777777-7777-4777-8777-777777777777','M',20,1000);
UPDATE public.store_sandbox_release_v1 SET enabled=true WHERE id=1;
UPDATE public.store_manual_mode_parity_v1 SET enabled=true WHERE id=1;
DO $setup$ DECLARE snap jsonb; result jsonb; actor uuid;
BEGIN
 SELECT user_id INTO actor FROM public.user_roles WHERE role::text IN ('admin','super_admin') LIMIT 1;
 IF actor IS NULL THEN RAISE EXCEPTION 'NO_TEST_ADMIN'; END IF;
 snap:=public.admin_product_rail_snapshot_v1('77777777-7777-4777-8777-777777777777');
 result:=public.admin_confirm_product_payment_rails_v1(actor,'77777777-7777-4777-8777-777777777777',
 '{"hitpay":true,"whatsapp":true,"duitnow":true}',snap->>'revision',snap->>'configuration_revision',repeat('f',64),
 '{"hitpay":true,"whatsapp":true,"duitnow":true}');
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
 got:=public.create_store_checkout_once_v1(guest_id,NULL,secret,digest,qhash,req,guest_order,items,quote,NULL,'[]');
 guest_order_id:=(got->'order'->>'id')::uuid;

 IF got->>'created' IS DISTINCT FROM 'true' OR guest_order_id IS NULL THEN RAISE EXCEPTION 'GUEST_CREATE_FAILED'; END IF;
 IF (SELECT reserved FROM public.product_variants WHERE id=variant) <> 1 THEN RAISE EXCEPTION 'RESERVE_FAILED'; END IF;

 -- Prove both mode projections have the same rail availability, without real charges.
 IF public.admin_payment_readiness_v2()->'ready' IS DISTINCT FROM '{"hitpay":true,"whatsapp":true,"duitnow":true}'::jsonb THEN RAISE EXCEPTION 'SANDBOX_RAILS_NOT_READY'; END IF;
 IF public.get_public_payment_methods()->>'duitnow_qr_image_url' IS NOT NULL OR public.get_public_payment_methods()->>'whatsapp_number' IS NOT NULL THEN RAISE EXCEPTION 'REAL_DESTINATION_IN_SANDBOX'; END IF;
 BEGIN
  PERFORM public.claim_store_manual_payment_v1(guest_order_id,NULL,gen_random_uuid(),'whatsapp',NULL,qhash,true);
  RAISE EXCEPTION 'WRONG_GUEST_TOKEN_ACCEPTED';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM IS DISTINCT FROM 'order_not_found' THEN RAISE; END IF; END;
 a:=public.claim_store_manual_payment_v1(guest_order_id,NULL,(got->'order'->>'guest_token')::uuid,'whatsapp',NULL,qhash,true);
 b:=public.claim_store_manual_payment_v1(guest_order_id,NULL,(got->'order'->>'guest_token')::uuid,'whatsapp',NULL,qhash,true);
 IF a->>'created'<>'true' OR b->>'created'<>'false' OR a->>'payment_id' IS DISTINCT FROM b->>'payment_id' OR NOT public.is_store_sandbox_simulation_v1(guest_order_id) THEN RAISE EXCEPTION 'WHATSAPP_REPLAY_FAILED'; END IF;
 BEGIN
  PERFORM public.begin_store_payment_attempt(guest_order_id,'sandbox',qhash); RAISE EXCEPTION 'CROSS_RAIL_ACCEPTED';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT IN ('ORDER_NOT_PAYABLE','PAYMENT_RECONCILIATION_REQUIRED') THEN RAISE; END IF; END;
 BEGIN
  UPDATE public.orders SET status='paid' WHERE id=guest_order_id; RAISE EXCEPTION 'UNAPPROVED_PAID';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM IS DISTINCT FROM 'SANDBOX_PAYMENT_EVIDENCE_REQUIRED' THEN RAISE; END IF; END;
 SELECT user_id INTO retry_id FROM public.user_roles WHERE role::text IN ('admin','super_admin') LIMIT 1;
 payment_id:=(a->>'payment_id')::uuid;
 a:=public.approve_store_manual_payment_v1(payment_id,retry_id);
 b:=public.approve_store_manual_payment_v1(payment_id,retry_id);
 IF a->>'created'<>'true' OR b->>'created'<>'false' OR (SELECT status::text FROM public.orders WHERE id=guest_order_id)<>'paid' THEN RAISE EXCEPTION 'APPROVAL_REPLAY_FAILED'; END IF;
 IF (SELECT stock FROM public.product_variants WHERE id=variant)<>20 OR (SELECT reserved FROM public.product_variants WHERE id=variant)<>0 OR EXISTS(SELECT 1 FROM public.store_paid_delivery_jobs WHERE order_id=guest_order_id) OR EXISTS(SELECT 1 FROM public.product_entitlements WHERE order_id=guest_order_id) THEN RAISE EXCEPTION 'SANDBOX_WHATSAPP_REAL_EFFECT'; END IF;
 -- Second synthetic order, receipt object, immutable proof and approval.
 got:=public.create_store_checkout_once_v1(gen_random_uuid(),NULL,secret,digest,qhash,req,guest_order,items,quote,NULL,'[]');
 guest_order_id:=(got->'order'->>'id')::uuid;
 IF guest_order_id IS NULL THEN RAISE EXCEPTION 'SECOND_ORDER_FAILED'; END IF;
 INSERT INTO storage.objects(bucket_id,name,metadata) VALUES('manual-payments',guest_order_id::text||'/'||guest_order_id::text||'-123.png','{"size":1024}'::jsonb);
 a:=public.claim_store_manual_payment_v1(guest_order_id,NULL,(got->'order'->>'guest_token')::uuid,'duitnow',guest_order_id::text||'/'||guest_order_id::text||'-123.png',qhash,true);
 b:=public.claim_store_manual_payment_v1(guest_order_id,NULL,(got->'order'->>'guest_token')::uuid,'duitnow',guest_order_id::text||'/'||guest_order_id::text||'-123.png',qhash,false);
 IF a->>'created'<>'true' OR b->>'created'<>'false' OR a->>'payment_id' IS DISTINCT FROM b->>'payment_id' THEN RAISE EXCEPTION 'DUITNOW_REPLAY_FAILED'; END IF;
 PERFORM public.approve_store_manual_payment_v1((a->>'payment_id')::uuid,retry_id);
 IF (SELECT stock FROM public.product_variants WHERE id=variant)<>20 OR (SELECT reserved FROM public.product_variants WHERE id=variant)<>0 OR EXISTS(SELECT 1 FROM public.store_paid_delivery_jobs WHERE order_id=guest_order_id) OR EXISTS(SELECT 1 FROM public.product_entitlements WHERE order_id=guest_order_id) THEN RAISE EXCEPTION 'SANDBOX_DUITNOW_REAL_EFFECT'; END IF;
 UPDATE public.hitpay_settings SET mode='live' WHERE id=1;
 IF public.admin_payment_readiness_v2()->'ready' IS DISTINCT FROM '{"hitpay":true,"whatsapp":true,"duitnow":true}'::jsonb THEN RAISE EXCEPTION 'LIVE_RAILS_NOT_READY'; END IF;
 UPDATE public.hitpay_settings SET whatsapp_enabled=false WHERE id=1;
 IF public.admin_payment_readiness_v2()->'ready'->>'whatsapp' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'MASTER_SWITCH_IGNORED'; END IF;
END $test$;
ROLLBACK;
SELECT 'R105 native rollback: both mode rail projections, wrong guest token, manual claim/replay, cross-rail exclusion, approval/replay, stock and delivery isolation, master override passed' AS result;

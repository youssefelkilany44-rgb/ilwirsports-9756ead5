-- R77 native checkout creation/receipt assertions. No provider calls.
-- Run only in the disposable R75-derived PostgreSQL fixture.
BEGIN;
DO $$ BEGIN
 IF current_database()<>'r75_payment_fixture' OR session_user<>'r75_bootstrap'
    OR current_setting('listen_addresses')<>'' OR to_regclass('r75_fixture.omissions') IS NULL
 THEN RAISE EXCEPTION 'WRONG_DATABASE'; END IF;
END $$;
-- Target catalog confirms postgres has REFERENCES on auth.users. The base fixture omitted this grant.
GRANT REFERENCES ON auth.users TO postgres;
SET LOCAL ROLE postgres;
-- Fixture-only shipping schema matching the target catalog; no real rates copied.
CREATE TABLE public.shipping_rates (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 region text NOT NULL UNIQUE,
 rate_cents integer NOT NULL DEFAULT 0,
 free_above_cents integer,
 currency text NOT NULL DEFAULT 'MYR',
 created_at timestamptz NOT NULL DEFAULT now(),
 label text
);
INSERT INTO public.shipping_rates(region,rate_cents) VALUES('MY',0);
-- Empty catalog-shaped dependencies used by actual order triggers and finalizer.
CREATE TABLE public.order_entitlements (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('flex_entry','league_entry','tournament_entry')),
 target_id uuid NOT NULL, division_code text, user_id uuid NOT NULL,
 amount_cents integer NOT NULL CHECK(amount_cents>0), currency text NOT NULL,
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','fulfilled')),
 fulfilled_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
 discount_pct integer NOT NULL DEFAULT 0, discount_source_tier text,
 competition_league_id uuid, competition_season_id uuid,
 CHECK((discount_pct=0 AND discount_source_tier IS NULL) OR
       (discount_pct=10 AND discount_source_tier='pro') OR
       (discount_pct=25 AND discount_source_tier='elite'))
);
CREATE TABLE public.commerce_welcome_claims (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id),
 order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id),
 claimed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.discount_codes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code text NOT NULL UNIQUE,
 kind public.discount_kind NOT NULL, value integer NOT NULL DEFAULT 0,
 starts_at timestamptz, ends_at timestamptz, max_uses integer,
 used_count integer NOT NULL DEFAULT 0, min_subtotal_cents integer NOT NULL DEFAULT 0,
 status public.store_entity_status NOT NULL DEFAULT 'draft', notes text, created_by uuid,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), currency text DEFAULT 'MYR'
);
CREATE TABLE public.store_media_reference_sources (
 source text PRIMARY KEY,
 id_column text NOT NULL,
 revision_column text,
 fields text[] NOT NULL,
 cursor_id uuid,
 cursor_revision integer NOT NULL DEFAULT 0,
 backfilled boolean NOT NULL DEFAULT false,
 scanned bigint NOT NULL DEFAULT 0 CHECK(scanned>=0),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE public.store_media_references (
 source text NOT NULL REFERENCES public.store_media_reference_sources(source),
 record_id uuid NOT NULL,
 record_revision integer NOT NULL CHECK(record_revision>=0),
 field text NOT NULL,
 sha256 text NOT NULL CHECK(sha256 ~ '^[0-9a-f]{64}$'),
 PRIMARY KEY(source,record_id,record_revision,field,sha256)
);
CREATE INDEX store_media_references_hash_idx ON public.store_media_references(sha256,source,record_id,record_revision,field);
CREATE TABLE public.store_media_reference_gaps (
 source text NOT NULL REFERENCES public.store_media_reference_sources(source),
 record_id uuid NOT NULL,
 record_revision integer NOT NULL CHECK(record_revision>=0),
 field text NOT NULL,
 reason text NOT NULL CHECK(reason='oversized'),
 PRIMARY KEY(source,record_id,record_revision,field)
);
INSERT INTO public.store_media_reference_sources(source,id_column,revision_column,fields) VALUES
 ('products','id',NULL,ARRAY['thumb_url','video_url','video_poster_url','spin_frames','metadata','description','faq','pillars','customer_input_schema','external_url']),
 ('product_images','id',NULL,ARRAY['url']),
 ('store_collections','id',NULL,ARRAY['hero_url','subtitle']),
 ('store_homepage_sections','id',NULL,ARRAY['payload']),
 ('store_versions','id',NULL,ARRAY['snapshot']),
 ('articles','id',NULL,ARRAY['hero_url','metadata','body_md','excerpt']),
 ('store_visual_page_revisions','page_id','revision',ARRAY['document']),
 ('store_visual_page_receipts','request_id',NULL,ARRAY['request','result']),
 ('article_agent_revisions','id',NULL,ARRAY['previous_content']),
 ('store_product_input_drafts','product_id',NULL,ARRAY['draft']),
 ('product_seo_drafts','product_id',NULL,ARRAY['faq','pillars']),
 ('product_ai_drafts','id',NULL,ARRAY['snapshot']),
 ('store_audit_log','id',NULL,ARRAY['before','after']),
 ('store_media_uploads','id',NULL,ARRAY['origin_source_sha','origin_url']);
SELECT set_config('request.jwt.claim.role','service_role',true);
INSERT INTO public.products(id,slug,title,price_cents,currency,is_active,status,product_kind,payment_rails)
 VALUES('77777777-7777-4777-8777-777777777777','r77-fixture-only','Fixture shirt',1000,'MYR',false,'draft','physical','{"hitpay":false,"whatsapp":false,"duitnow":false}');
INSERT INTO public.product_variants(id,product_id,size,stock,price_cents)
 VALUES('88888888-8888-4888-8888-888888888888','77777777-7777-4777-8777-777777777777','M',20,1000);
INSERT INTO public.carts(id,user_id)
 VALUES('99999999-9999-4999-8999-999999999999','11111111-1111-4111-8111-111111111111');
SET LOCAL ROLE service_role;
DO $$ DECLARE snap jsonb; result jsonb; BEGIN
 snap:=public.admin_product_rail_snapshot_v1('77777777-7777-4777-8777-777777777777');
 result:=public.admin_confirm_product_payment_rails_v1('11111111-1111-4111-8111-111111111111','77777777-7777-4777-8777-777777777777',
 '{"hitpay":true,"whatsapp":false,"duitnow":false}',snap->>'revision',snap->>'configuration_revision',repeat('f',64),
 '{"hitpay":true,"whatsapp":false,"duitnow":false}');
 IF result->>'audit_id' IS NULL THEN RAISE EXCEPTION 'RAIL_CONFIRM_FAILED'; END IF;
END $$;
SET LOCAL ROLE postgres;
UPDATE public.products SET is_active=true,status='published' WHERE id='77777777-7777-4777-8777-777777777777';
INSERT INTO public.cart_items(id,cart_id,variant_id,quantity)
 VALUES('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','99999999-9999-4999-8999-999999999999','88888888-8888-4888-8888-888888888888',1);
SET LOCAL ROLE service_role;
DO $test$ DECLARE
 actor uuid:='11111111-1111-4111-8111-111111111111';
 other_actor uuid:='22222222-2222-4222-8222-222222222222';
 product uuid:='77777777-7777-4777-8777-777777777777';
 variant uuid:='88888888-8888-4888-8888-888888888888';
 cart uuid:='99999999-9999-4999-8999-999999999999';
 item uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 guest_id uuid:='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 member_id uuid:='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
 failed_id uuid:='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
 qhash text:=repeat('a',64); memberhash text:=repeat('b',64); secret text:=repeat('c',64);
 quote jsonb; items jsonb; guest_order jsonb; member_order jsonb; snap jsonb;
 req text; digest text; mreq text; mdigest text; got jsonb; again jsonb; proof jsonb;
 guest_order_id uuid; member_order_id uuid; before_count bigint; before_reserved int;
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
 IF got->>'created' IS DISTINCT FROM 'true' OR guest_order_id IS NULL OR got->'order'->>'total_cents' IS DISTINCT FROM '1000'
 OR got->'order'->>'payment_mode' IS DISTINCT FROM 'sandbox' OR got->'order'->>'guest_token' IS NULL THEN RAISE EXCEPTION 'GUEST_CREATE_FAILED'; END IF;
 again:=public.create_store_checkout_once_v1(guest_id,NULL,secret,digest,qhash,req,guest_order,items,quote,NULL,'[]');
 IF again->>'created' IS DISTINCT FROM 'false' OR (again->'order'->>'id')::uuid IS DISTINCT FROM guest_order_id
 OR again->>'evidence_hash' IS DISTINCT FROM got->>'evidence_hash' THEN RAISE EXCEPTION 'GUEST_REPLAY_FAILED'; END IF;
 proof:=public.recover_store_checkout_creation_v1(guest_id,NULL,secret,NULL,qhash);
 IF proof->>'order_id' IS DISTINCT FROM guest_order_id::text OR proof ? 'order' OR proof ? 'guest_token'
 OR proof ? 'guest_email' OR proof->>'total_cents' IS DISTINCT FROM '1000' THEN RAISE EXCEPTION 'GUEST_PROOF_LEAK_OR_MISMATCH'; END IF;
 BEGIN
   PERFORM public.recover_store_checkout_creation_v1(guest_id,NULL,repeat('d',64),digest,qhash);
   RAISE EXCEPTION 'WRONG_GUEST_SECRET_ACCEPTED';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF (SELECT count(*) FROM public.order_items WHERE order_id=guest_order_id)<>1
 OR (SELECT reserved FROM public.product_variants WHERE id=variant)<>1 THEN RAISE EXCEPTION 'GUEST_DUPLICATE_SIDE_EFFECT'; END IF;
 RAISE NOTICE 'PASS guest checkout, exact replay, proof-only recovery, wrong guest secret and stock once';
 quote:=jsonb_set(quote,'{quote_hash}',to_jsonb(memberhash));
 member_order:=(guest_order-'guest_email')||jsonb_build_object('shipping_name','Fixture member');
 mreq:=((req::jsonb-'email'-'items')||jsonb_build_object('shipping_name','Fixture member','expected_quote_hash',memberhash))::text;
 mdigest:=encode(sha256(convert_to(mreq,'UTF8')),'hex');
 snap:=jsonb_build_array(jsonb_build_object('id',item,'variant_id',variant,'quantity',1,'customer_input_snapshot',NULL));
 got:=public.create_store_checkout_once_v1(member_id,actor,NULL,mdigest,memberhash,mreq,member_order,items,quote,cart,snap);
 member_order_id:=(got->'order'->>'id')::uuid;
 IF got->>'created' IS DISTINCT FROM 'true' OR member_order_id IS NULL OR got->'order'->>'user_id' IS DISTINCT FROM actor::text
 OR EXISTS(SELECT 1 FROM public.cart_items WHERE cart_id=cart) THEN RAISE EXCEPTION 'MEMBER_CART_CREATE_FAILED'; END IF;
 again:=public.create_store_checkout_once_v1(member_id,actor,NULL,mdigest,memberhash,mreq,member_order,items,quote,cart,snap);
 IF again->>'created' IS DISTINCT FROM 'false' OR (again->'order'->>'id')::uuid IS DISTINCT FROM member_order_id
 OR (SELECT reserved FROM public.product_variants WHERE id=variant)<>2 THEN RAISE EXCEPTION 'MEMBER_REPLAY_FAILED'; END IF;
 BEGIN
   PERFORM public.recover_store_checkout_creation_v1(member_id,other_actor,NULL,mdigest,memberhash);
   RAISE EXCEPTION 'CROSS_ACTOR_RECOVERY_ACCEPTED';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
   PERFORM public.recover_store_checkout_creation_v1(failed_id,actor,NULL,mdigest,memberhash);
   RAISE EXCEPTION 'SECOND_REQUEST_DUPLICATED';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'checkout_reconciliation_required' THEN RAISE; END IF; END;
 RAISE NOTICE 'PASS member checkout/cart deletion, exact replay, cross actor and new request reconciliation';
 SELECT count(*) INTO before_count FROM public.orders;
 SELECT reserved INTO before_reserved FROM public.product_variants WHERE id=variant;
 quote:=jsonb_set(jsonb_set(quote,'{quote_hash}',to_jsonb(qhash)),'{grand_total_cents}','999');
 BEGIN
   PERFORM public.create_store_checkout_once_v1(failed_id,NULL,secret,digest,qhash,req,guest_order,items,quote,NULL,'[]');
   RAISE EXCEPTION 'INVALID_MONEY_ACCEPTED';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'COMMERCE_QUOTE_MONEY_MISMATCH' THEN RAISE; END IF; END;
 IF (SELECT count(*) FROM public.orders)<>before_count OR (SELECT reserved FROM public.product_variants WHERE id=variant)<>before_reserved
 OR public.recover_store_checkout_creation_v1(failed_id,NULL,secret,digest,qhash) IS NOT NULL THEN RAISE EXCEPTION 'FAILED_FINALIZER_LEFT_SIDE_EFFECT'; END IF;
 RAISE NOTICE 'PASS rejected finalizer money mismatch rolls back order, reservation and receipt';
END $test$;
SET LOCAL ROLE postgres;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.store_checkout_creation_receipts WHERE request_id IN ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','cccccccc-cccc-4ccc-8ccc-cccccccccccc'))<>2
 THEN RAISE EXCEPTION 'RECEIPT_COUNT_WRONG'; END IF;
END $$;
ROLLBACK;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.products WHERE id='77777777-7777-4777-8777-777777777777') OR EXISTS(SELECT 1 FROM public.store_checkout_creation_receipts WHERE request_id IN ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','cccccccc-cccc-4ccc-8ccc-cccccccccccc'))
 THEN RAISE EXCEPTION 'ROLLBACK_FIXTURE_LEAK'; END IF;
 RAISE NOTICE 'PASS test rollback removed fixture product, orders, reservations and receipts';
END $$;

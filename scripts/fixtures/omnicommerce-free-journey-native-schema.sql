-- Disposable journey fixture extends root's real FCM schema fixture.
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz);
CREATE TABLE products(id uuid PRIMARY KEY,product_kind text DEFAULT 'digital_download',billing_model text DEFAULT 'one_time',currency text DEFAULT 'MYR',is_active boolean DEFAULT true,status text DEFAULT 'published',catalog_visible boolean DEFAULT true,archived_at timestamptz,draft_of uuid,price_cents integer DEFAULT 100);
CREATE TABLE product_variants(id uuid PRIMARY KEY,product_id uuid,price_cents integer DEFAULT 100);
ALTER TABLE orders ADD COLUMN id uuid PRIMARY KEY DEFAULT gen_random_uuid();
ALTER TABLE orders ADD COLUMN total_cents integer NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN subtotal_cents integer NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN shipping_cents integer NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN member_discount_cents integer NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN signup_discount_cents integer NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN volume_discount_cents integer NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN bundle_discount_cents integer NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN reward_amount_cents integer NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN reward_shipping_discount_cents integer NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN member_shipping_discount_cents integer NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN barakah_contribution_cents integer NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN reward_free_shipping boolean NOT NULL DEFAULT false;
ALTER TABLE orders ADD COLUMN discount_code_id uuid;
ALTER TABLE orders ADD COLUMN reward_code text;
ALTER TABLE orders ADD COLUMN commerce_quote jsonb;
CREATE TABLE free_claims(id uuid PRIMARY KEY,product_id uuid,variant_id uuid,user_id uuid,email_hash text,order_id uuid);
CREATE TABLE order_items(id uuid PRIMARY KEY,order_id uuid,variant_id uuid,unit_price_cents integer,quantity integer);
CREATE TABLE product_entitlements(id uuid PRIMARY KEY,product_id uuid,order_id uuid,order_item_id uuid,free_claim_id uuid,user_id uuid,email_hash text,status text,downloads_used integer DEFAULT 0,created_at timestamptz);
CREATE TABLE order_entitlements(order_id uuid);
CREATE TABLE payments(order_id uuid);
-- Nullable scope columns match Agent02 30f7ce5 after issued-terms + scope.
-- Only the actual read functions are loaded below. Issuance/configuration and
-- immutable-write guards remain Agent02's separate full migration fixture.
CREATE TABLE commerce_free_reward_policies(source_product_id uuid PRIMARY KEY,enabled boolean DEFAULT false,percent integer,expiry_days integer,currency text,min_margin_bps integer,targets jsonb,cost_evidence text,revision uuid DEFAULT gen_random_uuid(),scope jsonb);
CREATE TABLE commerce_free_reward_grants(id uuid PRIMARY KEY,user_id uuid UNIQUE,source_claim_id uuid UNIQUE,source_product_id uuid,policy_revision uuid,issued_targets jsonb,issued_min_margin_bps integer,percent integer,currency text,issued_at timestamptz,expires_at timestamptz,issued_scope jsonb);
CREATE TABLE commerce_welcome_claims(user_id uuid PRIMARY KEY,order_id uuid);
-- Agent02 welcome-money-integrity-candidate.sql predicate, unchanged.
CREATE VIEW commerce_welcome_blocking_orders_v1 WITH (security_invoker=true) AS
SELECT o.id,o.user_id,o.status FROM orders o WHERE o.user_id IS NOT NULL
AND o.status IN ('paid','packed','shipped','delivered','refund_requested','refunded')
AND NOT (
 o.payment_mode IS NOT DISTINCT FROM 'free' AND o.total_cents IS NOT DISTINCT FROM 0
 AND o.subtotal_cents IS NOT DISTINCT FROM 0 AND o.shipping_cents IS NOT DISTINCT FROM 0
 AND o.member_discount_cents IS NOT DISTINCT FROM 0 AND o.signup_discount_cents IS NOT DISTINCT FROM 0
 AND o.volume_discount_cents IS NOT DISTINCT FROM 0 AND o.bundle_discount_cents IS NOT DISTINCT FROM 0
 AND o.reward_amount_cents IS NOT DISTINCT FROM 0 AND o.reward_shipping_discount_cents IS NOT DISTINCT FROM 0
 AND o.member_shipping_discount_cents IS NOT DISTINCT FROM 0 AND o.barakah_contribution_cents IS NOT DISTINCT FROM 0
 AND o.reward_free_shipping IS FALSE AND o.discount_code_id IS NULL AND o.reward_code IS NULL AND o.commerce_quote IS NULL
 AND o.status IN ('paid','packed','shipped','delivered')
 AND (SELECT count(*) FROM free_claims f WHERE f.order_id=o.id)=1
 AND EXISTS(SELECT 1 FROM free_claims f JOIN order_items i ON i.order_id=f.order_id AND i.variant_id=f.variant_id
 JOIN product_variants v ON v.id=i.variant_id AND v.product_id=f.product_id
 WHERE f.order_id=o.id AND f.user_id=o.user_id AND f.email_hash IS NULL AND i.unit_price_cents=0 AND i.quantity=1)
 AND (SELECT count(*) FROM order_items i WHERE i.order_id=o.id)=1
 AND NOT EXISTS(SELECT 1 FROM order_entitlements e WHERE e.order_id=o.id)
 AND NOT EXISTS(SELECT 1 FROM payments p WHERE p.order_id=o.id)
);
CREATE TABLE marketing_email_consent(user_id uuid PRIMARY KEY,opted_in boolean,opted_in_at timestamptz,unsubscribed_at timestamptz);
CREATE TABLE marketing_email_deliveries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),campaign_id uuid,user_id uuid,status text,provider_message_id text,error_code text,created_at timestamptz DEFAULT now());
CREATE TABLE suppressed_emails(email text PRIMARY KEY);
CREATE TABLE omni_marketing_email_policy(id boolean PRIMARY KEY DEFAULT true,enabled boolean NOT NULL DEFAULT false);
INSERT INTO omni_marketing_email_policy VALUES(true,true);
CREATE TABLE test_clock(now_at timestamptz NOT NULL);
INSERT INTO test_clock VALUES(date_trunc('day',clock_timestamp())+interval '2 hours');
CREATE FUNCTION test_assert(ok boolean,label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'assertion failed: %',label; END IF; END $$;
CREATE FUNCTION test_error(command text,expected text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN BEGIN EXECUTE command; EXCEPTION WHEN OTHERS THEN IF position(expected in SQLERRM)>0 THEN RETURN; END IF; RAISE; END;
 RAISE EXCEPTION 'Expected error %, command succeeded',expected; END $$;

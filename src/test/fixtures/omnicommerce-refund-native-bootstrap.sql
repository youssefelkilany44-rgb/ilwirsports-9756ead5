-- Disposable PostgreSQL test schema; not a production migration.
CREATE SCHEMA auth;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT current_setting('request.jwt.claim.role',true) $$;
GRANT USAGE ON SCHEMA auth, public TO authenticated, anon, service_role;
CREATE TABLE orders(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), status text, total_cents int, currency text,
 stock_restored boolean DEFAULT false,commerce_quote jsonb,user_id uuid,notes text,
 commission_cents int DEFAULT 100,net_to_organizer_cents int DEFAULT 900,organizer_user_id uuid,
 commission_rate_bps_snapshot int,refund_of_order_id uuid UNIQUE);
CREATE TABLE payments(id uuid PRIMARY KEY,order_id uuid REFERENCES orders,status text,amount_cents int,provider_ref text,created_at timestamptz DEFAULT now());
CREATE TABLE refund_requests(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid REFERENCES orders,
 idempotency_key text UNIQUE,rail_id text,amount_cents int,reason text,status text,provider_ref text,
 response_payload jsonb,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now());
CREATE TABLE products(id uuid PRIMARY KEY,product_kind text,preorder boolean DEFAULT false);
CREATE TABLE product_variants(id uuid PRIMARY KEY,product_id uuid REFERENCES products,stock int);
CREATE TABLE order_items(order_id uuid,variant_id uuid,quantity int);
CREATE TABLE notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,type text,title text,body text,data jsonb);
GRANT INSERT,UPDATE ON refund_requests TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;

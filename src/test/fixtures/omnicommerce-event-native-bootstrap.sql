-- Disposable test fixture, not a production schema migration.
CREATE TABLE store_audit_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),action text NOT NULL,entity text NOT NULL,entity_id uuid,idempotency_key text UNIQUE);
CREATE TABLE products(id uuid PRIMARY KEY,product_kind text,status text,is_active bool,catalog_visible bool,archived_at timestamptz,draft_of uuid,price_cents int,compare_at_price_cents int,currency text,updated_at timestamptz,title text,slug text);
CREATE TABLE product_variants(id uuid PRIMARY KEY,product_id uuid REFERENCES products,price_cents int,stock int,reserved int);
CREATE TABLE product_packages(id uuid PRIMARY KEY,product_id uuid REFERENCES products,price_cents int);
CREATE TABLE product_images(id uuid PRIMARY KEY,product_id uuid REFERENCES products,url text);
CREATE TABLE orders(id uuid PRIMARY KEY,status text,total_cents int,currency text,commerce_quote jsonb,refund_of_order_id uuid,customer_email text);
CREATE TABLE order_items(order_id uuid REFERENCES orders,variant_id uuid);
CREATE TABLE payments(id uuid PRIMARY KEY,order_id uuid REFERENCES orders,status text,amount_cents int);
CREATE TABLE refund_requests(id uuid PRIMARY KEY,order_id uuid REFERENCES orders,status text,provider_ref text,settled_at timestamptz,amount_cents int);
CREATE TABLE product_entitlements(id uuid PRIMARY KEY,order_id uuid,product_id uuid,status text);
ALTER TABLE store_audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY test_legacy_insert ON store_audit_log FOR INSERT TO authenticated WITH CHECK (true);
GRANT USAGE ON SCHEMA public TO authenticated,anon,service_role;
GRANT INSERT ON store_audit_log TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;

-- Emulate Supabase service-role access without modifying shared local role attributes.
CREATE POLICY test_service_access ON store_audit_log FOR ALL TO service_role USING (true) WITH CHECK (true);

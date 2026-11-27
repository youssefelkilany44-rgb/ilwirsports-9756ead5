CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULL::uuid $$;
-- Exercise the SQL service-role check instead of the bootstrap's constant claim.
CREATE OR REPLACE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'anon')
$$;

ALTER TABLE products
  ADD COLUMN payment_rails jsonb NOT NULL DEFAULT '{"hitpay":true,"whatsapp":true,"duitnow":true}',
  ADD COLUMN delivery_method text,
  ADD COLUMN catalog_visible boolean NOT NULL DEFAULT false,
  ADD COLUMN archived_at timestamptz,
  ADD COLUMN draft_of uuid REFERENCES products(id),
  ADD COLUMN billing_model text NOT NULL DEFAULT 'one_time',
  ADD COLUMN publish_at timestamptz,
  ADD COLUMN title text NOT NULL DEFAULT 'Publication authority QA',
  ADD COLUMN slug text NOT NULL DEFAULT 'publication-authority-qa',
  ADD COLUMN description text NOT NULL DEFAULT 'Disposable native PostgreSQL publication-authority fixture.',
  ADD COLUMN currency text NOT NULL DEFAULT 'MYR',
  ADD COLUMN compare_at_price_cents integer,
  ADD COLUMN metadata jsonb NOT NULL DEFAULT '{}';
-- Match real, nondeferrable FK protection; the shared bootstrap omits these.
ALTER TABLE product_variants ADD CONSTRAINT qa_variants_product_fk
  FOREIGN KEY(product_id) REFERENCES products(id) ON DELETE CASCADE;
ALTER TABLE product_packages ADD CONSTRAINT qa_packages_product_fk
  FOREIGN KEY(product_id) REFERENCES products(id) ON DELETE CASCADE;
CREATE TABLE product_images(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  url text NOT NULL, alt text, position integer NOT NULL DEFAULT 0
);
CREATE TABLE hitpay_settings(
  id int PRIMARY KEY, mode text NOT NULL,
  hitpay_enabled boolean NOT NULL, whatsapp_enabled boolean NOT NULL,
  duitnow_enabled boolean NOT NULL, domain_rules jsonb NOT NULL,
  whatsapp_number text, duitnow_qr_image_url text, duitnow_qr_verified_at timestamptz
);
CREATE TABLE hitpay_secret_meta(slot text PRIMARY KEY, set_at timestamptz);
INSERT INTO hitpay_settings VALUES(1,'sandbox',true,true,true,'{}',NULL,NULL,NULL);
ALTER TABLE orders ADD COLUMN refund_of_order_id uuid,
  ADD COLUMN currency text, ADD COLUMN total_cents integer;

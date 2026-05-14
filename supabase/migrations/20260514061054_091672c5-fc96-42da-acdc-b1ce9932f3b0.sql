
DO $$ BEGIN
  CREATE TYPE public.store_entity_status AS ENUM ('draft','scheduled','published','archived');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS status public.store_entity_status NOT NULL DEFAULT 'published',
  ADD COLUMN IF NOT EXISTS publish_at timestamptz,
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS preorder boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS drop_at timestamptz,
  ADD COLUMN IF NOT EXISTS sort integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS collection_id uuid,
  ADD COLUMN IF NOT EXISTS version_id uuid,
  ADD COLUMN IF NOT EXISTS draft_of uuid REFERENCES public.products(id) ON DELETE SET NULL;

ALTER TABLE public.product_variants
  ADD COLUMN IF NOT EXISTS sort integer NOT NULL DEFAULT 0;

ALTER TABLE public.product_images
  ADD COLUMN IF NOT EXISTS version_id uuid;

UPDATE public.products SET status = 'published' WHERE is_active = true;
UPDATE public.products SET status = 'archived' WHERE is_active = false;

CREATE TABLE IF NOT EXISTS public.store_collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  subtitle text,
  hero_url text,
  sort integer NOT NULL DEFAULT 0,
  status public.store_entity_status NOT NULL DEFAULT 'draft',
  publish_at timestamptz,
  draft_of uuid REFERENCES public.store_collections(id) ON DELETE SET NULL,
  version_id uuid,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.store_collections ENABLE ROW LEVEL SECURITY;
CREATE POLICY "collections read published" ON public.store_collections
  FOR SELECT TO authenticated, anon
  USING (status = 'published' OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "collections admin write" ON public.store_collections
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin'))
  WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER store_collections_touch BEFORE UPDATE ON public.store_collections
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_collection_fk') THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_collection_fk
      FOREIGN KEY (collection_id) REFERENCES public.store_collections(id) ON DELETE SET NULL;
  END IF;
END $$;

DO $$ BEGIN
  CREATE TYPE public.store_section_kind AS ENUM (
    'hero_banner','featured_grid','drop_teaser','xp_reward_strip',
    'countdown','collection_row','rich_text'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.store_homepage_sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind public.store_section_kind NOT NULL,
  title text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  sort integer NOT NULL DEFAULT 0,
  status public.store_entity_status NOT NULL DEFAULT 'draft',
  publish_at timestamptz,
  draft_of uuid REFERENCES public.store_homepage_sections(id) ON DELETE SET NULL,
  version_id uuid,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.store_homepage_sections ENABLE ROW LEVEL SECURITY;
CREATE POLICY "homepage read published" ON public.store_homepage_sections
  FOR SELECT TO authenticated, anon
  USING (status = 'published' OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "homepage admin write" ON public.store_homepage_sections
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin'))
  WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER store_homepage_sections_touch BEFORE UPDATE ON public.store_homepage_sections
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DO $$ BEGIN
  CREATE TYPE public.discount_kind AS ENUM ('percent','amount','xp_redeem','free_shipping');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.discount_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  kind public.discount_kind NOT NULL,
  value integer NOT NULL DEFAULT 0,
  starts_at timestamptz,
  ends_at timestamptz,
  max_uses integer,
  used_count integer NOT NULL DEFAULT 0,
  min_subtotal_cents integer NOT NULL DEFAULT 0,
  status public.store_entity_status NOT NULL DEFAULT 'draft',
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.discount_codes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "discounts read active" ON public.discount_codes
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(),'admin')
    OR (status = 'published'
        AND (starts_at IS NULL OR starts_at <= now())
        AND (ends_at IS NULL OR ends_at > now()))
  );
CREATE POLICY "discounts admin write" ON public.discount_codes
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin'))
  WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER discount_codes_touch BEFORE UPDATE ON public.discount_codes
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE IF NOT EXISTS public.product_xp_rules (
  product_id uuid PRIMARY KEY REFERENCES public.products(id) ON DELETE CASCADE,
  unlock_threshold integer NOT NULL DEFAULT 0,
  redeem_cost integer NOT NULL DEFAULT 0,
  redeem_discount_cents integer NOT NULL DEFAULT 0,
  exclusive boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.product_xp_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY "xp rules read all" ON public.product_xp_rules
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "xp rules admin write" ON public.product_xp_rules
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin'))
  WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER product_xp_rules_touch BEFORE UPDATE ON public.product_xp_rules
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE IF NOT EXISTS public.store_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label text NOT NULL,
  notes text,
  snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.store_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "versions admin all" ON public.store_versions
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin'))
  WITH CHECK (public.has_role(auth.uid(),'admin'));

CREATE TABLE IF NOT EXISTS public.store_deployment (
  id boolean PRIMARY KEY DEFAULT true CHECK (id = true),
  active_version_id uuid REFERENCES public.store_versions(id),
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.store_deployment (id) VALUES (true) ON CONFLICT DO NOTHING;
ALTER TABLE public.store_deployment ENABLE ROW LEVEL SECURITY;
CREATE POLICY "deployment read all" ON public.store_deployment
  FOR SELECT TO authenticated, anon USING (true);
CREATE POLICY "deployment admin write" ON public.store_deployment
  FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(),'admin'))
  WITH CHECK (public.has_role(auth.uid(),'admin'));

CREATE TABLE IF NOT EXISTS public.store_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor uuid,
  action text NOT NULL,
  entity text NOT NULL,
  entity_id uuid,
  before jsonb,
  after jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.store_audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "audit admin read" ON public.store_audit_log
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY "audit admin insert" ON public.store_audit_log
  FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE INDEX IF NOT EXISTS store_audit_log_created_idx
  ON public.store_audit_log (created_at DESC);

CREATE TABLE IF NOT EXISTS public.preview_carts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.preview_carts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "preview carts admin self" ON public.preview_carts
  FOR ALL TO authenticated
  USING (user_id = auth.uid() AND public.has_role(auth.uid(),'admin'))
  WITH CHECK (user_id = auth.uid() AND public.has_role(auth.uid(),'admin'));

CREATE TABLE IF NOT EXISTS public.preview_cart_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cart_id uuid NOT NULL REFERENCES public.preview_carts(id) ON DELETE CASCADE,
  variant_id uuid NOT NULL,
  quantity integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.preview_cart_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "preview cart items via cart" ON public.preview_cart_items
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.preview_carts c
                  WHERE c.id = cart_id AND c.user_id = auth.uid()
                    AND public.has_role(auth.uid(),'admin')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.preview_carts c
                       WHERE c.id = cart_id AND c.user_id = auth.uid()
                         AND public.has_role(auth.uid(),'admin')));

CREATE TABLE IF NOT EXISTS public.preview_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  subtotal_cents integer NOT NULL DEFAULT 0,
  shipping_cents integer NOT NULL DEFAULT 0,
  discount_cents integer NOT NULL DEFAULT 0,
  xp_redeemed integer NOT NULL DEFAULT 0,
  total_cents integer NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'MYR',
  payment_method text,
  payment_outcome text,
  shipping_name text,
  shipping_phone text,
  shipping_address text,
  shipping_city text,
  shipping_postcode text,
  shipping_country text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.preview_orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY "preview orders admin self" ON public.preview_orders
  FOR ALL TO authenticated
  USING (user_id = auth.uid() AND public.has_role(auth.uid(),'admin'))
  WITH CHECK (user_id = auth.uid() AND public.has_role(auth.uid(),'admin'));

CREATE TABLE IF NOT EXISTS public.preview_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.preview_orders(id) ON DELETE CASCADE,
  variant_id uuid NOT NULL,
  product_title text NOT NULL,
  variant_label text,
  unit_price_cents integer NOT NULL,
  quantity integer NOT NULL DEFAULT 1
);
ALTER TABLE public.preview_order_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "preview order items via order" ON public.preview_order_items
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.preview_orders o
                  WHERE o.id = order_id AND o.user_id = auth.uid()
                    AND public.has_role(auth.uid(),'admin')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.preview_orders o
                       WHERE o.id = order_id AND o.user_id = auth.uid()
                         AND public.has_role(auth.uid(),'admin')));

CREATE TRIGGER preview_carts_touch BEFORE UPDATE ON public.preview_carts
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER preview_orders_touch BEFORE UPDATE ON public.preview_orders
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE OR REPLACE FUNCTION public.log_store_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.store_audit_log (actor, action, entity, entity_id, before, after)
  VALUES (
    auth.uid(),
    lower(TG_OP),
    TG_TABLE_NAME,
    COALESCE((NEW).id, (OLD).id),
    CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END,
    CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END
  );
  RETURN COALESCE(NEW, OLD);
END $$;

DROP TRIGGER IF EXISTS audit_products ON public.products;
CREATE TRIGGER audit_products AFTER INSERT OR UPDATE OR DELETE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.log_store_change();
DROP TRIGGER IF EXISTS audit_store_collections ON public.store_collections;
CREATE TRIGGER audit_store_collections AFTER INSERT OR UPDATE OR DELETE ON public.store_collections
  FOR EACH ROW EXECUTE FUNCTION public.log_store_change();
DROP TRIGGER IF EXISTS audit_store_homepage_sections ON public.store_homepage_sections;
CREATE TRIGGER audit_store_homepage_sections AFTER INSERT OR UPDATE OR DELETE ON public.store_homepage_sections
  FOR EACH ROW EXECUTE FUNCTION public.log_store_change();
DROP TRIGGER IF EXISTS audit_discount_codes ON public.discount_codes;
CREATE TRIGGER audit_discount_codes AFTER INSERT OR UPDATE OR DELETE ON public.discount_codes
  FOR EACH ROW EXECUTE FUNCTION public.log_store_change();

CREATE INDEX IF NOT EXISTS products_status_idx ON public.products(status);
CREATE INDEX IF NOT EXISTS products_collection_idx ON public.products(collection_id);
CREATE INDEX IF NOT EXISTS products_publish_at_idx ON public.products(publish_at);
CREATE INDEX IF NOT EXISTS homepage_sort_idx ON public.store_homepage_sections(sort);
CREATE INDEX IF NOT EXISTS collections_sort_idx ON public.store_collections(sort);

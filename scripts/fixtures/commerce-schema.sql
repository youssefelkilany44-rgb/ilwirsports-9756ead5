-- ILWIR commerce migration fixture: intentionally partial and disposable.
-- This is NOT production schema parity proof. It exists only to compile and
-- execute the four commerce migrations named by the bounded QA harness.
-- commerce-production-triggers.sql replaces the legacy pricing placeholders
-- below with captured production functions; other side effects remain omitted.
-- No customer data is seeded.

CREATE SCHEMA IF NOT EXISTS auth;
CREATE SCHEMA IF NOT EXISTS public;

-- Minimal Supabase-like auth surface. The JWT settings are supplied by the
-- PGlite harness when it wants to exercise RLS or SECURITY DEFINER paths.
CREATE TABLE IF NOT EXISTS auth.users (
  id uuid PRIMARY KEY,
  email text
);

CREATE OR REPLACE FUNCTION auth.uid()
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

CREATE OR REPLACE FUNCTION auth.role()
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('request.jwt.claim.role', true), '')
$$;

DO $$
BEGIN
  CREATE ROLE anon;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;

DO $$
BEGIN
  CREATE ROLE authenticated;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;

DO $$
BEGIN
  CREATE ROLE service_role BYPASSRLS;
EXCEPTION WHEN duplicate_object THEN
  ALTER ROLE service_role BYPASSRLS;
END
$$;

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
GRANT ALL ON auth.users TO service_role;

-- These labels include the original baseline values plus labels introduced by
-- later commerce/order-state migrations referenced by the actual functions.
CREATE TYPE public.order_status AS ENUM (
  'pending', 'paid', 'packed', 'shipped', 'delivered',
  'pending_review', 'failed', 'cancelled', 'abandoned',
  'refund_requested', 'refunded'
);

CREATE TYPE public.payment_status AS ENUM (
  'pending', 'succeeded', 'failed', 'refunded', 'pending_review'
);

CREATE TYPE public.payment_provider AS ENUM ('stripe', 'hitpay', 'manual');

CREATE TYPE public.store_entity_status AS ENUM (
  'draft', 'scheduled', 'published', 'archived'
);

CREATE TYPE public.discount_kind AS ENUM (
  'percent', 'amount', 'xp_redeem', 'free_shipping'
);

CREATE TABLE public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE NOT NULL,
  title text NOT NULL,
  description text,
  price_cents integer NOT NULL,
  currency text NOT NULL DEFAULT 'MYR',
  is_active boolean NOT NULL DEFAULT true,
  status public.store_entity_status NOT NULL DEFAULT 'published',
  product_kind text NOT NULL DEFAULT 'physical'
    CHECK (product_kind IN ('physical', 'power_up')),
  preorder boolean NOT NULL DEFAULT false,
  archived_at timestamptz,
  draft_of uuid,
  publish_at timestamptz,
  catalog_visible boolean NOT NULL DEFAULT true,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- Production parity: the public catalogue boundary is only meaningful if the
  -- fixture carries the same columns production does. Without these the view in
  -- migration 20260907040000 would compile here against a shape that does not
  -- exist in production, and the boundary test would prove nothing.
  club_id uuid,
  collection_id uuid,
  compare_at_price_cents integer,
  drop_at timestamptz,
  early_access_until timestamptz,
  faq jsonb,
  pillars jsonb,
  primary_media text NOT NULL DEFAULT 'image',
  sort integer NOT NULL DEFAULT 0,
  spin_frames jsonb,
  thumb_url text,
  unlock_level integer,
  upsell_product_id uuid,
  version_id uuid,
  video_aspect numeric,
  video_height integer,
  video_poster_url text,
  video_url text,
  video_width integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.product_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  sku text UNIQUE,
  size text,
  color text,
  stock integer NOT NULL DEFAULT 0,
  reserved integer NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  price_cents integer,
  package_id uuid,
  gtin text,
  mpn text,
  sort integer NOT NULL DEFAULT 0
);

-- Public catalogue children. Minimal but column-faithful: the boundary must be
-- provable for the rows a storefront/PDP actually renders.
CREATE TABLE public.product_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  url text NOT NULL,
  alt text,
  position integer NOT NULL DEFAULT 0,
  version_id uuid
);

CREATE TABLE public.product_packages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  code text NOT NULL,
  title text NOT NULL,
  included_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  price_cents integer NOT NULL DEFAULT 0,
  campaign_eligible boolean NOT NULL DEFAULT false,
  sort integer NOT NULL DEFAULT 0
);

CREATE TABLE public.discount_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text UNIQUE NOT NULL,
  kind public.discount_kind NOT NULL DEFAULT 'percent',
  value integer NOT NULL DEFAULT 0,
  starts_at timestamptz,
  ends_at timestamptz,
  max_uses integer,
  used_count integer NOT NULL DEFAULT 0,
  min_subtotal_cents integer NOT NULL DEFAULT 0,
  status public.store_entity_status NOT NULL DEFAULT 'draft',
  notes text,
  currency text DEFAULT 'MYR',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.store_volume_tiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid REFERENCES public.products(id) ON DELETE CASCADE,
  min_qty integer NOT NULL CHECK (min_qty >= 2),
  discount_pct integer NOT NULL CHECK (discount_pct BETWEEN 1 AND 40),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, min_qty)
);

CREATE TABLE public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  status public.order_status NOT NULL DEFAULT 'pending',
  subtotal_cents integer NOT NULL DEFAULT 0,
  shipping_cents integer NOT NULL DEFAULT 0,
  total_cents integer NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'MYR',
  shipping_name text,
  shipping_phone text,
  shipping_address text,
  shipping_city text,
  shipping_postcode text,
  shipping_country text,
  notes text,
  guest_email text,
  guest_token uuid,
  guest_expires_at timestamptz,
  payment_mode text CHECK (payment_mode IS NULL OR payment_mode IN ('live', 'sandbox')),
  discount_code_id uuid,
  reward_code text,
  reward_percent integer,
  reward_amount_cents integer NOT NULL DEFAULT 0,
  reward_free_shipping boolean NOT NULL DEFAULT false,
  bundle_discount_cents integer NOT NULL DEFAULT 0,
  signup_discount_cents integer NOT NULL DEFAULT 0,
  signup_discount_pct integer,
  volume_discount_cents integer NOT NULL DEFAULT 0,
  discount_released boolean NOT NULL DEFAULT false,
  member_tier_snapshot text,
  member_discount_pct integer NOT NULL DEFAULT 0,
  member_discount_cents integer NOT NULL DEFAULT 0,
  member_shipping_discount_cents integer NOT NULL DEFAULT 0,
  reward_shipping_discount_cents integer NOT NULL DEFAULT 0,
  organizer_user_id uuid,
  commission_rate_bps_snapshot integer,
  commission_cents integer,
  net_to_organizer_cents integer,
  reservation_expires_at timestamptz,
  reservation_released boolean NOT NULL DEFAULT false,
  shipping_rate_id uuid,
  tracking_number text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (user_id IS NOT NULL OR guest_email IS NOT NULL)
);

CREATE UNIQUE INDEX orders_guest_token_uniq
  ON public.orders (guest_token) WHERE guest_token IS NOT NULL;

CREATE TABLE public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  variant_id uuid NOT NULL REFERENCES public.product_variants(id) ON DELETE RESTRICT,
  product_title text NOT NULL,
  variant_label text,
  unit_price_cents integer NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0)
);

CREATE TABLE public.shipping_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), region text,
  rate_cents integer NOT NULL, free_above_cents integer
);
CREATE TABLE public.leagues (
  id uuid PRIMARY KEY, organizer_user_id uuid, commission_rate_bps integer
);
CREATE TABLE public.league_seasons (id uuid PRIMARY KEY, league_id uuid REFERENCES public.leagues(id));
GRANT ALL ON public.shipping_rates, public.leagues, public.league_seasons TO service_role;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid REFERENCES public.orders(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider public.payment_provider NOT NULL,
  provider_ref text,
  amount_cents integer NOT NULL,
  currency text NOT NULL DEFAULT 'MYR',
  status public.payment_status NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- FIXTURE STUB: legacy pricing/side-effect behavior is intentionally a no-op.
-- The quote migration keeps this trigger as the legacy path for unsnapshotted
-- orders, but this disposable fixture does not reproduce production pricing.
CREATE OR REPLACE FUNCTION public.orders_discount_change_recompute()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN NEW;
END
$$;

CREATE TRIGGER trg_orders_discount_recompute
BEFORE UPDATE ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.orders_discount_change_recompute();

-- FIXTURE STUB: inventory trigger bodies are replaced by migration
-- 20260906112000_commerce_inventory_scope.sql. The trigger names mirror the
-- existing order-state wiring so CREATE OR REPLACE preserves the wiring.
CREATE OR REPLACE FUNCTION public.orders_decrement_stock_on_paid()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION public.orders_release_reservation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN NEW;
END
$$;

CREATE TRIGGER trg_orders_decrement_stock
BEFORE UPDATE ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.orders_decrement_stock_on_paid();

CREATE TRIGGER trg_orders_release_reservation
BEFORE UPDATE ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.orders_release_reservation();

-- RLS deliberately models only the requested owner paths. Admin policies are
-- omitted by design; service_role is trusted through BYPASSRLS instead.
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.orders, public.payments FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.orders TO authenticated;
GRANT SELECT ON public.payments TO authenticated;
GRANT ALL ON public.orders, public.payments TO service_role;

CREATE POLICY orders_owner_read
ON public.orders FOR SELECT TO authenticated
USING (user_id = auth.uid());

CREATE POLICY orders_owner_pending_update
ON public.orders FOR UPDATE TO authenticated
USING (user_id = auth.uid() AND status IN ('pending', 'pending_review'))
WITH CHECK (user_id = auth.uid());

CREATE POLICY payments_owner_read
ON public.payments FOR SELECT TO authenticated
USING (user_id = auth.uid());

-- Pre-boundary state, deliberately reproduced: raw catalogue tables are readable
-- by anon/authenticated. Migration 20260907040000 revokes this and replaces it
-- with the explicit public views. Leaving it here is what makes the revoke a
-- real change rather than a no-op assertion.
GRANT SELECT ON public.products, public.product_variants, public.discount_codes,
  public.store_volume_tiers, public.product_images, public.product_packages TO anon, authenticated;
GRANT ALL ON public.products, public.product_variants, public.discount_codes,
  public.store_volume_tiers, public.order_items, public.product_images,
  public.product_packages TO service_role;

-- Required by migration 20260906112000. This is campaign configuration, not
-- customer data; migration 3 scopes the global row to the physical product.
INSERT INTO public.products (id, slug, title, price_cents, currency, product_kind)
VALUES (
  'fcab8016-5601-4470-92fe-851983087dfb',
  'ilwir-obsidian-energy',
  'ILWIR Obsidian Energy',
  0,
  'MYR',
  'physical'
);

INSERT INTO public.store_volume_tiers (id, product_id, min_qty, discount_pct, active)
VALUES (
  '0ee06728-5346-4e68-b58a-1276d84ab779',
  NULL,
  3,
  10,
  true
);

-- The verifier should load the real existing redemption migration immediately
-- after this fixture, before the three target migrations, so its production
-- release_discount_code() function and orders_release_discount() trigger are
-- exercised rather than replaced with a fixture stub:
-- supabase/migrations/20260823180000_discount_code_atomic_redemption.sql

-- Disposable local PostgreSQL 18 fixture, NEVER run against Supabase.
-- Run only inside a newly created spec037gift_qa database.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
END $$;
CREATE SCHEMA auth;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT 'service_role'::text
$$;
CREATE TYPE public.order_status AS ENUM (
  'pending','paid','shipped','delivered','cancelled','refunded',
  'packed','pending_review','failed','abandoned','refund_requested'
);
CREATE TABLE public.products (
  id uuid PRIMARY KEY,
  product_kind text NOT NULL DEFAULT 'physical',
  preorder boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'published',
  collection_id uuid
);
CREATE TABLE public.product_variants (
  id uuid PRIMARY KEY,
  product_id uuid NOT NULL REFERENCES public.products(id),
  stock integer NOT NULL DEFAULT 0,
  reserved integer NOT NULL DEFAULT 0,
  price_cents integer NOT NULL DEFAULT 0,
  CHECK(stock >= 0 AND reserved >= 0 AND reserved <= stock)
);
CREATE TABLE public.orders (
  id uuid PRIMARY KEY,
  user_id uuid,
  status public.order_status NOT NULL DEFAULT 'pending',
  reservation_released boolean NOT NULL DEFAULT false,
  reservation_expires_at timestamptz,
  member_tier_snapshot text NOT NULL DEFAULT 'free',
  currency text NOT NULL DEFAULT 'MYR',
  commerce_quote jsonb
);
CREATE TABLE public.order_items (
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  variant_id uuid NOT NULL REFERENCES public.product_variants(id),
  quantity integer NOT NULL,
  unit_price_cents integer NOT NULL,
  PRIMARY KEY (order_id, variant_id)
);
CREATE TABLE public.commerce_welcome_claims (user_id uuid PRIMARY KEY, order_id uuid);
CREATE TABLE public.store_gwp_offers (
  id uuid PRIMARY KEY,
  active boolean NOT NULL DEFAULT true,
  reward_type text NOT NULL DEFAULT 'product',
  threshold_cents integer NOT NULL DEFAULT 100,
  currency text NOT NULL DEFAULT 'MYR',
  gift_product_id uuid REFERENCES public.products(id),
  gift_variant_id uuid REFERENCES public.product_variants(id),
  gift_variant_rotation uuid[] NOT NULL DEFAULT '{}',
  starts_at timestamptz,
  ends_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT '2026-11-23T00:00:00Z'
);

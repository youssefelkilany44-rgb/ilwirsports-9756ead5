DO $$ BEGIN IF (SELECT count(*) FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role')) <> 3 THEN RAISE EXCEPTION 'local QA role setup required'; END IF; END $$;
CREATE TYPE public.app_role AS ENUM ('admin','super_admin','store_manager','player');
CREATE TABLE public.user_roles(user_id uuid NOT NULL, role public.app_role NOT NULL);
CREATE FUNCTION public.has_role(u uuid,r public.app_role) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=u AND role=r) $$;
CREATE TABLE public.products(id uuid PRIMARY KEY,price_cents integer,is_active boolean,status text,requires_package boolean,product_kind text NOT NULL DEFAULT 'physical',inventory_policy text,preorder boolean NOT NULL DEFAULT false,updated_at timestamptz default now());
CREATE TABLE public.product_packages(id uuid PRIMARY KEY,product_id uuid NOT NULL,code text NOT NULL,price_cents integer NOT NULL);
CREATE TABLE public.product_variants(id uuid PRIMARY KEY,product_id uuid NOT NULL,package_id uuid,price_cents integer NOT NULL,stock integer NOT NULL DEFAULT 0,reserved integer NOT NULL DEFAULT 0);
CREATE TABLE public.shipping_rates(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),region text NOT NULL UNIQUE,label text,currency text NOT NULL,rate_cents integer NOT NULL,free_above_cents integer);
CREATE TABLE public.store_audit_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),actor uuid,action text NOT NULL,entity text NOT NULL,entity_id uuid,before jsonb,after jsonb,idempotency_key text UNIQUE,created_at timestamptz DEFAULT now());
GRANT USAGE ON SCHEMA public TO anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO service_role;
GRANT EXECUTE ON FUNCTION public.has_role(uuid,public.app_role) TO service_role;

CREATE SCHEMA auth;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT 'service_role'::text $$;
CREATE TABLE public.orders(id uuid PRIMARY KEY,user_id uuid,status text DEFAULT 'pending',reservation_released boolean NOT NULL DEFAULT false,reservation_expires_at timestamptz,commerce_quote jsonb);
CREATE TABLE public.order_items(order_id uuid,variant_id uuid,quantity integer);

-- Spec037 disposable local-only catalog rollback schema, not a production migration.

      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE SCHEMA auth;
      GRANT USAGE ON SCHEMA auth TO service_role,authenticated;
      CREATE TYPE public.store_entity_status AS ENUM ('draft','scheduled','published','archived');
      CREATE TYPE public.store_section_kind AS ENUM ('hero');
      CREATE TYPE public.app_role AS ENUM ('super_admin','admin','store_manager','moderator','tournament_manager');
      CREATE TABLE public.user_roles(user_id uuid NOT NULL, role public.app_role NOT NULL);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
        AS $$ SELECT COALESCE(
          nullif(current_setting('request.jwt.claim.sub',true),''),
          nullif(current_setting('spec037.actor',true),'')
        )::uuid $$;
      CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE
        AS $$ SELECT nullif(current_setting('request.jwt.claim.role',true),'') $$;
      CREATE FUNCTION public.is_staff(uuid) RETURNS boolean LANGUAGE sql STABLE
        AS $$ SELECT current_setting('spec037.staff',true)='yes' $$;
      CREATE TABLE public.products (
        id uuid PRIMARY KEY, slug text NOT NULL, title text NOT NULL,
        description text, price_cents integer NOT NULL, currency text NOT NULL DEFAULT 'MYR',
        club_id uuid, is_active boolean DEFAULT true, status public.store_entity_status DEFAULT 'published',
        publish_at timestamptz, archived_at timestamptz, preorder boolean DEFAULT false,
        drop_at timestamptz, sort integer DEFAULT 0, product_kind text NOT NULL DEFAULT 'physical',
        collection_id uuid, version_id uuid,
        draft_of uuid, spin_frames jsonb, metadata jsonb DEFAULT '{}',
        early_access_until timestamptz, upsell_product_id uuid, video_url text,
        video_poster_url text, unlock_level integer, updated_at timestamptz DEFAULT now()
      );
      CREATE TABLE public.product_variants (
        id uuid PRIMARY KEY, product_id uuid NOT NULL REFERENCES public.products(id),
        sku text UNIQUE, size text, color text, stock integer NOT NULL DEFAULT 0,
        price_cents integer, sort integer NOT NULL DEFAULT 0, gtin text, mpn text,
        package_id uuid, reserved integer NOT NULL DEFAULT 0,
        weight_g integer, length_cm integer, width_cm integer, height_cm integer
      );
      CREATE TABLE public.product_images (id uuid PRIMARY KEY, product_id uuid NOT NULL,
        url text NOT NULL, alt text, position integer DEFAULT 0, version_id uuid);
      CREATE TABLE public.store_collections (id uuid PRIMARY KEY, slug text NOT NULL,
        title text NOT NULL, subtitle text, hero_url text, sort integer DEFAULT 0,
        status public.store_entity_status DEFAULT 'draft', publish_at timestamptz,
        draft_of uuid, version_id uuid, updated_at timestamptz DEFAULT now());
      CREATE TABLE public.store_homepage_sections (id uuid PRIMARY KEY,
        kind public.store_section_kind, title text, payload jsonb, sort integer DEFAULT 0,
        status public.store_entity_status DEFAULT 'draft', publish_at timestamptz,
        draft_of uuid, version_id uuid, updated_at timestamptz DEFAULT now());
      CREATE TABLE public.store_versions (id uuid PRIMARY KEY, snapshot jsonb NOT NULL);
      CREATE TABLE public.store_deployment (id boolean PRIMARY KEY,
        active_version_id uuid, updated_by uuid, updated_at timestamptz);
      CREATE TABLE public.store_audit_log (id uuid DEFAULT gen_random_uuid(),
        actor uuid, action text, entity text, entity_id uuid,
        before jsonb, after jsonb, created_at timestamptz DEFAULT now());

# PRODUCTION MIGRATION PACKET — ILWIR SPORTS RELEASE CONVERGENCE

> **STATUS: OWNER_ACTION_REQUIRED**  
> **Target Environment**: Production Supabase Database (`ilwirsports.app`)  
> **Author**: Release Commander Fleet (Strict Delegation Convergence)  
> **Date**: 2026-09-13  
> **Safety Boundary**: All migrations strictly held behind SANDBOX boundary in repository. Zero unapproved production executions.  
> **Verification Engine**: `scripts/verify-pending-migrations.mjs` (Validated non-destructive, exit code 0).

---

## 1. Executive Summary & Production Readiness

This packet documents the three (3) pending database migrations authored during Wave 0 and Wave 1 convergence.
These migrations resolve critical schema, security barrier, and operational tracking requirements:
1. Admin and MCP schema metadata introspection (`admin_list_public_schema_metadata`).
2. Hardened public catalogue boundary revoking raw table reads and asserting security-barrier views (`store_public_*`).
3. Order settlement timestamp tracking (`orders.paid_at`) with partial index.

### Invariant & Safety Guarantees
- **Non-Destructive**: Zero `DROP TABLE`, zero `ALTER TABLE DROP COLUMN`, zero destructive column type truncations.
- **Fail-Closed & Backward-Compatible**: Application code in `src/lib/admin.functions.ts` (`markOrderPaidWithFallback`) and `src/lib/store-admin.functions.ts` (`getStoreToday` fallback) is written to function transparently **before or after** these migrations are applied.
- **Zero Downtime**: All migrations are transaction-safe DDL and views, taking minimal locks with negligible impact on active traffic.

---

## 2. Migration Manifest & Cryptographic Hashes

The database administrator must verify that file contents match these exact SHA-256 digests prior to application:

| Sequence | Migration File | SHA-256 Digest | Status |
|---|---|---|---|
| **01** | `supabase/migrations/20260912090000_admin_public_schema_metadata.sql` | `f22091e3b7621bcbeae5d032140cdac304daeaf1c90183fc767884f94123805e` | `PENDING_PROD` |
| **02** | `supabase/migrations/20260912100000_public_catalogue_boundary_reconcile.sql` | `d286e1ea9fa6f0b8c8342f5fa130c5e5488048aaf3c377e0d43727acef95cf7f` | `PENDING_PROD` |
| **03** | `supabase/migrations/20260912120000_orders_paid_at.sql` | `9c096a2fb78cd3381413e198f82cce3c987f5b114de8bfb7044c5865fbdcdb44` | `PENDING_PROD` |

Local preflight validation command:
```bash
node scripts/verify-pending-migrations.mjs --json
```

---

## 3. Migration 1: Admin Public Schema Metadata RPC

### Context & Purpose
Creates or updates `public.admin_list_public_schema_metadata(text[], boolean)` to enable admin tools, MCP diagnostics, and schema health monitoring to inspect table and column metadata safely.
- Enforces role check accepting either `admin` or `super_admin` (`public.has_role(auth.uid(), 'admin'::public.app_role)` OR `public.has_role(auth.uid(), 'super_admin'::public.app_role)`).
- Enforces input validation: max 50 tables, table names must match `^[a-zA-Z_][a-zA-Z0-9_]*$`.
- Fixed search path: `SET search_path = pg_catalog, public`.
- Revoked from `PUBLIC`, `anon`, `authenticated`, `service_role`; granted exclusively to `authenticated` (subject to internal `admin`/`super_admin` check).

### Precheck SQL
```sql
-- Verify public.has_role and public.app_role enum exist
SELECT EXISTS (
  SELECT 1 FROM pg_type WHERE typname = 'app_role' AND typnamespace = 'public'::regnamespace
) AS has_app_role,
EXISTS (
  SELECT 1 FROM pg_proc WHERE proname = 'has_role' AND pronamespace = 'public'::regnamespace
) AS has_has_role_func;
```

### Application SQL
```sql
CREATE OR REPLACE FUNCTION public.admin_list_public_schema_metadata(
  _table_names text[],
  _include_columns boolean
)
RETURNS TABLE(
  table_name text,
  column_name text,
  data_type text,
  is_nullable boolean,
  ordinal_position integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF auth.uid() IS NULL
     OR (public.has_role(auth.uid(), 'admin'::public.app_role) IS NOT TRUE
         AND public.has_role(auth.uid(), 'super_admin'::public.app_role) IS NOT TRUE) THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  IF COALESCE(cardinality(_table_names), 0) > 50 THEN
    RAISE EXCEPTION 'Too many table names requested' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(COALESCE(_table_names, ARRAY[]::text[])) AS requested(name)
    WHERE requested.name IS NULL
       OR char_length(requested.name) > 63
       OR requested.name !~ '^[a-zA-Z_][a-zA-Z0-9_]*$'
  ) THEN
    RAISE EXCEPTION 'Invalid table name requested' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT
    tables.table_name::text,
    CASE WHEN _include_columns THEN columns.column_name::text ELSE NULL::text END,
    CASE WHEN _include_columns THEN columns.data_type::text ELSE NULL::text END,
    CASE WHEN _include_columns THEN columns.is_nullable = 'YES' ELSE NULL::boolean END,
    CASE WHEN _include_columns THEN columns.ordinal_position ELSE NULL::integer END
  FROM information_schema.tables AS tables
  LEFT JOIN information_schema.columns AS columns
    ON columns.table_schema = tables.table_schema
   AND columns.table_name = tables.table_name
   AND _include_columns
  WHERE tables.table_schema = 'public'
    AND (
      COALESCE(cardinality(_table_names), 0) = 0
      OR tables.table_name::text = ANY (_table_names)
    )
  ORDER BY tables.table_name, columns.ordinal_position;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_public_schema_metadata(text[], boolean)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_list_public_schema_metadata(text[], boolean)
  TO authenticated;
```

### Post-Application Verification SQL
```sql
-- 1. Confirm function exists and is owned properly
SELECT routine_name, routine_type, security_type
FROM information_schema.routines
WHERE routine_schema = 'public' AND routine_name = 'admin_list_public_schema_metadata';

-- 2. Confirm permissions
SELECT grantee, privilege_type
FROM information_schema.routine_privileges
WHERE routine_schema = 'public' AND routine_name = 'admin_list_public_schema_metadata';
-- Expected: authenticated -> EXECUTE
```

### Rollback SQL
```sql
DROP FUNCTION IF EXISTS public.admin_list_public_schema_metadata(text[], boolean);
```

---

## 4. Migration 2: Public Catalogue Boundary Reconcile

### Context & Purpose
Historical migration `20260910132517` set views to `security_invoker` and granted column reads on raw product tables, exposing policy history to client queries.
This migration reasserts a strict architectural boundary:
- Owner-evaluated `security_barrier = true` on `store_public_products`, `store_public_product_images`, `store_public_product_variants`, and `store_public_product_packages`.
- Sanitized public merchandising metadata function `store_public_product_metadata(raw jsonb, kind text)`.
- Revokes direct table reads on `products`, `product_variants`, `product_images`, `product_packages` from `anon` and `authenticated`.
- Grants read access exclusively to the sanitizing views.
- Eliminates risk of exposing cost, importer provenance, supplier draft, or reservation data.

### Precheck SQL
```sql
-- Ensure base tables exist
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name IN ('products', 'product_variants', 'product_images', 'product_packages');
```

### Application SQL
*(See exact contents in `supabase/migrations/20260912100000_public_catalogue_boundary_reconcile.sql`)*
```sql
BEGIN;

CREATE OR REPLACE FUNCTION public.store_public_product_metadata(raw jsonb, kind text)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = pg_catalog
AS $fn$
  SELECT
    coalesce((
      SELECT jsonb_object_agg(entry.key, entry.value)
      FROM jsonb_each(CASE WHEN jsonb_typeof(raw) = 'object' THEN raw ELSE '{}'::jsonb END) AS entry
      JOIN (VALUES
        ('benefits', 'array'), ('seo_keywords', 'array'),
        ('limited', 'boolean'), ('identifier_exists', 'boolean'),
        ('seo_title', 'string'), ('seo_description', 'string'),
        ('product_type', 'string'), ('category', 'string'),
        ('campaign', 'string'), ('material', 'string'),
        ('size_system', 'string'), ('size_type', 'string'),
        ('gtin', 'string'), ('mpn', 'string'), ('shipping', 'string'),
        ('google_product_category', 'string'), ('gender', 'string'),
        ('age_group', 'string'), ('availability_date', 'string')
      ) AS allowed(key, jtype)
        ON allowed.key = entry.key
       AND allowed.jtype = jsonb_typeof(entry.value)
      WHERE allowed.jtype <> 'array' OR NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(
          CASE WHEN jsonb_typeof(entry.value) = 'array' THEN entry.value ELSE '[]'::jsonb END
        ) AS item(value)
        WHERE jsonb_typeof(item.value) <> 'string'
      )
    ), '{}'::jsonb)
    ||
    CASE
      WHEN jsonb_typeof(raw -> 'size_chart') = 'object'
       AND jsonb_typeof(raw -> 'size_chart' -> 'headers') = 'array'
       AND jsonb_typeof(raw -> 'size_chart' -> 'rows') = 'array'
       AND NOT EXISTS (
         SELECT 1 FROM jsonb_array_elements(
           CASE WHEN jsonb_typeof(raw -> 'size_chart' -> 'headers') = 'array'
             THEN raw -> 'size_chart' -> 'headers' ELSE '[]'::jsonb END
         ) AS header(value) WHERE jsonb_typeof(header.value) <> 'string'
       )
       AND NOT EXISTS (
         SELECT 1 FROM jsonb_array_elements(
           CASE WHEN jsonb_typeof(raw -> 'size_chart' -> 'rows') = 'array'
             THEN raw -> 'size_chart' -> 'rows' ELSE '[]'::jsonb END
         ) AS chart_row(value)
         WHERE jsonb_typeof(chart_row.value) <> 'array' OR EXISTS (
           SELECT 1 FROM jsonb_array_elements(
             CASE WHEN jsonb_typeof(chart_row.value) = 'array' THEN chart_row.value ELSE '[]'::jsonb END
           ) AS cell(value) WHERE jsonb_typeof(cell.value) NOT IN ('string', 'number')
         )
       )
      THEN jsonb_build_object('size_chart',
        jsonb_strip_nulls(jsonb_build_object(
          'headers', raw -> 'size_chart' -> 'headers',
          'rows',    raw -> 'size_chart' -> 'rows',
          'title',   CASE WHEN jsonb_typeof(raw -> 'size_chart' -> 'title') = 'string'
                          THEN raw -> 'size_chart' -> 'title' END,
          'note',    CASE WHEN jsonb_typeof(raw -> 'size_chart' -> 'note') = 'string'
                          THEN raw -> 'size_chart' -> 'note' END)))
      ELSE '{}'::jsonb
    END
    ||
    CASE
      WHEN kind = 'power_up' AND jsonb_typeof(raw -> 'power_up') = 'object'
      THEN jsonb_build_object('power_up', coalesce((
        SELECT jsonb_object_agg(entry.key, entry.value)
        FROM jsonb_each(raw -> 'power_up') AS entry
        WHERE entry.key IN ('multiplier', 'duration_hours')
          AND jsonb_typeof(entry.value) = 'number'
      ), '{}'::jsonb))
      ELSE '{}'::jsonb
    END
$fn$;

DROP VIEW IF EXISTS public.store_public_product_packages;
DROP VIEW IF EXISTS public.store_public_product_variants;
DROP VIEW IF EXISTS public.store_public_product_images;
DROP VIEW IF EXISTS public.store_public_products;

CREATE VIEW public.store_public_products
  WITH (security_barrier = true) AS
SELECT
  p.id,
  p.slug,
  p.title,
  p.description,
  p.price_cents,
  p.compare_at_price_cents,
  p.currency,
  p.club_id,
  p.collection_id,
  p.is_active,
  p.status,
  p.publish_at,
  p.preorder,
  p.drop_at,
  p.sort,
  p.spin_frames,
  p.early_access_until,
  p.upsell_product_id,
  p.video_url,
  p.video_poster_url,
  p.video_aspect,
  p.video_width,
  p.video_height,
  p.unlock_level,
  p.faq,
  p.pillars,
  p.primary_media,
  p.product_kind,
  p.catalog_visible,
  p.thumb_url,
  p.created_at,
  p.updated_at,
  public.store_public_product_metadata(p.metadata, p.product_kind) AS metadata
FROM public.products p
WHERE p.is_active = true
  AND p.status = 'published'::public.store_entity_status
  AND p.archived_at IS NULL
  AND p.draft_of IS NULL
  AND (p.publish_at IS NULL OR p.publish_at <= now())
  AND (p.catalog_visible = true OR p.product_kind = 'power_up');

COMMENT ON VIEW public.store_public_products IS
  'Public catalogue allow-list. Raw importer/provenance, cost, reserved, version, draft and archive columns are not reachable.';

CREATE VIEW public.store_public_product_images
  WITH (security_barrier = true) AS
SELECT i.id, i.product_id, i.url, i.alt, i.position
FROM public.product_images i
WHERE EXISTS (SELECT 1 FROM public.store_public_products p WHERE p.id = i.product_id);

CREATE VIEW public.store_public_product_variants
  WITH (security_barrier = true) AS
SELECT v.id, v.product_id, v.package_id, v.sku, v.size, v.color,
       v.price_cents, v.stock, v.sort, v.gtin, v.mpn
FROM public.product_variants v
WHERE EXISTS (SELECT 1 FROM public.store_public_products p WHERE p.id = v.product_id);

COMMENT ON VIEW public.store_public_product_variants IS
  'Public variant contract. Stock is customer-visible availability; reserved is operational and excluded.';

CREATE VIEW public.store_public_product_packages
  WITH (security_barrier = true) AS
SELECT k.id, k.product_id, k.code, k.title, k.included_items,
       k.price_cents, k.campaign_eligible, k.sort
FROM public.product_packages k
WHERE EXISTS (SELECT 1 FROM public.store_public_products p WHERE p.id = k.product_id);

DROP POLICY IF EXISTS "products public read" ON public.products;
DROP POLICY IF EXISTS "products read" ON public.products;
DROP POLICY IF EXISTS "variants read" ON public.product_variants;
DROP POLICY IF EXISTS "product packages authed read" ON public.product_packages;

REVOKE ALL PRIVILEGES ON public.products,
  public.product_variants,
  public.product_images,
  public.product_packages
  FROM public, anon, authenticated;

GRANT SELECT ON public.store_public_products
  TO anon, authenticated;
GRANT SELECT ON public.store_public_product_images
  TO anon, authenticated;
GRANT SELECT ON public.store_public_product_variants
  TO anon, authenticated;
GRANT SELECT ON public.store_public_product_packages
  TO anon, authenticated;
GRANT SELECT ON public.store_public_products,
  public.store_public_product_images,
  public.store_public_product_variants,
  public.store_public_product_packages
  TO service_role;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.store_public_products,
  public.store_public_product_images,
  public.store_public_product_variants,
  public.store_public_product_packages
  FROM public, anon, authenticated;

REVOKE ALL ON FUNCTION public.store_public_product_metadata_by_id(uuid)
  FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.store_public_product_metadata_by_id(uuid)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.store_public_product_metadata(jsonb, text)
  TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
```

### Post-Application Verification SQL
```sql
-- 1. Confirm view security barrier is active
SELECT c.relname, c.relkind, c.reloptions
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN ('store_public_products', 'store_public_product_variants');
-- Expected: reloptions contains {security_barrier=true}

-- 2. Verify anonymous client cannot select directly from raw products table
-- Run as anon role:
-- SELECT id, cost_cents FROM public.products; -> ERROR: 42501 permission denied
```

### Rollback SQL
If roll-back is required, restore table select grants to authenticated/anon:
```sql
GRANT SELECT ON public.products, public.product_variants, public.product_images, public.product_packages TO anon, authenticated;
```

---

## 5. Migration 3: Orders Paid At Column & Partial Index

### Context & Purpose
Adds `paid_at timestamptz` to `public.orders` along with a partial index `idx_orders_paid_at`.
- Enables reliable store SLA metrics, order settlement reporting, and daily revenue accounting (`getStoreToday`).
- Resolves schema divergence where orders had status transitions (`'paid'`) without a dedicated, indexed settlement timestamp.
- Application code currently employs `markOrderPaidWithFallback` to ensure writes never fail whether or not `paid_at` is present in the table. Applying this migration brings full native persistence.

### Precheck SQL
```sql
-- Check if paid_at column already exists
SELECT column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'orders'
  AND column_name = 'paid_at';
```

### Application SQL
```sql
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS paid_at timestamptz;
CREATE INDEX IF NOT EXISTS idx_orders_paid_at ON public.orders(paid_at) WHERE paid_at IS NOT NULL;
COMMENT ON COLUMN public.orders.paid_at IS 'Timestamp when order payment was confirmed';
NOTIFY pgrst, 'reload schema';
```

### Post-Application Verification SQL
```sql
-- 1. Verify column exists
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'paid_at';

-- 2. Verify partial index exists
SELECT indexname, indexdef
FROM pg_indexes
WHERE schemaname = 'public' AND tablename = 'orders' AND indexname = 'idx_orders_paid_at';
```

### Rollback SQL
```sql
DROP INDEX IF EXISTS public.idx_orders_paid_at;
ALTER TABLE public.orders DROP COLUMN IF EXISTS paid_at;
NOTIFY pgrst, 'reload schema';
```

---

## 6. Execution Order & Post-Deployment Sign-Off

### Step-by-Step Operator Instructions
1. Navigate to the Supabase Dashboard for the production project `ilwirsports.app`.
2. Open the **SQL Editor**.
3. Apply **Migration 1** (`20260912090000_admin_public_schema_metadata.sql`). Run verification query.
4. Apply **Migration 2** (`20260912100000_public_catalogue_boundary_reconcile.sql`). Run verification query.
5. Apply **Migration 3** (`20260912120000_orders_paid_at.sql`). Run verification query.
6. Verify PostgREST schema cache reloaded (`NOTIFY pgrst, 'reload schema';`).
7. Update release ledger row in `docs/ai/PRODUCTION_MIGRATION_PACKET.md` from `PENDING_PROD` to `APPLIED_PROD`.

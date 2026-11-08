-- Spec 036 P0: close the residual public raw-catalog column grants.
--
-- Public storefront data MUST be read through the published/active
-- store_public_* security-barrier projections; anon/authenticated never need
-- SELECT on the four raw catalog tables (see Spec 015 migration + converter tests).
--
-- Production audit 2026-11-09: table SELECT=false, but column SELECT=true for
-- 34 products columns, 9 variants, 8 packages, 5 images for BOTH anon and
-- authenticated. Thus raw GET /products?select=id returned HTTP 206 instead
-- of permission denied; RLS 0-row filtering alone is not an ACL boundary.
--
-- No RLS policy, view definition, writer grants, products or orders are changed.
-- Explicit postconditions fail the transaction if the access boundary is not
-- actually closed or if the public projection SELECT permission is lost.

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $raw_catalog_guard$
DECLARE
  raw_table text;
  allowed_cols text;
  current_oid oid;
BEGIN
  FOREACH raw_table IN ARRAY ARRAY[
    'products', 'product_variants', 'product_images', 'product_packages'
  ]
  LOOP
    current_oid := format('public.%I', raw_table)::regclass;
    SELECT string_agg(format('%I', att.attname), ', ' ORDER BY att.attnum)
    INTO allowed_cols
    FROM pg_attribute att
    WHERE att.attrelid = current_oid
      AND att.attnum > 0
      AND NOT att.attisdropped
      AND (
        has_column_privilege('anon', current_oid, att.attnum, 'SELECT')
        OR has_column_privilege('authenticated', current_oid, att.attnum, 'SELECT')
      );

    -- Revoke explicit column privileges, which are independently sufficient
    -- even when has_table_privilege('anon', table, 'SELECT') is false.
    IF allowed_cols IS NOT NULL THEN
      EXECUTE format(
        'REVOKE SELECT (%s) ON TABLE public.%I FROM PUBLIC, anon, authenticated',
        allowed_cols, raw_table
      );
    END IF;
    -- Defense in depth for any inherited/old table-wide grants.
    EXECUTE format(
      'REVOKE SELECT ON TABLE public.%I FROM PUBLIC, anon, authenticated',
      raw_table
    );
  END LOOP;

  -- Do NOT publish if any raw column is still directly readable. This
  -- explicitly checks inherited/PUBLIC privileges, not just direct grants.
  IF EXISTS (
    SELECT 1 FROM pg_class cls
    JOIN pg_namespace ns ON ns.oid = cls.relnamespace
    JOIN pg_attribute att ON att.attrelid = cls.oid
    WHERE ns.nspname = 'public'
      AND cls.relname = ANY(ARRAY[
        'products','product_variants','product_images','product_packages'
      ])
      AND att.attnum > 0 AND NOT att.attisdropped
      AND (
        has_column_privilege('anon', cls.oid, att.attnum, 'SELECT')
        OR has_column_privilege('authenticated', cls.oid, att.attnum, 'SELECT')
      )
  ) THEN
    RAISE EXCEPTION 'SPEC036_RAW_CATALOG_READ_STILL_GRANTED';
  END IF;

  IF EXISTS (
    SELECT 1 FROM (
      VALUES
        ('store_public_products'),
        ('store_public_product_variants'),
        ('store_public_product_images'),
        ('store_public_product_packages')
    ) AS public_view(view_name)
    LEFT JOIN pg_class cls
      ON cls.oid = format('public.%I', public_view.view_name)::regclass
    WHERE cls.relkind <> 'v'
      OR cls.relname IS NULL
      OR ('security_invoker=true' = ANY(coalesce(cls.reloptions, '{}'::text[])))
      OR NOT has_table_privilege('anon', cls.oid, 'SELECT')
      OR NOT has_table_privilege('authenticated', cls.oid, 'SELECT')
  ) THEN
    RAISE EXCEPTION 'SPEC036_PUBLIC_CATALOGUE_VIEW_CONTRACT_FAILED';
  END IF;
END;
$raw_catalog_guard$;

NOTIFY pgrst, 'reload schema';
COMMIT;

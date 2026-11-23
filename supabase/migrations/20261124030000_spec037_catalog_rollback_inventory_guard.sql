-- Spec037 A03 R8: forward-only correction of unsafe editorial catalog rollback.
-- Source baseline: existing production rollback_store_version(uuid) function
-- verified read-only 2026-11-24, with DELETE+reinsert of product_variants.
-- This CREATE OR REPLACE changes only that function; no stock/data writes here.
-- Execute function replacement + ACL validation in one short owner-approved
-- transaction when Agent5 confirms migration history, lock plan and rollback.
-- Rolling back code after installation must NEVER restore the unsafe prior
-- variant delete/insert. Disable rollback UI and use a reviewed forward repair.
BEGIN;
SET LOCAL lock_timeout = '8s';
SET LOCAL statement_timeout = '45s';

-- CREATE OR REPLACE otherwise inherits any drifted grants. Require the
-- verified target baseline before replacing the privileged rollback RPC.
DO $spec037_a03_acl$
DECLARE p_oid oid;
BEGIN
  p_oid := pg_catalog.to_regprocedure('public.rollback_store_version(uuid)');
  IF p_oid IS NULL THEN
    RAISE EXCEPTION 'CATALOG_ROLLBACK_MISSING_PRODUCTION_FUNCTION';
  END IF;
  IF NOT pg_catalog.has_function_privilege('service_role',p_oid,'EXECUTE')
    OR pg_catalog.has_function_privilege('anon',p_oid,'EXECUTE')
    OR pg_catalog.has_function_privilege('authenticated',p_oid,'EXECUTE')
    OR EXISTS (
      SELECT 1 FROM pg_catalog.pg_proc f,
           LATERAL pg_catalog.aclexplode(COALESCE(
             f.proacl,pg_catalog.acldefault('f',f.proowner))) acl
      WHERE f.oid=p_oid AND acl.privilege_type='EXECUTE'
        AND acl.grantee<>f.proowner
        AND (acl.grantee=0
          OR pg_catalog.pg_get_userbyid(acl.grantee)<>'service_role')
    ) THEN
    RAISE EXCEPTION 'CATALOG_ROLLBACK_ACL_DRIFT_STOP';
  END IF;
END
$spec037_a03_acl$;

CREATE OR REPLACE FUNCTION public.rollback_store_version(_version_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
SET lock_timeout TO '2s'
SET statement_timeout TO '15s'
AS $$
DECLARE
  _uid uuid := auth.uid();
  _prev uuid;
  _snap jsonb;
  _prod_ids uuid[];
  _existing_product_count integer;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF public.is_staff(_uid) IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  -- Lock deployment pointer before reading its predecessor, preventing a
  -- concurrent publish/rollback from making the audit before-state stale.
  BEGIN
    SELECT active_version_id INTO STRICT _prev
    FROM public.store_deployment WHERE id=true FOR UPDATE NOWAIT;
  EXCEPTION WHEN no_data_found THEN
    RAISE EXCEPTION 'CATALOG_ROLLBACK_DEPLOYMENT_MISSING';
  WHEN lock_not_available THEN
    RAISE EXCEPTION 'CATALOG_ROLLBACK_DEPLOYMENT_BUSY_RETRY';
  END;
  SELECT snapshot INTO _snap FROM public.store_versions WHERE id = _version_id;
  IF _snap IS NULL THEN RAISE EXCEPTION 'Version snapshot missing'; END IF;
  IF jsonb_typeof(_snap) IS DISTINCT FROM 'object'
     OR jsonb_typeof(_snap->'products') IS DISTINCT FROM 'array'
     OR jsonb_typeof(_snap->'variants') IS DISTINCT FROM 'array'
     OR jsonb_typeof(_snap->'images') IS DISTINCT FROM 'array'
     OR jsonb_typeof(_snap->'collections') IS DISTINCT FROM 'array'
     OR jsonb_typeof(_snap->'sections') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'CATALOG_ROLLBACK_INCOMPLETE_SNAPSHOT';
  END IF;

  SELECT COALESCE(array_agg((e->>'id')::uuid), ARRAY[]::uuid[])
    INTO _prod_ids
    FROM jsonb_array_elements(COALESCE(_snap->'products','[]'::jsonb)) e;
  IF COALESCE(array_length(_prod_ids,1),0) = 0 THEN
    RAISE EXCEPTION 'CATALOG_ROLLBACK_EMPTY_PRODUCT_SNAPSHOT';
  END IF;

  -- Lock ONLY the snapshot's live parent product rows. The enforced FK from
  -- product_variants.product_id takes KEY SHARE on parent on new SKU INSERT;
  -- parent FOR UPDATE blocks that phantom until this transaction commits.
  -- Locking target variant rows below handles concurrent stock UPDATE.
  -- Both are NOWAIT so customer checkout is never forced behind an editor.
  BEGIN
    PERFORM p.id FROM public.products p
    WHERE p.id=ANY(_prod_ids) FOR UPDATE NOWAIT;
    GET DIAGNOSTICS _existing_product_count = ROW_COUNT;
    IF _existing_product_count<>cardinality(_prod_ids) THEN
      RAISE EXCEPTION 'CATALOG_ROLLBACK_PRODUCT_SET_CHANGED';
    END IF;
    PERFORM v.id FROM public.product_variants v
    WHERE v.product_id=ANY(_prod_ids) FOR UPDATE NOWAIT;
  EXCEPTION WHEN lock_not_available THEN
    RAISE EXCEPTION 'CATALOG_ROLLBACK_STOCK_BUSY_RETRY';
  END;

  -- Historical versions can predate required product columns (e.g.
  -- product_kind, payment_rails). INSERT .. ON CONFLICT constructs a full
  -- composite with NULL for absent historical JSON keys and fails NOT NULL
  -- constraints even when the id already exists. The live product identity
  -- check above guarantees UPDATE-only is sufficient; never recreate a
  -- deleted product or overwrite newer billing, kind or payment policy.
  UPDATE public.products p SET
    slug = historical.slug,
    title = historical.title,
    description = historical.description,
    price_cents = historical.price_cents,
    currency = historical.currency,
    club_id = historical.club_id,
    is_active = historical.is_active,
    status = historical.status,
    publish_at = historical.publish_at,
    archived_at = historical.archived_at,
    preorder = historical.preorder,
    drop_at = historical.drop_at,
    sort = historical.sort,
    collection_id = historical.collection_id,
    version_id = historical.version_id,
    draft_of = historical.draft_of,
    spin_frames = historical.spin_frames,
    metadata = historical.metadata,
    early_access_until = historical.early_access_until,
    upsell_product_id = historical.upsell_product_id,
    video_url = historical.video_url,
    video_poster_url = historical.video_poster_url,
    unlock_level = historical.unlock_level,
    updated_at = now()
  FROM jsonb_populate_recordset(NULL::public.products,
       COALESCE(_snap->'products','[]'::jsonb)) historical
  WHERE p.id = historical.id;

  -- Archive live products absent from the snapshot
  UPDATE public.products p
     SET is_active = false,
         status = 'archived'::public.store_entity_status,
         updated_at = now()
   WHERE p.is_active = true
     AND NOT (p.id = ANY(_prod_ids));

  -- Inventory is NOT an editorial field. All affected variants are NOWAIT
  -- row locked above and parent products prevent concurrent phantom SKUs.
  -- Fail closed on an added, removed, reparented or duplicated variant. A
  -- missing historical variant MUST NOT be reinserted at old stock levels,
  -- and a newer live SKU MUST NOT be deleted by a catalog rollback.
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(COALESCE(_snap->'variants','[]'::jsonb)) e
    WHERE (e->>'product_id')::uuid = ANY(_prod_ids)
    GROUP BY (e->>'id')::uuid HAVING count(*) > 1
  ) OR EXISTS (
    SELECT 1 FROM public.product_variants v
    WHERE v.product_id = ANY(_prod_ids)
      AND NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(COALESCE(_snap->'variants','[]'::jsonb)) e
        WHERE (e->>'id')::uuid = v.id AND (e->>'product_id')::uuid = v.product_id
      )
  ) OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(COALESCE(_snap->'variants','[]'::jsonb)) e
    WHERE (e->>'product_id')::uuid = ANY(_prod_ids)
      AND NOT EXISTS (
        SELECT 1 FROM public.product_variants v
        WHERE v.id = (e->>'id')::uuid AND v.product_id = (e->>'product_id')::uuid
      )
  ) THEN
    RAISE EXCEPTION 'CATALOG_ROLLBACK_VARIANT_SET_CHANGED: reconcile live SKUs without resetting stock';
  END IF;

  -- Restore only reversible catalog descriptors on matched existing SKUs.
  -- Preserve stock, reserved and current shipping/package measurements,
  -- which can have changed after the editorial snapshot was taken.
  UPDATE public.product_variants v SET
    sku = old_variant.sku,
    size = old_variant.size,
    color = old_variant.color,
    price_cents = old_variant.price_cents,
    sort = old_variant.sort,
    gtin = old_variant.gtin,
    mpn = old_variant.mpn
  FROM jsonb_populate_recordset(NULL::public.product_variants,
       COALESCE(_snap->'variants','[]'::jsonb)) old_variant
  WHERE v.id = old_variant.id
    AND v.product_id = old_variant.product_id
    AND v.product_id = ANY(_prod_ids);

  -- Product images are editorial assets (never inventory).
  DELETE FROM public.product_images WHERE product_id = ANY(_prod_ids);
  INSERT INTO public.product_images
  SELECT * FROM jsonb_populate_recordset(NULL::public.product_images, COALESCE(_snap->'images','[]'::jsonb))
  WHERE (product_id) = ANY(_prod_ids);

  -- Restore collections
  INSERT INTO public.store_collections
  SELECT * FROM jsonb_populate_recordset(NULL::public.store_collections, COALESCE(_snap->'collections','[]'::jsonb))
  ON CONFLICT (id) DO UPDATE SET
    slug = EXCLUDED.slug,
    title = EXCLUDED.title,
    subtitle = EXCLUDED.subtitle,
    hero_url = EXCLUDED.hero_url,
    sort = EXCLUDED.sort,
    status = EXCLUDED.status,
    publish_at = EXCLUDED.publish_at,
    draft_of = EXCLUDED.draft_of,
    version_id = EXCLUDED.version_id,
    updated_at = now();

  UPDATE public.store_collections c
     SET status = 'archived'::public.store_entity_status, updated_at = now()
   WHERE c.status <> 'archived'::public.store_entity_status
     AND NOT EXISTS (
       SELECT 1 FROM jsonb_array_elements(COALESCE(_snap->'collections','[]'::jsonb)) e
        WHERE (e->>'id')::uuid = c.id
     );

  -- Restore homepage sections
  INSERT INTO public.store_homepage_sections
  SELECT * FROM jsonb_populate_recordset(NULL::public.store_homepage_sections, COALESCE(_snap->'sections','[]'::jsonb))
  ON CONFLICT (id) DO UPDATE SET
    kind = EXCLUDED.kind,
    title = EXCLUDED.title,
    payload = EXCLUDED.payload,
    sort = EXCLUDED.sort,
    status = EXCLUDED.status,
    publish_at = EXCLUDED.publish_at,
    draft_of = EXCLUDED.draft_of,
    version_id = EXCLUDED.version_id,
    updated_at = now();

  UPDATE public.store_homepage_sections s
     SET status = 'archived'::public.store_entity_status, updated_at = now()
   WHERE s.status <> 'archived'::public.store_entity_status
     AND NOT EXISTS (
       SELECT 1 FROM jsonb_array_elements(COALESCE(_snap->'sections','[]'::jsonb)) e
        WHERE (e->>'id')::uuid = s.id
     );

  -- Repoint the active deployment
  INSERT INTO public.store_deployment(id, active_version_id, updated_by, updated_at)
    VALUES (true, _version_id, _uid, now())
    ON CONFLICT (id) DO UPDATE
      SET active_version_id = EXCLUDED.active_version_id,
          updated_by = EXCLUDED.updated_by,
          updated_at = now();

  INSERT INTO public.store_audit_log(actor, action, entity, entity_id, before, after)
    VALUES (_uid, 'rollback', 'store_deployment', _version_id,
            jsonb_build_object('previous_version_id', _prev),
            jsonb_build_object('active_version_id', _version_id, 'restored', true, 'inventory_preserved', true, 'variant_set_checked', true));

  RETURN jsonb_build_object('ok', true, 'active_version_id', _version_id, 'restored', true, 'inventory_preserved', true, 'variant_set_checked', true);
END $$;

-- Explicit least-privilege revoke is required for every SECURITY DEFINER
-- replacement. Preflight rejects unexpected grants; postflight reasserts
-- only owner/service_role EXECUTE. Do NOT expose this RPC to client roles.
REVOKE ALL ON FUNCTION public.rollback_store_version(uuid)
  FROM PUBLIC, anon, authenticated;

-- Post-DDL ACL verification closes the READ COMMITTED race between the
-- preflight DO and CREATE OR REPLACE. The function definition replacement
-- holds a conflicting PostgreSQL DDL/catalog lock until COMMIT. If a grant
-- slipped into the previous snapshot, fail the transaction rather than
-- committing an unexpectedly callable SECURITY DEFINER function.
DO $spec037_a03_acl_after$
DECLARE p_oid oid;
BEGIN
  p_oid := pg_catalog.to_regprocedure('public.rollback_store_version(uuid)');
  IF p_oid IS NULL
    OR NOT pg_catalog.has_function_privilege('service_role',p_oid,'EXECUTE')
    OR pg_catalog.has_function_privilege('anon',p_oid,'EXECUTE')
    OR pg_catalog.has_function_privilege('authenticated',p_oid,'EXECUTE')
    OR EXISTS (
      SELECT 1 FROM pg_catalog.pg_proc f,
           LATERAL pg_catalog.aclexplode(COALESCE(
             f.proacl,pg_catalog.acldefault('f',f.proowner))) acl
      WHERE f.oid=p_oid AND acl.privilege_type='EXECUTE'
        AND acl.grantee<>f.proowner
        AND (acl.grantee=0
          OR pg_catalog.pg_get_userbyid(acl.grantee)<>'service_role')
    ) THEN
    RAISE EXCEPTION 'CATALOG_ROLLBACK_ACL_DRIFT_STOP';
  END IF;
END
$spec037_a03_acl_after$;

-- Preserve the existing owner/service-role EXECUTE ACL; never grant to browser
-- users or widen RLS. Verify on target with pg_proc.proacl after installation.
COMMENT ON FUNCTION public.rollback_store_version(uuid)
IS 'Spec037 A03: editorial rollback locks and reconciles variant IDs; never rewrites stock, reserved or shipping package attributes; mismatches fail closed.';

COMMIT;

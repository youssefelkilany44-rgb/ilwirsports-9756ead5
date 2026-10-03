-- 015 T013 — FR-A04: atomic publish / unpublish visibility + one-time repair.
--
-- Before this file, publish was a plain UPDATE that set `is_active` and
-- `status='published'` but not always `catalog_visible`, so a product could be
-- "published" and still invisible (or purchasable while invisible). The three
-- flags are now moved behind two SECURITY DEFINER RPCs that set/clear them in a
-- SINGLE statement, so they can never diverge:
--   publish_product_atomic(_product_id, _actor)   -> is_active=true, status='published', catalog_visible=true
--   unpublish_product_atomic(_product_id, _actor) -> is_active=false, status='draft', catalog_visible=false
--
-- Both are service_role only (the product authority calls them AFTER its own
-- staff gate), write one store_audit_log row, and return
-- {ok:true} | {ok:false, reasons:[...]} for a missing row — never an exception.
-- A repair backfills `catalog_visible=true` for rows already published but
-- invisible; the count is reported via RAISE NOTICE BEFORE the repair runs.
-- Archived/draft rows are never touched.
--
-- Forward-only, idempotent (CREATE OR REPLACE + a predicate that is a no-op on
-- the second run). Pinned search_path; no grants to PUBLIC/anon/authenticated.

BEGIN;

SET LOCAL lock_timeout = '5s';

-- 1) Repair: report the count of invisible-published rows, then fix exactly them.
--    The predicate requires status='published' AND is_active, so archived and
--    draft rows are excluded by construction.
DO $$
DECLARE
  _n bigint;
BEGIN
  SELECT count(*) INTO _n
    FROM public.products
   WHERE is_active = true
     AND status = 'published'
     AND catalog_visible IS DISTINCT FROM true;

  RAISE NOTICE 'publish_visibility repair: % invisible published row(s)', _n;

  UPDATE public.products
     SET catalog_visible = true
   WHERE is_active = true
     AND status = 'published'
     AND catalog_visible IS DISTINCT FROM true;
END $$;

-- 2) publish_product_atomic — the three flags move together, or not at all.
CREATE OR REPLACE FUNCTION public.publish_product_atomic(_product_id uuid, _actor uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  _row public.products;
BEGIN
  UPDATE public.products
     SET is_active = true,
         status = 'published',
         catalog_visible = true
   WHERE id = _product_id
  RETURNING * INTO _row;

  IF _row.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reasons', jsonb_build_array('product_not_found'));
  END IF;

  INSERT INTO public.store_audit_log (actor, action, entity, entity_id, after)
  VALUES (_actor, 'product.publish', 'products', _product_id,
          jsonb_build_object('is_active', true, 'status', 'published', 'catalog_visible', true));

  RETURN jsonb_build_object('ok', true, 'product_id', _product_id);
END $$;

REVOKE ALL ON FUNCTION public.publish_product_atomic(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.publish_product_atomic(uuid, uuid) TO service_role;

-- 3) unpublish_product_atomic — clears all three flags in one statement.
CREATE OR REPLACE FUNCTION public.unpublish_product_atomic(_product_id uuid, _actor uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  _row public.products;
BEGIN
  UPDATE public.products
     SET is_active = false,
         status = 'draft',
         catalog_visible = false
   WHERE id = _product_id
  RETURNING * INTO _row;

  IF _row.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reasons', jsonb_build_array('product_not_found'));
  END IF;

  INSERT INTO public.store_audit_log (actor, action, entity, entity_id, after)
  VALUES (_actor, 'product.unpublish', 'products', _product_id,
          jsonb_build_object('is_active', false, 'status', 'draft', 'catalog_visible', false));

  RETURN jsonb_build_object('ok', true, 'product_id', _product_id);
END $$;

REVOKE ALL ON FUNCTION public.unpublish_product_atomic(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.unpublish_product_atomic(uuid, uuid) TO service_role;

COMMIT;

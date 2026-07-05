-- ============ FIX 1: real rollback ============
CREATE OR REPLACE FUNCTION public.rollback_store_version(_version_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _uid uuid := auth.uid();
  _prev uuid;
  _snap jsonb;
  _prod_ids uuid[];
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.is_staff(_uid) THEN RAISE EXCEPTION 'Admin access required'; END IF;

  SELECT active_version_id INTO _prev FROM public.store_deployment WHERE id = true;
  SELECT snapshot INTO _snap FROM public.store_versions WHERE id = _version_id;
  IF _snap IS NULL THEN RAISE EXCEPTION 'Version snapshot missing'; END IF;

  SELECT COALESCE(array_agg((e->>'id')::uuid), ARRAY[]::uuid[])
    INTO _prod_ids
    FROM jsonb_array_elements(COALESCE(_snap->'products','[]'::jsonb)) e;

  -- Restore products from snapshot
  INSERT INTO public.products
  SELECT * FROM jsonb_populate_recordset(NULL::public.products, COALESCE(_snap->'products','[]'::jsonb))
  ON CONFLICT (id) DO UPDATE SET
    slug = EXCLUDED.slug,
    title = EXCLUDED.title,
    description = EXCLUDED.description,
    price_cents = EXCLUDED.price_cents,
    currency = EXCLUDED.currency,
    club_id = EXCLUDED.club_id,
    is_active = EXCLUDED.is_active,
    status = EXCLUDED.status,
    publish_at = EXCLUDED.publish_at,
    archived_at = EXCLUDED.archived_at,
    preorder = EXCLUDED.preorder,
    drop_at = EXCLUDED.drop_at,
    sort = EXCLUDED.sort,
    collection_id = EXCLUDED.collection_id,
    version_id = EXCLUDED.version_id,
    draft_of = EXCLUDED.draft_of,
    spin_frames = EXCLUDED.spin_frames,
    metadata = EXCLUDED.metadata,
    early_access_until = EXCLUDED.early_access_until,
    upsell_product_id = EXCLUDED.upsell_product_id,
    video_url = EXCLUDED.video_url,
    video_poster_url = EXCLUDED.video_poster_url,
    unlock_level = EXCLUDED.unlock_level,
    updated_at = now();

  -- Archive live products absent from the snapshot
  UPDATE public.products p
     SET is_active = false,
         status = 'archived'::store_entity_status,
         updated_at = now()
   WHERE p.is_active = true
     AND NOT (p.id = ANY(_prod_ids));

  -- Replace variants + images for restored products
  DELETE FROM public.product_variants WHERE product_id = ANY(_prod_ids);
  INSERT INTO public.product_variants
  SELECT * FROM jsonb_populate_recordset(NULL::public.product_variants, COALESCE(_snap->'variants','[]'::jsonb))
  WHERE (product_id) = ANY(_prod_ids);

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
     SET status = 'archived'::store_entity_status, updated_at = now()
   WHERE c.status <> 'archived'::store_entity_status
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
     SET status = 'archived'::store_entity_status, updated_at = now()
   WHERE s.status <> 'archived'::store_entity_status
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
            jsonb_build_object('active_version_id', _version_id, 'restored', true));

  RETURN jsonb_build_object('ok', true, 'active_version_id', _version_id, 'restored', true);
END $$;

-- ============ FIX 2: store_events table ============
CREATE TABLE IF NOT EXISTS public.store_events (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event        text NOT NULL,
  order_id     uuid NULL,
  user_id      uuid NULL,
  amount_cents integer NULL,
  currency     text NULL,
  mode         text NOT NULL DEFAULT 'live',
  version_id   uuid NULL,
  event_id     uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT store_events_event_id_key UNIQUE (event, event_id)
);

CREATE INDEX IF NOT EXISTS idx_store_events_event_created ON public.store_events(event, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_store_events_version ON public.store_events(version_id);
CREATE INDEX IF NOT EXISTS idx_store_events_order ON public.store_events(order_id);

GRANT SELECT ON public.store_events TO authenticated;
GRANT ALL    ON public.store_events TO service_role;

ALTER TABLE public.store_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff can read store_events" ON public.store_events;
CREATE POLICY "Staff can read store_events" ON public.store_events
  FOR SELECT TO authenticated
  USING (public.is_staff(auth.uid()));

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- Realtime: stream deployment + audit events
ALTER TABLE public.store_deployment REPLICA IDENTITY FULL;
ALTER TABLE public.store_versions REPLICA IDENTITY FULL;
DO $$ BEGIN
  PERFORM 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND tablename='store_deployment';
  IF NOT FOUND THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.store_deployment';
  END IF;
  PERFORM 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND tablename='store_versions';
  IF NOT FOUND THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.store_versions';
  END IF;
END $$;

-- Atomic deploy function
CREATE OR REPLACE FUNCTION public.deploy_store_live(_label text, _notes text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _uid uuid := auth.uid();
  _snapshot jsonb;
  _version_id uuid;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF NOT public.is_staff(_uid) THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  -- Auto-publish scheduled rows whose time has come
  UPDATE public.products
    SET status = 'published'
    WHERE status = 'scheduled' AND publish_at IS NOT NULL AND publish_at <= now();
  UPDATE public.store_collections
    SET status = 'published'
    WHERE status = 'scheduled' AND publish_at IS NOT NULL AND publish_at <= now();
  UPDATE public.store_homepage_sections
    SET status = 'published'
    WHERE status = 'scheduled' AND publish_at IS NOT NULL AND publish_at <= now();

  -- Promote pending drafts
  UPDATE public.products SET status = 'published' WHERE status = 'draft';
  UPDATE public.store_collections SET status = 'published' WHERE status = 'draft';
  UPDATE public.store_homepage_sections SET status = 'published' WHERE status = 'draft';

  -- Build snapshot of current published state
  SELECT jsonb_build_object(
    'products',    COALESCE((SELECT jsonb_agg(p) FROM public.products p WHERE p.status='published'), '[]'::jsonb),
    'variants',    COALESCE((SELECT jsonb_agg(v) FROM public.product_variants v), '[]'::jsonb),
    'images',      COALESCE((SELECT jsonb_agg(i) FROM public.product_images i), '[]'::jsonb),
    'collections', COALESCE((SELECT jsonb_agg(c) FROM public.store_collections c WHERE c.status='published'), '[]'::jsonb),
    'sections',    COALESCE((SELECT jsonb_agg(s) FROM public.store_homepage_sections s WHERE s.status='published'), '[]'::jsonb),
    'xp_rules',    COALESCE((SELECT jsonb_agg(x) FROM public.product_xp_rules x), '[]'::jsonb),
    'discounts',   COALESCE((SELECT jsonb_agg(d) FROM public.discount_codes d), '[]'::jsonb)
  ) INTO _snapshot;

  INSERT INTO public.store_versions(label, notes, snapshot, created_by)
    VALUES (_label, _notes, _snapshot, _uid)
    RETURNING id INTO _version_id;

  INSERT INTO public.store_deployment(id, active_version_id, updated_by, updated_at)
    VALUES (true, _version_id, _uid, now())
    ON CONFLICT (id) DO UPDATE
      SET active_version_id = EXCLUDED.active_version_id,
          updated_by = EXCLUDED.updated_by,
          updated_at = now();

  INSERT INTO public.store_audit_log(actor, action, entity, entity_id, after)
    VALUES (_uid, 'deploy', 'store_versions', _version_id,
            jsonb_build_object('label', _label, 'notes', _notes));

  RETURN jsonb_build_object('ok', true, 'version_id', _version_id);
END $$;

-- Rollback function with audit
CREATE OR REPLACE FUNCTION public.rollback_store_version(_version_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _uid uuid := auth.uid();
  _prev uuid;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.is_staff(_uid) THEN RAISE EXCEPTION 'Admin access required'; END IF;

  SELECT active_version_id INTO _prev FROM public.store_deployment WHERE id = true;

  INSERT INTO public.store_deployment(id, active_version_id, updated_by, updated_at)
    VALUES (true, _version_id, _uid, now())
    ON CONFLICT (id) DO UPDATE
      SET active_version_id = EXCLUDED.active_version_id,
          updated_by = EXCLUDED.updated_by,
          updated_at = now();

  INSERT INTO public.store_audit_log(actor, action, entity, entity_id, before, after)
    VALUES (_uid, 'rollback', 'store_deployment', _version_id,
            jsonb_build_object('previous_version_id', _prev),
            jsonb_build_object('active_version_id', _version_id));

  RETURN jsonb_build_object('ok', true, 'active_version_id', _version_id);
END $$;

-- Cron-driven scheduled publish processor (no auth required since SECURITY DEFINER + cron-only invocation)
CREATE OR REPLACE FUNCTION public.process_scheduled_store_publishes()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE _changed int := 0; _c int;
BEGIN
  UPDATE public.products
    SET status = 'published'
    WHERE status = 'scheduled' AND publish_at IS NOT NULL AND publish_at <= now();
  GET DIAGNOSTICS _c = ROW_COUNT; _changed := _changed + _c;

  UPDATE public.store_collections
    SET status = 'published'
    WHERE status = 'scheduled' AND publish_at IS NOT NULL AND publish_at <= now();
  GET DIAGNOSTICS _c = ROW_COUNT; _changed := _changed + _c;

  UPDATE public.store_homepage_sections
    SET status = 'published'
    WHERE status = 'scheduled' AND publish_at IS NOT NULL AND publish_at <= now();
  GET DIAGNOSTICS _c = ROW_COUNT; _changed := _changed + _c;

  IF _changed > 0 THEN
    INSERT INTO public.store_audit_log(actor, action, entity, entity_id, after)
      VALUES (NULL, 'scheduled_publish', 'cron', NULL,
              jsonb_build_object('rows_promoted', _changed, 'at', now()));
  END IF;
END $$;

-- Schedule the processor every 5 minutes (idempotent)
DO $$ BEGIN
  PERFORM cron.unschedule('process_scheduled_store_publishes');
EXCEPTION WHEN others THEN NULL; END $$;

SELECT cron.schedule(
  'process_scheduled_store_publishes',
  '*/5 * * * *',
  $$SELECT public.process_scheduled_store_publishes();$$
);

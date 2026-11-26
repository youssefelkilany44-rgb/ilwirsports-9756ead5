-- OmniCommerce Agent 04: consume existing atomic product publication audit events.
-- This does not create another catalog authority or publish/send anything.
BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE TABLE IF NOT EXISTS public.article_product_event_receipts (
  event_id uuid PRIMARY KEY,
  product_id uuid NOT NULL,
  consumed_at timestamptz NOT NULL DEFAULT now(),
  outcome text NOT NULL CHECK (outcome IN ('research_queued','research_already_exists','article_preserved','source_not_public'))
);
ALTER TABLE public.article_product_event_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.article_product_event_receipts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.article_product_event_receipts TO service_role;
CREATE OR REPLACE FUNCTION public.reconcile_article_product_events(p_limit integer DEFAULT 20)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  ev record;
  decision text;
  inserted integer;
  results jsonb := '[]'::jsonb;
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtextextended('ilwir.article.product.events.v1',0)) THEN
    RETURN jsonb_build_object('state','busy','receipts',results);
  END IF;
  FOR ev IN
    SELECT a.id, a.entity_id FROM public.store_audit_log a
    WHERE a.action='product.publish' AND a.entity='products' AND a.entity_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.article_product_event_receipts r WHERE r.event_id=a.id)
    ORDER BY a.created_at, a.id LIMIT greatest(1,least(coalesce(p_limit,20),50))
  LOOP
    -- Event payload is NOT a source of product facts. Read current catalog authority.
    IF NOT EXISTS (SELECT 1 FROM public.products p WHERE p.id=ev.entity_id
      AND p.status='published' AND p.is_active IS TRUE AND p.catalog_visible IS TRUE
      AND p.archived_at IS NULL AND p.draft_of IS NULL AND (p.early_access_until IS NULL OR p.early_access_until<=now()) AND lower(btrim(coalesce(p.slug,''))) NOT IN ('qa-free-dua-card','qa-ramadan-training-plan')) THEN
      decision := 'source_not_public';
    ELSIF EXISTS (SELECT 1 FROM public.articles a WHERE a.product_id=ev.entity_id) THEN
      decision := 'article_preserved';
    ELSE
      INSERT INTO public.article_agent_memory(topic_key,kind,state,source_ids,last_action,last_reason)
      VALUES ('product:'||ev.entity_id::text,'product','research',jsonb_build_array(ev.entity_id),
        'product_published','Reconciled committed catalog publication audit')
      ON CONFLICT (topic_key) DO NOTHING;
      GET DIAGNOSTICS inserted = ROW_COUNT;
      decision := CASE WHEN inserted=1 THEN 'research_queued' ELSE 'research_already_exists' END;
    END IF;
    INSERT INTO public.article_product_event_receipts(event_id,product_id,outcome)
    VALUES(ev.id,ev.entity_id,decision);
    results := results || jsonb_build_array(jsonb_build_object('event_id',ev.id,
      'product_id',ev.entity_id,'outcome',decision));
  END LOOP;
  RETURN jsonb_build_object('state','observed','receipts',results);
END;
$$;
REVOKE ALL ON FUNCTION public.reconcile_article_product_events(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_article_product_events(integer) TO service_role;
COMMIT;

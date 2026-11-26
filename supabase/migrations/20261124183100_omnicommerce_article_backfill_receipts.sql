-- Agent04: durable bounded backfill planning and committed CMS publication receipts.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE IF NOT EXISTS public.article_product_publication_receipts(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 article_id uuid NOT NULL, product_id uuid NOT NULL, article_slug text NOT NULL,
 canonical_url text NOT NULL, published_at timestamptz NOT NULL, recorded_at timestamptz NOT NULL DEFAULT now(),
 observed_product_updated_at timestamptz, prior_publication_event_id uuid, source_public_at_receipt boolean NOT NULL,
 evidence text NOT NULL DEFAULT 'cms_transition' CHECK(evidence='cms_transition'),
 UNIQUE(article_id,published_at)
);
ALTER TABLE public.article_product_publication_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.article_product_publication_receipts FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.article_product_publication_receipts TO service_role;
CREATE OR REPLACE FUNCTION public.omni_record_product_article_publication()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE source_time timestamptz; source_event uuid; source_public boolean;
BEGIN
 IF NEW.status IS DISTINCT FROM 'published' OR NEW.product_id IS NULL OR NEW.published_at IS NULL
  OR NEW.metadata->'auto' IS DISTINCT FROM 'true'::jsonb OR NEW.metadata->>'article_agent' IS DISTINCT FROM 'product'
  OR NEW.metadata->'manual_lock'='true'::jsonb OR NEW.metadata->'indexable' IS DISTINCT FROM 'true'::jsonb
  OR NEW.slug IS NULL OR NEW.slug !~ '^[a-z0-9][a-z0-9-]*$' THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND OLD.status='published' AND OLD.published_at IS NOT DISTINCT FROM NEW.published_at THEN RETURN NEW; END IF;
 -- A receipt represents an observed CMS transition, not an HTTP probe or indexing guarantee.
 SELECT updated_at,(status='published' AND is_active IS TRUE AND catalog_visible IS TRUE AND archived_at IS NULL) INTO source_time,source_public FROM public.products WHERE id=NEW.product_id;
 SELECT id INTO source_event FROM public.store_audit_log WHERE entity_id=NEW.product_id AND entity='products'
  AND action='product.publish' AND created_at<=NEW.published_at ORDER BY created_at DESC,id DESC LIMIT 1;
 INSERT INTO public.article_product_publication_receipts(article_id,product_id,article_slug,canonical_url,published_at,observed_product_updated_at,prior_publication_event_id,source_public_at_receipt)
  VALUES(NEW.id,NEW.product_id,NEW.slug,'https://ilwirsports.app/blog/'||NEW.slug,NEW.published_at,source_time,source_event,coalesce(source_public,false))
  ON CONFLICT(article_id,published_at) DO NOTHING;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.omni_record_product_article_publication() FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER IF EXISTS omni_product_article_publication_receipt ON public.articles;
CREATE TRIGGER omni_product_article_publication_receipt AFTER INSERT OR UPDATE OF status,published_at ON public.articles
 FOR EACH ROW EXECUTE FUNCTION public.omni_record_product_article_publication();

-- Version fence for automatic publication only. Manual/legacy content is not
-- changed or gated by this trigger. Product authority supplies the row version.
CREATE OR REPLACE FUNCTION public.omni_guard_product_article_publication()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE p record;
BEGIN
 IF NEW.status IS DISTINCT FROM 'published' OR NEW.product_id IS NULL
  OR NEW.metadata->'auto' IS DISTINCT FROM 'true'::jsonb
  OR NEW.metadata->>'article_agent' IS DISTINCT FROM 'product'
  OR NEW.metadata->>'autopilot_status' IS DISTINCT FROM 'published'
  OR NEW.metadata->'manual_lock'='true'::jsonb
  OR NEW.metadata->>'product_source_updated_at' IS NULL THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND OLD.status='published' AND OLD.published_at IS NOT DISTINCT FROM NEW.published_at THEN RETURN NEW; END IF;
 SELECT updated_at,status,is_active,catalog_visible,archived_at INTO p
  FROM public.products WHERE id=NEW.product_id FOR SHARE;
 IF NOT FOUND OR p.status IS DISTINCT FROM 'published' OR p.is_active IS DISTINCT FROM true
  OR p.catalog_visible IS DISTINCT FROM true OR p.archived_at IS NOT NULL
  OR p.updated_at IS DISTINCT FROM (NEW.metadata->>'product_source_updated_at')::timestamptz THEN
  RAISE EXCEPTION 'article_product_source_changed';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.omni_guard_product_article_publication() FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER IF EXISTS omni_guard_product_article_publication ON public.articles;
CREATE TRIGGER omni_guard_product_article_publication BEFORE INSERT OR UPDATE OF status,published_at ON public.articles
 FOR EACH ROW EXECUTE FUNCTION public.omni_guard_product_article_publication();

-- Return source identities, not generated claims. Current TS quality gates remain authoritative.
CREATE OR REPLACE FUNCTION public.omni_article_backfill_candidates(p_limit integer DEFAULT 20)
RETURNS TABLE(product_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT p.id FROM public.products p
 LEFT JOIN public.article_agent_memory m ON m.topic_key='product:'||p.id
 WHERE p.status='published' AND p.is_active IS TRUE AND p.catalog_visible IS TRUE AND p.archived_at IS NULL AND p.draft_of IS NULL AND (p.early_access_until IS NULL OR p.early_access_until<=now()) AND lower(btrim(coalesce(p.slug,''))) NOT IN ('qa-free-dua-card','qa-ramadan-training-plan')
  AND length(trim(coalesce(p.description,'')))>=150 AND length(trim(coalesce(p.title,'')))>0
  AND p.slug ~ '^[a-zA-Z0-9][a-zA-Z0-9-]*$'
  AND NOT EXISTS(SELECT 1 FROM public.articles a WHERE a.product_id=p.id)
  AND (m.next_review_at IS NULL OR m.next_review_at<=now())
  AND (EXISTS(SELECT 1 FROM public.product_images i WHERE i.product_id=p.id AND i.url ~* '^https://[^ /]+/[^ ]+\.(png|jpe?g|webp|avif)([?#]|$)' AND i.url !~* '/(icon-[0-9]+|favicon|logo)(\.[a-z0-9]+)?([?#]|$)')
   OR (p.thumb_url ~* '^https://[^ /]+/[^ ]+\.(png|jpe?g|webp|avif)([?#]|$)' AND p.thumb_url !~* '/(icon-[0-9]+|favicon|logo)(\.[a-z0-9]+)?([?#]|$)')
   OR (p.primary_media ~* '^https://[^ /]+/[^ ]+\.(png|jpe?g|webp|avif)([?#]|$)' AND p.primary_media !~* '/(icon-[0-9]+|favicon|logo)(\.[a-z0-9]+)?([?#]|$)'))
 ORDER BY CASE WHEN m.last_action='owner_priority' THEN 0 WHEN m.last_action='product_published' THEN 1 ELSE 2 END,
  coalesce(m.checked_at,p.updated_at) ASC NULLS FIRST,p.id
 LIMIT greatest(1,least(coalesce(p_limit,20),40))
$$;
REVOKE ALL ON FUNCTION public.omni_article_backfill_candidates(integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omni_article_backfill_candidates(integer) TO service_role;
COMMIT;

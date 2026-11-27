-- Pending exclusive version after Agent02 producer and Agent04 canonical consumer.
BEGIN;
SET LOCAL lock_timeout='5s';
ALTER TABLE public.article_product_publication_receipts
 ADD COLUMN origin_event_id uuid,
 ADD COLUMN product_revision bigint,
 ADD COLUMN media_revision bigint,
 ADD COLUMN source_fingerprint text;
-- Acquire the producer's exact locks. Read the same approved gallery projection
-- used by the existing product authoring service; no generated product likeness.
CREATE FUNCTION public.omni_article_source_binding(p_product_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE p public.products; pr bigint; mr bigint; origin uuid; gallery jsonb; variants jsonb; sig text;
BEGIN
 SELECT * INTO p FROM public.products WHERE id=p_product_id FOR SHARE NOWAIT;
 IF NOT FOUND OR p.status::text<>'published' OR p.is_active IS DISTINCT FROM true
  OR p.catalog_visible IS DISTINCT FROM true OR p.archived_at IS NOT NULL OR p.draft_of IS NOT NULL
  OR (p.early_access_until IS NOT NULL AND p.early_access_until>now()) OR lower(btrim(coalesce(p.slug,''))) IN ('qa-free-dua-card','qa-ramadan-training-plan') THEN RETURN NULL; END IF;
 IF NOT pg_try_advisory_xact_lock(hashtextextended('ilwir.omni.v1:product:'||p_product_id,0))
  OR NOT pg_try_advisory_xact_lock(hashtextextended('ilwir.omni.v1:product_media:'||p_product_id,0))
 THEN RAISE EXCEPTION 'article_source_busy'; END IF;
 SELECT coalesce(max(aggregate_revision),0) INTO pr FROM public.store_omni_events_v1
 WHERE aggregate_kind='product' AND aggregate_id=p_product_id;
 SELECT coalesce(max(aggregate_revision),0) INTO mr FROM public.store_omni_events_v1
 WHERE aggregate_kind='product_media' AND aggregate_id=p_product_id;
 -- An eligible canonical event must have been durably consumed. Historical
 -- catalog rows with no producer event use the explicitly non-event backfill path.
 IF EXISTS(SELECT 1 FROM public.store_omni_events_v1 e
  WHERE e.aggregate_id=p_product_id AND ((e.aggregate_kind='product' AND e.aggregate_revision=pr)
  OR (e.aggregate_kind='product_media' AND e.aggregate_revision=mr))
  AND NOT EXISTS(SELECT 1 FROM public.omni_growth_event_deliveries d WHERE d.event_id=e.event_id AND d.state='completed'))
 THEN RETURN NULL; END IF;
 SELECT e.event_id INTO origin FROM public.store_omni_events_v1 e
 JOIN public.omni_growth_event_deliveries d ON d.event_id=e.event_id AND d.state='completed'
 WHERE e.aggregate_id=p_product_id AND e.event_type IN ('product.published','product.updated','price.changed')
  AND ((e.aggregate_kind='product' AND e.aggregate_revision=pr) OR (e.aggregate_kind='product_media' AND e.aggregate_revision=mr))
 ORDER BY e.occurred_at DESC,e.event_id LIMIT 1;
 IF (pr>0 OR mr>0) AND origin IS NULL THEN RETURN NULL; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_array(i.url,i.position) ORDER BY i.position,i.url),'[]') INTO gallery
 FROM public.product_images i WHERE i.product_id=p_product_id;
 SELECT coalesce(jsonb_agg(jsonb_build_array(v.size,k.title) ORDER BY v.id),'[]') INTO variants
 FROM public.product_variants v LEFT JOIN public.product_packages k ON k.id=v.package_id AND k.product_id=p_product_id WHERE v.product_id=p_product_id;
 sig=encode(sha256(convert_to(jsonb_build_array(p.id,p.updated_at,p.title,p.slug,p.description,p.price_cents,p.currency,p.thumb_url,p.primary_media,gallery,variants)::text,'UTF8')),'hex');
 RETURN jsonb_build_object('product_id',p_product_id,'product_revision',pr::text,'media_revision',mr::text,
  'origin_event_id',origin,'fingerprint',sig,'source_kind',CASE WHEN origin IS NULL THEN 'catalog_backfill' ELSE 'canonical_event' END);
END $$;
REVOKE ALL ON FUNCTION public.omni_article_source_binding(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omni_article_source_binding(uuid) TO service_role;

CREATE FUNCTION public.omni_article_bound_publication_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE binding jsonb; current_binding jsonb; hero_ok boolean;
BEGIN
 IF NEW.product_id IS NULL OR NEW.metadata->'auto' IS DISTINCT FROM 'true'::jsonb
  OR NEW.metadata->>'article_agent' IS DISTINCT FROM 'product' OR NEW.metadata->'manual_lock'='true'::jsonb
  OR NEW.metadata->'source_binding_required' IS DISTINCT FROM 'true'::jsonb THEN RETURN NEW; END IF;
 IF TG_OP='INSERT' THEN
  IF NOT pg_try_advisory_xact_lock(hashtextextended('ilwir.article.product.draft:'||NEW.product_id,0)) THEN RAISE EXCEPTION 'article_source_busy'; END IF;
  IF EXISTS(SELECT 1 FROM public.articles a WHERE a.product_id=NEW.product_id) THEN RAISE EXCEPTION 'article_product_duplicate'; END IF;
 END IF;
 IF NEW.status::text<>'published' OR NEW.metadata->>'autopilot_status' IS DISTINCT FROM 'published' THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND OLD.status::text='published' AND OLD.published_at IS NOT DISTINCT FROM NEW.published_at THEN RETURN NEW; END IF;
 binding=NEW.metadata->'source_binding';
 current_binding=public.omni_article_source_binding(NEW.product_id);
 IF current_binding IS NULL OR binding IS DISTINCT FROM current_binding THEN RAISE EXCEPTION 'article_bound_source_changed'; END IF;
 SELECT EXISTS(SELECT 1 FROM public.products p WHERE p.id=NEW.product_id AND (NEW.hero_url=p.thumb_url OR NEW.hero_url=p.primary_media
  OR EXISTS(SELECT 1 FROM public.product_images i WHERE i.product_id=p.id AND i.url=NEW.hero_url))) INTO hero_ok;
 IF NOT hero_ok OR NEW.hero_url IS NULL THEN RAISE EXCEPTION 'article_bound_hero_changed'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.omni_article_bound_publication_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER omni_article_bound_publication_guard BEFORE INSERT OR UPDATE OF status,published_at ON public.articles
 FOR EACH ROW EXECUTE FUNCTION public.omni_article_bound_publication_guard();
CREATE FUNCTION public.omni_article_bound_receipt()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE b jsonb;
BEGIN
 IF NEW.status::text<>'published' OR NEW.metadata->'source_binding_required' IS DISTINCT FROM 'true'::jsonb
 OR NEW.metadata->'auto' IS DISTINCT FROM 'true'::jsonb OR NEW.metadata->>'article_agent' IS DISTINCT FROM 'product'
 OR NEW.metadata->'manual_lock'='true'::jsonb OR NEW.metadata->>'autopilot_status' IS DISTINCT FROM 'published' THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND OLD.status::text='published' AND OLD.published_at IS NOT DISTINCT FROM NEW.published_at THEN RETURN NEW; END IF;
 b=NEW.metadata->'source_binding';
 UPDATE public.article_product_publication_receipts SET origin_event_id=(b->>'origin_event_id')::uuid,
  product_revision=(b->>'product_revision')::bigint,media_revision=(b->>'media_revision')::bigint,source_fingerprint=b->>'fingerprint'
 WHERE article_id=NEW.id AND published_at=NEW.published_at;
 IF NOT FOUND THEN RAISE EXCEPTION 'article_bound_cms_receipt_missing'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.omni_article_bound_receipt() FROM PUBLIC,anon,authenticated,service_role;
-- AFTER trigger order is lexical: existing omni_product_article_publication_receipt runs first.
CREATE TRIGGER zz_omni_article_bound_receipt AFTER INSERT OR UPDATE OF status,published_at ON public.articles
 FOR EACH ROW EXECUTE FUNCTION public.omni_article_bound_receipt();
ALTER TABLE public.article_product_publication_receipts
 ADD COLUMN public_probe_attempts integer NOT NULL DEFAULT 0 CHECK(public_probe_attempts BETWEEN 0 AND 5),
 ADD COLUMN public_probe_due_at timestamptz NOT NULL DEFAULT now(),
 ADD COLUMN public_probe_observed_at timestamptz,
 ADD COLUMN public_probe_evidence jsonb;
CREATE FUNCTION public.omni_article_next_public_probe()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE r record;
BEGIN
 SELECT x.id,a.slug,a.title,x.public_probe_attempts INTO r FROM public.article_product_publication_receipts x
 JOIN public.articles a ON a.id=x.article_id AND a.published_at=x.published_at AND a.status='published' AND a.slug=x.article_slug
 WHERE x.source_fingerprint IS NOT NULL AND x.public_probe_attempts<5 AND x.public_probe_due_at<=now()
 AND coalesce(x.public_probe_evidence->>'verified','false')<>'true'
 ORDER BY x.public_probe_due_at,x.id LIMIT 1 FOR UPDATE OF x SKIP LOCKED;
 IF NOT FOUND THEN RETURN NULL; END IF;
 UPDATE public.article_product_publication_receipts SET public_probe_attempts=public_probe_attempts+1,public_probe_due_at=now()+interval '1 hour' WHERE id=r.id;
 RETURN jsonb_build_object('id',r.id,'slug',r.slug,'title',r.title,'attempt',r.public_probe_attempts+1);
END $$;
CREATE FUNCTION public.omni_article_record_public_probe(p_id uuid,p_attempt integer,p_evidence jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE r record;
BEGIN
 IF jsonb_typeof(p_evidence) IS DISTINCT FROM 'object' OR length(p_evidence::text)>4000
 OR jsonb_typeof(p_evidence->'verified') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'invalid_public_probe'; END IF;
 UPDATE public.article_product_publication_receipts x SET public_probe_evidence=p_evidence,public_probe_observed_at=now()
 FROM public.articles a WHERE x.id=p_id AND x.public_probe_attempts=p_attempt AND x.public_probe_due_at>now()
 AND (x.public_probe_observed_at IS NULL OR x.public_probe_observed_at<x.public_probe_due_at-interval '1 hour')
 AND a.id=x.article_id AND a.status='published' AND a.published_at=x.published_at AND a.slug=x.article_slug
 AND p_evidence->>'url'=x.canonical_url RETURNING x.id,x.public_probe_attempts,x.public_probe_evidence INTO r;
 IF NOT FOUND THEN RAISE EXCEPTION 'public_probe_stale_or_duplicate'; END IF;
 RETURN to_jsonb(r);
END $$;
REVOKE ALL ON FUNCTION public.omni_article_next_public_probe(),public.omni_article_record_public_probe(uuid,integer,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omni_article_next_public_probe(),public.omni_article_record_public_probe(uuid,integer,jsonb) TO service_role;
COMMIT;

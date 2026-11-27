-- Forward-only candidate; native rehearsal and exact migration history required before production.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='30s';
CREATE TABLE public.store_product_media_slots(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
 slot_key text NOT NULL,
 variant_id uuid REFERENCES public.product_variants(id) ON DELETE CASCADE,
 asset_id uuid REFERENCES public.store_media_assets(id) ON DELETE RESTRICT,
 gallery_image_id uuid REFERENCES public.product_images(id) ON DELETE RESTRICT,
 asset_path text,
 version integer NOT NULL CHECK(version>0),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(product_id,slot_key),
 CHECK((variant_id IS NULL AND slot_key IN ('search','primary','video_thumbnail','hover','related','cart','digital_cover','social')) OR (variant_id IS NOT NULL AND slot_key='variant:'||variant_id::text)),
 CHECK(NOT (asset_id IS NOT NULL AND gallery_image_id IS NOT NULL)),
 CHECK((asset_id IS NULL)=(asset_path IS NULL))
);
CREATE TABLE public.store_product_media_slot_receipts(
 request_id uuid PRIMARY KEY,
 actor uuid NOT NULL,
 product_id uuid NOT NULL,
 request jsonb NOT NULL,
 result jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.store_product_media_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_product_media_slot_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_product_media_slots,public.store_product_media_slot_receipts FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.store_product_media_slots,public.store_product_media_slot_receipts TO service_role;
-- Public projection follows the existing published catalogue and variant/gallery views.
CREATE VIEW public.store_public_product_media_slots WITH (security_barrier=true) AS
 SELECT s.product_id,s.slot_key,s.variant_id,s.asset_id,s.gallery_image_id,
 a.path AS asset_path,g.url AS gallery_url,coalesce(nullif(a.alt,''),g.alt) AS alt,s.version
 FROM public.store_product_media_slots s
 JOIN public.store_public_products p ON p.id=s.product_id
 LEFT JOIN public.store_media_assets a ON a.id=s.asset_id AND a.path=s.asset_path
 LEFT JOIN public.store_public_product_images g ON g.id=s.gallery_image_id AND g.product_id=s.product_id
 LEFT JOIN public.store_public_product_variants v ON v.id=s.variant_id AND v.product_id=s.product_id
 WHERE lower(btrim(coalesce(p.slug,''))) NOT IN ('qa-free-dua-card','qa-ramadan-training-plan')
 AND (s.variant_id IS NULL OR v.id IS NOT NULL)
 AND (a.id IS NOT NULL OR g.id IS NOT NULL);
REVOKE ALL ON public.store_public_product_media_slots FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.store_public_product_media_slots TO anon,authenticated,service_role;
CREATE FUNCTION public.mutate_store_product_media_slot(p_actor uuid,p_product uuid,p_slot text,p_variant uuid,p_expected integer,p_request uuid,p_asset uuid,p_gallery uuid,p_source text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='4s' AS $$
DECLARE prior public.store_product_media_slot_receipts%ROWTYPE; current_slot public.store_product_media_slots%ROWTYPE; a public.store_media_assets%ROWTYPE;
 req jsonb; result jsonb; next_version integer; found_product uuid;
BEGIN
 IF NOT (coalesce(public.has_role(p_actor,'admin'::public.app_role),false) OR coalesce(public.has_role(p_actor,'super_admin'::public.app_role),false) OR coalesce(public.has_role(p_actor,'store_manager'::public.app_role),false)) THEN RAISE EXCEPTION 'media_slot_forbidden'; END IF;
 IF p_actor IS NULL OR p_product IS NULL OR p_request IS NULL OR p_expected IS NULL OR p_expected<0 OR p_expected>=2147483647 OR p_slot IS NULL OR length(p_source)>2048 OR (p_asset IS NOT NULL AND p_gallery IS NOT NULL) OR
 NOT ((p_variant IS NULL AND p_slot IN ('search','primary','video_thumbnail','hover','related','cart','digital_cover','social')) OR (p_variant IS NOT NULL AND p_slot='variant:'||p_variant::text)) THEN RAISE EXCEPTION 'media_slot_invalid'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_request::text, 873512));
 req:=jsonb_build_object('product',p_product,'slot',p_slot,'variant',p_variant,'expected',p_expected,'asset',p_asset,'gallery',p_gallery,'source',p_source);
 SELECT * INTO prior FROM public.store_product_media_slot_receipts WHERE request_id=p_request;
 IF FOUND THEN
  IF prior.actor IS DISTINCT FROM p_actor OR prior.request IS DISTINCT FROM req THEN RAISE EXCEPTION 'media_slot_request_conflict'; END IF;
  RETURN prior.result;
 END IF;
 SELECT id INTO found_product FROM public.products WHERE id=p_product AND status<>'archived' AND archived_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'media_slot_product_unavailable'; END IF;
 SELECT * INTO prior FROM public.store_product_media_slot_receipts WHERE request_id=p_request;
 IF FOUND THEN
  IF prior.actor IS DISTINCT FROM p_actor OR prior.request IS DISTINCT FROM req THEN RAISE EXCEPTION 'media_slot_request_conflict'; END IF;
  RETURN prior.result;
 END IF;
 IF p_variant IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.product_variants WHERE id=p_variant AND product_id=p_product FOR SHARE) THEN RAISE EXCEPTION 'media_slot_variant_mismatch'; END IF;
 IF p_gallery IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.product_images WHERE id=p_gallery AND product_id=p_product AND url=p_source FOR SHARE) THEN RAISE EXCEPTION 'media_slot_gallery_mismatch'; END IF;
 IF p_asset IS NOT NULL THEN
  SELECT * INTO a FROM public.store_media_assets WHERE id=p_asset FOR SHARE;
  IF NOT FOUND OR a.archived OR a.sha256 IS DISTINCT FROM p_source OR a.mime NOT IN ('image/jpeg','image/png','image/webp','image/gif') OR a.path !~ '^library/[a-f0-9]{64}[.](jpg|png|webp|gif)$' THEN RAISE EXCEPTION 'media_slot_asset_unavailable'; END IF;
 END IF;
 IF p_asset IS NULL AND p_gallery IS NULL AND p_source IS NOT NULL THEN RAISE EXCEPTION 'media_slot_invalid'; END IF;
 SELECT * INTO current_slot FROM public.store_product_media_slots WHERE product_id=p_product AND slot_key=p_slot FOR UPDATE;
 IF coalesce(current_slot.version,0)<>p_expected THEN RAISE EXCEPTION 'media_slot_stale'; END IF;
 next_version:=p_expected+1;
 INSERT INTO public.store_product_media_slots(product_id,slot_key,variant_id,asset_id,gallery_image_id,asset_path,version)
 VALUES(p_product,p_slot,p_variant,p_asset,p_gallery,a.path,next_version)
 ON CONFLICT(product_id,slot_key) DO UPDATE SET asset_id=excluded.asset_id,gallery_image_id=excluded.gallery_image_id,asset_path=excluded.asset_path,version=excluded.version,updated_at=clock_timestamp()
 RETURNING * INTO current_slot;
 result:=jsonb_build_object('requestId',p_request,'slot',to_jsonb(current_slot));
 INSERT INTO public.store_product_media_slot_receipts(request_id,actor,product_id,request,result) VALUES(p_request,p_actor,p_product,req,result);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.mutate_store_product_media_slot(uuid,uuid,text,uuid,integer,uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.mutate_store_product_media_slot(uuid,uuid,text,uuid,integer,uuid,uuid,uuid,text) TO service_role;
-- Preserve new source references in the known-source index, including retained receipts.
INSERT INTO public.store_media_reference_sources(source,id_column,revision_column,fields) VALUES
 ('store_product_media_slots','id',NULL,ARRAY['asset_path']),
 ('store_product_media_slot_receipts','request_id',NULL,ARRAY['result']);
CREATE TRIGGER store_media_capture_ref AFTER INSERT OR UPDATE OR DELETE ON public.store_product_media_slots FOR EACH ROW EXECUTE FUNCTION public.capture_store_media_reference_row();
CREATE TRIGGER store_media_reset_ref AFTER TRUNCATE ON public.store_product_media_slots FOR EACH STATEMENT EXECUTE FUNCTION public.reset_store_media_reference_source();
CREATE TRIGGER store_media_capture_ref AFTER INSERT OR UPDATE OR DELETE ON public.store_product_media_slot_receipts FOR EACH ROW EXECUTE FUNCTION public.capture_store_media_reference_row();
CREATE TRIGGER store_media_reset_ref AFTER TRUNCATE ON public.store_product_media_slot_receipts FOR EACH STATEMENT EXECUTE FUNCTION public.reset_store_media_reference_source();

COMMIT;

-- Forward-only SOURCE CANDIDATE. Agent05 reserves the migration version and applies.
-- Requires media-library plus media-lineage (proposed/reserved 20261124223750).
-- No arbitrary glTF support: only server-decoded ilwir-glb-static-v1 receipts.
SET lock_timeout='4s';
SET statement_timeout='30s';
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='store_media_uploads' AND column_name='origin_kind')
 OR NOT EXISTS(SELECT 1 FROM pg_catalog.pg_trigger WHERE tgrelid='public.store_media_uploads'::regclass AND tgname='store_media_upload_identity' AND tgenabled='O')
 OR NOT EXISTS(SELECT 1 FROM pg_catalog.pg_trigger WHERE tgrelid='public.store_media_assets'::regclass AND tgname='store_media_asset_identity' AND tgenabled='O')
 THEN RAISE EXCEPTION 'media_lineage_dependency_missing'; END IF;
 IF NOT EXISTS(SELECT 1 FROM storage.buckets WHERE id='store-media-staging' AND NOT public)
 OR NOT EXISTS(SELECT 1 FROM storage.buckets WHERE id='store-assets' AND public)
 THEN RAISE EXCEPTION 'media_bucket_policy_missing'; END IF;
END $$;

-- This verifies the receipt shape and budgets. The application verifies bytes,
-- SHA-256, every geometry reference and real raster decode before calling v2.
CREATE FUNCTION public.valid_store_glb_inspection_v1(p jsonb,p_sha text,p_bytes integer)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE s jsonb; b jsonb; item record; value numeric; i integer; lo numeric; hi numeric;
BEGIN
 IF p IS NULL OR p_sha IS NULL OR p_bytes IS NULL OR p_sha !~ '^[a-f0-9]{64}$' OR p_bytes NOT BETWEEN 28 AND 20971520
 OR jsonb_typeof(p)<>'object' OR octet_length(p::text)>4096
 OR NOT(p ?& ARRAY['profile','sha256','mime','bytes','summary'])
 OR (p-ARRAY['profile','sha256','mime','bytes','summary'])<>'{}'::jsonb
 OR p->>'profile' IS DISTINCT FROM 'ilwir-glb-static-v1'
 OR jsonb_typeof(p->'sha256') IS DISTINCT FROM 'string'
 OR p->>'sha256' IS DISTINCT FROM p_sha OR p->>'mime' IS DISTINCT FROM 'model/gltf-binary'
 OR jsonb_typeof(p->'bytes') IS DISTINCT FROM 'number' OR (p->>'bytes')::numeric IS DISTINCT FROM p_bytes::numeric
 THEN RETURN false; END IF;
 s:=p->'summary';
 IF jsonb_typeof(s) IS DISTINCT FROM 'object'
 OR NOT(s ?& ARRAY['policyVersion','nodeCount','meshCount','primitiveCount','vertexCount','triangleCount','materialCount','textureCount','texturePixels','geometryBytes','worldBounds'])
 OR (s-ARRAY['policyVersion','nodeCount','meshCount','primitiveCount','vertexCount','triangleCount','materialCount','textureCount','texturePixels','geometryBytes','worldBounds'])<>'{}'::jsonb
 THEN RETURN false; END IF;
 FOR item IN SELECT * FROM (VALUES
  ('policyVersion',1,1),('nodeCount',1,128),('meshCount',1,64),('primitiveCount',1,64),
  ('vertexCount',3,600000),('triangleCount',1,200000),('materialCount',0,32),
  ('textureCount',0,4),('texturePixels',0,4000000),('geometryBytes',1,16777216)
 ) AS limits(key,minimum,maximum) LOOP
  IF jsonb_typeof(s->item.key) IS DISTINCT FROM 'number' THEN RETURN false; END IF;
  value:=(s->>item.key)::numeric;
  IF value<item.minimum OR value>item.maximum OR trunc(value)<>value THEN RETURN false; END IF;
 END LOOP;
 IF (s->>'textureCount')::integer>0 AND (s->>'texturePixels')::integer=0 THEN RETURN false; END IF;
 b:=s->'worldBounds';
 IF jsonb_typeof(b) IS DISTINCT FROM 'object' OR NOT(b ?& ARRAY['min','max'])
 OR (b-ARRAY['min','max'])<>'{}'::jsonb
 OR jsonb_typeof(b->'min') IS DISTINCT FROM 'array' OR jsonb_typeof(b->'max') IS DISTINCT FROM 'array'
 THEN RETURN false; END IF;
 IF jsonb_array_length(b->'min')<>3 OR jsonb_array_length(b->'max')<>3 THEN RETURN false; END IF;
 FOR i IN 0..2 LOOP
  IF jsonb_typeof(b->'min'->i) IS DISTINCT FROM 'number' OR jsonb_typeof(b->'max'->i) IS DISTINCT FROM 'number' THEN RETURN false; END IF;
  lo:=(b->'min'->>i)::numeric; hi:=(b->'max'->>i)::numeric;
  IF lo < -1000000 OR hi > 1000000 OR lo > hi THEN RETURN false; END IF;
 END LOOP;
 RETURN true;
EXCEPTION WHEN OTHERS THEN RETURN false;
END $$;
REVOKE ALL ON FUNCTION public.valid_store_glb_inspection_v1(jsonb,text,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.valid_store_glb_inspection_v1(jsonb,text,integer) TO service_role;

ALTER TABLE public.store_media_assets ADD COLUMN inspection jsonb;
ALTER TABLE public.store_media_assets DROP CONSTRAINT store_media_assets_path_check;
ALTER TABLE public.store_media_assets ADD CONSTRAINT store_media_assets_path_v2_check
 CHECK(path ~ '^library/[0-9a-f]{64}\.(jpg|png|webp|gif|mp4|webm|pdf|glb)$');
ALTER TABLE public.store_media_assets DROP CONSTRAINT store_media_assets_mime_check;
ALTER TABLE public.store_media_assets ADD CONSTRAINT store_media_assets_mime_v2_check
 CHECK(mime IN ('image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','application/pdf','model/gltf-binary'));
ALTER TABLE public.store_media_uploads DROP CONSTRAINT store_media_uploads_mime_check;
ALTER TABLE public.store_media_uploads ADD CONSTRAINT store_media_uploads_mime_v2_check
 CHECK(mime IN ('image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','application/pdf','model/gltf-binary'));
ALTER TABLE public.store_media_assets ADD CONSTRAINT store_media_glb_inspection_check CHECK(
 CASE WHEN mime='model/gltf-binary' THEN public.valid_store_glb_inspection_v1(inspection,sha256,bytes)
 ELSE inspection IS NULL END
);
CREATE FUNCTION public.guard_store_media_inspection_v1() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.mime='model/gltf-binary' AND current_user='service_role' THEN RAISE EXCEPTION 'media_model_receipt_requires_authority'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.inspection IS DISTINCT FROM NEW.inspection THEN RAISE EXCEPTION 'media_inspection_immutable'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_store_media_inspection_v1() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER store_media_inspection_identity BEFORE INSERT OR UPDATE ON public.store_media_assets
 FOR EACH ROW EXECUTE FUNCTION public.guard_store_media_inspection_v1();

CREATE FUNCTION public.finish_store_media_upload_v2(p_actor uuid,p_job uuid,p_lease uuid,p_sha text,p_path text,p_inspection jsonb)
RETURNS public.store_media_assets LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='4s' AS $$
DECLARE j public.store_media_uploads%ROWTYPE; a public.store_media_assets%ROWTYPE;
BEGIN
 IF NOT (coalesce(public.has_role(p_actor,'admin'::public.app_role),false) OR coalesce(public.has_role(p_actor,'super_admin'::public.app_role),false) OR coalesce(public.has_role(p_actor,'store_manager'::public.app_role),false)) THEN RAISE EXCEPTION 'media_forbidden'; END IF;
 SELECT * INTO j FROM public.store_media_uploads WHERE id=p_job AND actor=p_actor FOR UPDATE;
 IF NOT FOUND OR j.state<>'processing' OR j.lease IS DISTINCT FROM p_lease OR j.lease_until<=now() OR j.expires_at<=now() THEN RAISE EXCEPTION 'media_lease_lost'; END IF;
 IF j.mime IS DISTINCT FROM 'model/gltf-binary' OR j.origin_kind IS DISTINCT FROM 'upload'
 OR p_sha IS NULL OR p_path IS DISTINCT FROM ('library/'||p_sha||'.glb')
 OR NOT public.valid_store_glb_inspection_v1(p_inspection,p_sha,j.bytes)
 THEN RAISE EXCEPTION 'media_model_inspection_invalid'; END IF;
 INSERT INTO public.store_media_assets(sha256,path,mime,bytes,name,folder,actor,inspection)
 VALUES(p_sha,p_path,j.mime,j.bytes,j.name,j.folder,p_actor,p_inspection)
 ON CONFLICT(sha256) DO NOTHING;
 SELECT * INTO a FROM public.store_media_assets WHERE sha256=p_sha;
 IF a.path IS DISTINCT FROM p_path OR a.mime IS DISTINCT FROM j.mime OR a.bytes IS DISTINCT FROM j.bytes
 OR a.inspection IS DISTINCT FROM p_inspection THEN RAISE EXCEPTION 'media_conflict'; END IF;
 UPDATE public.store_media_uploads SET state='ready',asset_id=a.id,lease=NULL,lease_until=NULL,failure=NULL WHERE id=j.id;
 RETURN a;
END $$;
REVOKE ALL ON FUNCTION public.finish_store_media_upload_v2(uuid,uuid,uuid,text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finish_store_media_upload_v2(uuid,uuid,uuid,text,text,jsonb) TO service_role;

-- Retain each existing allowlist. NULL means unrestricted by MIME and remains NULL.
UPDATE storage.buckets SET allowed_mime_types=array_append(allowed_mime_types,'model/gltf-binary')
 WHERE id IN ('store-media-staging','store-assets') AND allowed_mime_types IS NOT NULL
 AND NOT('model/gltf-binary'=ANY(allowed_mime_types));
CREATE FUNCTION public.store_media_model_capability_v1()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('profile','ilwir-glb-static-v1','policyVersion',1,'enabled',
  EXISTS(SELECT 1 FROM storage.buckets WHERE id='store-media-staging' AND NOT public
   AND (file_size_limit IS NULL OR file_size_limit>=20971520)
   AND (allowed_mime_types IS NULL OR 'model/gltf-binary'=ANY(allowed_mime_types)))
  AND EXISTS(SELECT 1 FROM storage.buckets WHERE id='store-assets' AND public
   AND (file_size_limit IS NULL OR file_size_limit>=20971520)
   AND (allowed_mime_types IS NULL OR 'model/gltf-binary'=ANY(allowed_mime_types)))
  AND EXISTS(SELECT 1 FROM pg_catalog.pg_trigger WHERE tgrelid='public.store_media_assets'::regclass
   AND tgname='store_media_inspection_identity' AND tgenabled='O'))
$$;
REVOKE ALL ON FUNCTION public.store_media_model_capability_v1() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.store_media_model_capability_v1() TO service_role;
RESET statement_timeout;
RESET lock_timeout;

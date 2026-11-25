-- Forward-only candidate, proposed version 20261124223750; Agent05 must reserve
-- and apply after 20261124223100. No production activation by Agent03.
SET lock_timeout='4s';
SET statement_timeout='30s';
ALTER TABLE public.store_media_uploads
 ADD COLUMN origin_kind text NOT NULL DEFAULT 'legacy',
 ADD COLUMN origin_source_id uuid REFERENCES public.store_media_assets(id),
 ADD COLUMN origin_source_sha text,
 ADD COLUMN origin_url text,
 ADD COLUMN origin_transform jsonb,
 ADD COLUMN expected_sha256 text,
 ADD COLUMN output_width integer,
 ADD COLUMN output_height integer,
 ADD CONSTRAINT media_origin_shape CHECK (
  (origin_kind IN ('legacy','upload') AND origin_source_id IS NULL AND origin_source_sha IS NULL AND origin_url IS NULL
    AND origin_transform IS NULL AND expected_sha256 IS NULL AND output_width IS NULL AND output_height IS NULL)
  OR (origin_kind='import' AND origin_source_id IS NULL AND origin_source_sha IS NOT NULL
    AND origin_source_sha ~ '^[a-f0-9]{64}$' AND origin_url IS NOT NULL AND length(origin_url)<=2048
    AND origin_url ~ '^https://[A-Za-z0-9.-]+/[A-Za-z0-9/_.-]+$' AND origin_transform IS NULL
    AND expected_sha256 IS NOT NULL AND expected_sha256=origin_source_sha AND output_width IS NOT NULL AND output_height IS NOT NULL
    AND output_width BETWEEN 1 AND 4096 AND output_height BETWEEN 1 AND 4096 AND output_width::bigint*output_height<=4000000
    AND mime IN ('image/jpeg','image/png','image/webp'))
  OR (origin_kind='derivative' AND origin_source_id IS NOT NULL AND origin_source_sha IS NOT NULL
    AND origin_source_sha ~ '^[a-f0-9]{64}$' AND origin_url IS NULL AND origin_transform IS NOT NULL
    AND jsonb_typeof(origin_transform)='object' AND octet_length(origin_transform::text)<=1024
    AND origin_transform ?& ARRAY['mode','width','height','focalX','focalY']
    AND jsonb_typeof(origin_transform->'mode')='string' AND origin_transform->>'mode' IN ('contain','crop')
    AND (origin_transform - ARRAY['mode','width','height','focalX','focalY'])='{}'::jsonb
    AND jsonb_typeof(origin_transform->'width')='number' AND jsonb_typeof(origin_transform->'height')='number'
    AND jsonb_typeof(origin_transform->'focalX')='number' AND jsonb_typeof(origin_transform->'focalY')='number'
    AND (origin_transform->>'width')::numeric BETWEEN 32 AND 2048
    AND (origin_transform->>'height')::numeric BETWEEN 32 AND 2048
    AND trunc((origin_transform->>'width')::numeric)=(origin_transform->>'width')::numeric
    AND trunc((origin_transform->>'height')::numeric)=(origin_transform->>'height')::numeric
    AND (origin_transform->>'focalX')::numeric BETWEEN 0 AND 1
    AND (origin_transform->>'focalY')::numeric BETWEEN 0 AND 1
    AND expected_sha256 IS NOT NULL AND expected_sha256 ~ '^[a-f0-9]{64}$'
    AND output_width IS NOT NULL AND output_height IS NOT NULL
    AND output_width BETWEEN 1 AND 2048 AND output_height BETWEEN 1 AND 2048
    AND output_width::bigint*output_height<=4000000 AND mime='image/webp'
    AND output_width<=(origin_transform->>'width')::numeric AND output_height<=(origin_transform->>'height')::numeric)
 );
CREATE FUNCTION public.guard_store_media_upload_identity() RETURNS trigger
 LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.state='ready' AND current_user='service_role' AND (TG_OP='INSERT' OR OLD.state<>'ready') THEN RAISE EXCEPTION 'media_receipt_requires_authority'; END IF;
 IF TG_OP='INSERT' THEN RETURN NEW; END IF;
 IF ROW(OLD.id,OLD.actor,OLD.name,OLD.folder,OLD.mime,OLD.bytes,OLD.created_at,OLD.expires_at,
  OLD.origin_kind,OLD.origin_source_id,OLD.origin_source_sha,OLD.origin_url,OLD.origin_transform,OLD.expected_sha256,OLD.output_width,OLD.output_height)
 IS DISTINCT FROM ROW(NEW.id,NEW.actor,NEW.name,NEW.folder,NEW.mime,NEW.bytes,NEW.created_at,NEW.expires_at,
  NEW.origin_kind,NEW.origin_source_id,NEW.origin_source_sha,NEW.origin_url,NEW.origin_transform,NEW.expected_sha256,NEW.output_width,NEW.output_height)
 THEN RAISE EXCEPTION 'media_identity_immutable'; END IF;
 IF OLD.state='ready' AND ROW(OLD.state,OLD.asset_id) IS DISTINCT FROM ROW(NEW.state,NEW.asset_id)
 THEN RAISE EXCEPTION 'media_receipt_immutable'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_store_media_upload_identity() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER store_media_upload_identity BEFORE INSERT OR UPDATE ON public.store_media_uploads
 FOR EACH ROW EXECUTE FUNCTION public.guard_store_media_upload_identity();
CREATE FUNCTION public.guard_store_media_asset_identity() RETURNS trigger
 LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF ROW(OLD.id,OLD.sha256,OLD.path,OLD.mime,OLD.bytes,OLD.actor,OLD.created_at)
 IS DISTINCT FROM ROW(NEW.id,NEW.sha256,NEW.path,NEW.mime,NEW.bytes,NEW.actor,NEW.created_at)
 THEN RAISE EXCEPTION 'media_asset_identity_immutable'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_store_media_asset_identity() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER store_media_asset_identity BEFORE UPDATE ON public.store_media_assets
 FOR EACH ROW EXECUTE FUNCTION public.guard_store_media_asset_identity();
CREATE INDEX store_media_upload_origin_asset_idx ON public.store_media_uploads(asset_id,created_at,id) WHERE state='ready';
CREATE OR REPLACE FUNCTION public.finish_store_media_upload(p_actor uuid,p_job uuid,p_lease uuid,p_sha text,p_path text)
RETURNS public.store_media_assets LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='4s' AS $$
DECLARE j public.store_media_uploads%ROWTYPE; a public.store_media_assets%ROWTYPE; source public.store_media_assets%ROWTYPE; ext text;
BEGIN
 IF NOT (coalesce(public.has_role(p_actor,'admin'::public.app_role),false) OR coalesce(public.has_role(p_actor,'super_admin'::public.app_role),false) OR coalesce(public.has_role(p_actor,'store_manager'::public.app_role),false)) THEN RAISE EXCEPTION 'media_forbidden'; END IF;
 SELECT * INTO j FROM public.store_media_uploads WHERE id=p_job AND actor=p_actor FOR UPDATE;
 IF NOT FOUND OR j.state<>'processing' OR j.lease IS DISTINCT FROM p_lease OR j.lease_until<=now() OR j.expires_at<=now() THEN RAISE EXCEPTION 'media_lease_lost'; END IF;
 ext:=CASE j.mime WHEN 'image/jpeg' THEN 'jpg' WHEN 'image/png' THEN 'png' WHEN 'image/webp' THEN 'webp' WHEN 'image/gif' THEN 'gif' WHEN 'video/mp4' THEN 'mp4' WHEN 'video/webm' THEN 'webm' ELSE NULL END;
 IF ext IS NULL OR p_sha IS NULL OR p_sha !~ '^[0-9a-f]{64}$' OR p_path IS DISTINCT FROM ('library/'||p_sha||'.'||ext) THEN RAISE EXCEPTION 'media_invalid_digest'; END IF;
 IF j.expected_sha256 IS NOT NULL AND j.expected_sha256 IS DISTINCT FROM p_sha THEN RAISE EXCEPTION 'media_origin_digest_mismatch'; END IF;
 IF j.origin_kind='derivative' THEN
  SELECT * INTO source FROM public.store_media_assets WHERE id=j.origin_source_id FOR SHARE;
  IF NOT FOUND OR source.archived OR source.sha256 IS DISTINCT FROM j.origin_source_sha THEN RAISE EXCEPTION 'media_origin_source_changed'; END IF;
 END IF;
 INSERT INTO public.store_media_assets(sha256,path,mime,bytes,name,folder,actor)
 VALUES(p_sha,p_path,j.mime,j.bytes,j.name,j.folder,p_actor)
 ON CONFLICT(sha256) DO NOTHING;
 SELECT * INTO a FROM public.store_media_assets WHERE sha256=p_sha;
 IF a.path<>p_path OR a.mime<>j.mime OR a.bytes<>j.bytes THEN RAISE EXCEPTION 'media_conflict'; END IF;
 UPDATE public.store_media_uploads SET state='ready',asset_id=a.id,lease=NULL,lease_until=NULL,failure=NULL WHERE id=j.id;
 RETURN a;
END $$;
REVOKE ALL ON FUNCTION public.finish_store_media_upload(uuid,uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finish_store_media_upload(uuid,uuid,uuid,text,text) TO service_role;
RESET statement_timeout;
RESET lock_timeout;

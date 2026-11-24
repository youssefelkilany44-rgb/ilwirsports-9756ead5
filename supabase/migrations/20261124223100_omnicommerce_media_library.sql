-- Agent03 candidate. Agent05 must review and apply before activation.
SET lock_timeout='4s';
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('store-media-staging','store-media-staging',false,20971520,ARRAY['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','application/pdf'])
ON CONFLICT(id) DO NOTHING;
-- Deny direct authenticated/anonymous access even if an older broad policy exists.
CREATE POLICY store_media_staging_private ON storage.objects AS RESTRICTIVE FOR ALL TO anon,authenticated
 USING(bucket_id<>'store-media-staging') WITH CHECK(bucket_id<>'store-media-staging');
CREATE TABLE public.store_media_assets(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 sha256 text NOT NULL UNIQUE CHECK(sha256 ~ '^[0-9a-f]{64}$'),
 path text NOT NULL UNIQUE CHECK(path ~ '^library/[0-9a-f]{64}\.(jpg|png|webp|gif|mp4|webm|pdf)$'),
 mime text NOT NULL CHECK(mime IN ('image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','application/pdf')),
 bytes integer NOT NULL CHECK(bytes BETWEEN 12 AND 20971520),
 name text NOT NULL CHECK(length(name) BETWEEN 1 AND 180),
 folder text NOT NULL DEFAULT '' CHECK(length(folder)<=120),
 alt text NOT NULL DEFAULT '' CHECK(length(alt)<=300),
 focal_x numeric NOT NULL DEFAULT 0.5 CHECK(focal_x BETWEEN 0 AND 1),
 focal_y numeric NOT NULL DEFAULT 0.5 CHECK(focal_y BETWEEN 0 AND 1),
 version integer NOT NULL DEFAULT 1 CHECK(version>0),
 archived boolean NOT NULL DEFAULT false,
 actor uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.store_media_uploads(
 id uuid PRIMARY KEY,
 actor uuid NOT NULL,
 name text NOT NULL CHECK(length(name) BETWEEN 1 AND 180),
 folder text NOT NULL CHECK(length(folder)<=120),
 mime text NOT NULL CHECK(mime IN ('image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','application/pdf')),
 bytes integer NOT NULL CHECK(bytes BETWEEN 12 AND 20971520),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','processing','ready','failed','cancelled')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 3),
 lease uuid,
 lease_until timestamptz,
 asset_id uuid REFERENCES public.store_media_assets(id),
 failure text,
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT (now()+interval '24 hours'),
 CHECK((state='ready')=(asset_id IS NOT NULL)),
 CHECK((state='processing')=(lease IS NOT NULL AND lease_until IS NOT NULL))
);
ALTER TABLE public.store_media_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_media_uploads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_media_assets,public.store_media_uploads FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE ON public.store_media_assets,public.store_media_uploads TO service_role;
CREATE FUNCTION public.finish_store_media_upload(p_actor uuid,p_job uuid,p_lease uuid,p_sha text,p_path text)
RETURNS public.store_media_assets LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='4s' AS $$
DECLARE j public.store_media_uploads%ROWTYPE; a public.store_media_assets%ROWTYPE;
BEGIN
 IF NOT (coalesce(public.has_role(p_actor,'admin'::public.app_role),false) OR coalesce(public.has_role(p_actor,'super_admin'::public.app_role),false) OR coalesce(public.has_role(p_actor,'store_manager'::public.app_role),false)) THEN RAISE EXCEPTION 'media_forbidden'; END IF;
 SELECT * INTO j FROM public.store_media_uploads WHERE id=p_job AND actor=p_actor FOR UPDATE;
 IF NOT FOUND OR j.state<>'processing' OR j.lease IS DISTINCT FROM p_lease OR j.lease_until<now() THEN RAISE EXCEPTION 'media_lease_lost'; END IF;
 IF p_sha !~ '^[0-9a-f]{64}$' OR p_path NOT LIKE 'library/'||p_sha||'.%' THEN RAISE EXCEPTION 'media_invalid_digest'; END IF;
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

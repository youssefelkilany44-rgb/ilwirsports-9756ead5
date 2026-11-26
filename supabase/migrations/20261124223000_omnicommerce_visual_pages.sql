-- Agent03 candidate: versioned visual pages. Apply only via Agent05 after reservation/review.
SET lock_timeout = '4s';
CREATE TABLE public.store_visual_pages (
 id uuid PRIMARY KEY,
 slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug)<=100),
 kind text NOT NULL CHECK(kind IN ('landing','campaign','faq','policy','template')),
 version integer NOT NULL CHECK(version>0),
 draft_revision integer NOT NULL CHECK(draft_revision>0),
 published_revision integer,
 scheduled_revision integer,
 publish_at timestamptz,
 archived boolean NOT NULL DEFAULT false,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK ((scheduled_revision IS NULL)=(publish_at IS NULL)),
 CHECK (NOT archived OR (published_revision IS NULL AND scheduled_revision IS NULL)),
 CHECK (kind<>'template' OR (published_revision IS NULL AND scheduled_revision IS NULL))
);
CREATE TABLE public.store_visual_page_revisions (
 page_id uuid NOT NULL REFERENCES public.store_visual_pages(id),
 revision integer NOT NULL CHECK(revision>0),
 document jsonb NOT NULL CHECK(jsonb_typeof(document)='object' AND octet_length(document::text)<=200000),
 actor uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(page_id,revision)
);
ALTER TABLE public.store_visual_pages
 ADD CONSTRAINT visual_draft_revision_fk FOREIGN KEY(id,draft_revision) REFERENCES public.store_visual_page_revisions(page_id,revision) DEFERRABLE INITIALLY DEFERRED,
 ADD CONSTRAINT visual_published_revision_fk FOREIGN KEY(id,published_revision) REFERENCES public.store_visual_page_revisions(page_id,revision) DEFERRABLE INITIALLY DEFERRED,
 ADD CONSTRAINT visual_scheduled_revision_fk FOREIGN KEY(id,scheduled_revision) REFERENCES public.store_visual_page_revisions(page_id,revision) DEFERRABLE INITIALLY DEFERRED;
CREATE TABLE public.store_visual_page_receipts (
 request_id uuid PRIMARY KEY,
 actor uuid NOT NULL,
 page_id uuid NOT NULL REFERENCES public.store_visual_pages(id),
 request jsonb NOT NULL CHECK(octet_length(request::text)<=210000),
 result jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.store_visual_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_visual_page_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_visual_page_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_visual_pages,public.store_visual_page_revisions,public.store_visual_page_receipts FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.store_visual_pages,public.store_visual_page_revisions,public.store_visual_page_receipts TO service_role;

CREATE FUNCTION public.mutate_store_visual_page(
 p_actor uuid,p_id uuid,p_expected integer,p_request_id uuid,p_action text,
 p_slug text DEFAULT NULL,p_kind text DEFAULT NULL,p_document jsonb DEFAULT NULL,
 p_target_revision integer DEFAULT NULL,p_publish_at timestamptz DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET row_security=off SET lock_timeout='4s' AS $$
DECLARE
 page public.store_visual_pages%ROWTYPE;
 prior public.store_visual_page_receipts%ROWTYPE;
 req jsonb;
 receipt jsonb;
 doc jsonb;
 next_revision integer;
 now_at timestamptz := statement_timestamp();
 is_admin boolean;
BEGIN
 is_admin := coalesce(public.has_role(p_actor,'admin'::public.app_role),false)
    OR coalesce(public.has_role(p_actor,'super_admin'::public.app_role),false);
 IF p_actor IS NULL OR NOT (is_admin OR coalesce(public.has_role(p_actor,'store_manager'::public.app_role),false)) THEN
  RAISE EXCEPTION 'visual_forbidden' USING ERRCODE='42501';
 END IF;
 IF p_action IN ('publish','schedule','unpublish','rollback','archive') AND NOT is_admin THEN
  RAISE EXCEPTION 'visual_forbidden' USING ERRCODE='42501';
 END IF;
 IF p_id IS NULL OR p_expected IS NULL OR p_request_id IS NULL OR p_action IS NULL
   OR p_action NOT IN ('create','save','restore','publish','schedule','unpublish','rollback','archive','unarchive')
   OR (p_action NOT IN ('create','save') AND p_document IS NOT NULL)
   OR (p_action NOT IN ('restore','rollback') AND p_target_revision IS NOT NULL)
   OR (p_action<>'schedule' AND p_publish_at IS NOT NULL)
   OR (p_action<>'create' AND (p_slug IS NOT NULL OR p_kind IS NOT NULL)) THEN
  RAISE EXCEPTION 'visual_invalid_request' USING ERRCODE='22023';
 END IF;
 IF p_action IN ('create','save') AND (p_document IS NULL OR jsonb_typeof(p_document)<>'object'
   OR octet_length(p_document::text)>200000 OR jsonb_typeof(p_document->'nodes') IS DISTINCT FROM 'array'
   OR jsonb_array_length(p_document->'nodes')>100 OR nullif(btrim(p_document->>'title'),'') IS NULL) THEN
  RAISE EXCEPTION 'visual_invalid_document' USING ERRCODE='22023';
 END IF;
 req := jsonb_build_object('id',p_id,'expected',p_expected,'action',p_action,'slug',p_slug,'kind',p_kind,
  'document',p_document,'target_revision',p_target_revision,'publish_at',p_publish_at);
 PERFORM pg_advisory_xact_lock(hashtextextended(p_request_id::text,0));
 SELECT * INTO prior FROM public.store_visual_page_receipts WHERE request_id=p_request_id;
 IF FOUND THEN
  IF prior.actor IS DISTINCT FROM p_actor OR prior.page_id IS DISTINCT FROM p_id OR prior.request IS DISTINCT FROM req THEN
   RAISE EXCEPTION 'visual_idempotency_conflict' USING ERRCODE='22023';
  END IF;
  RETURN prior.result;
 END IF;
 IF p_action='create' THEN
  IF p_expected<>0 OR p_slug IS NULL OR p_kind IS NULL THEN RAISE EXCEPTION 'visual_invalid_request'; END IF;
  INSERT INTO public.store_visual_pages(id,slug,kind,version,draft_revision)
  VALUES(p_id,p_slug,p_kind,1,1) RETURNING * INTO page;
  INSERT INTO public.store_visual_page_revisions(page_id,revision,document,actor) VALUES(p_id,1,p_document,p_actor);
 ELSE
  SELECT * INTO page FROM public.store_visual_pages WHERE id=p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'visual_not_found' USING ERRCODE='P0002'; END IF;
  IF page.version<>p_expected THEN RAISE EXCEPTION 'visual_stale_version' USING ERRCODE='40001'; END IF;
  IF page.archived AND p_action<>'unarchive' THEN RAISE EXCEPTION 'visual_archived'; END IF;
  IF page.scheduled_revision IS NOT NULL AND page.publish_at<=now_at THEN
   page.published_revision:=page.scheduled_revision;
   page.scheduled_revision:=NULL; page.publish_at:=NULL;
  END IF;
  IF p_action IN ('save','restore') THEN
   IF p_action='restore' THEN
    SELECT document INTO doc FROM public.store_visual_page_revisions WHERE page_id=p_id AND revision=p_target_revision;
    IF NOT FOUND THEN RAISE EXCEPTION 'visual_revision_not_found'; END IF;
   ELSE doc:=p_document;
   END IF;
   next_revision:=page.draft_revision+1;
   INSERT INTO public.store_visual_page_revisions(page_id,revision,document,actor) VALUES(p_id,next_revision,doc,p_actor);
   page.draft_revision:=next_revision;
  ELSIF p_action IN ('publish','schedule','rollback') THEN
   IF page.kind='template' OR page.slug ~ '^qa(-|$)' THEN RAISE EXCEPTION 'visual_private_page'; END IF;
   next_revision:=CASE WHEN p_action='rollback' THEN p_target_revision ELSE page.draft_revision END;
   SELECT document INTO doc FROM public.store_visual_page_revisions WHERE page_id=p_id AND revision=next_revision;
   IF NOT FOUND THEN RAISE EXCEPTION 'visual_revision_not_found'; END IF;
   IF doc->>'title' ~* '^\s*\[qa\]' OR NOT EXISTS(
    SELECT 1 FROM jsonb_array_elements(doc->'nodes') AS n WHERE n->'parentId'='null'::jsonb AND n->>'visible'<>'hidden'
   ) THEN RAISE EXCEPTION 'visual_private_or_empty'; END IF;
   IF p_action='schedule' THEN
    IF p_publish_at IS NULL OR p_publish_at<=now_at THEN RAISE EXCEPTION 'visual_schedule_future_required'; END IF;
    page.scheduled_revision:=next_revision;page.publish_at:=p_publish_at;
   ELSE
    page.published_revision:=next_revision;page.scheduled_revision:=NULL;page.publish_at:=NULL;
   END IF;
  ELSIF p_action IN ('unpublish','archive') THEN
   page.published_revision:=NULL;page.scheduled_revision:=NULL;page.publish_at:=NULL;
   IF p_action='archive' THEN page.archived:=true; END IF;
  ELSIF p_action='unarchive' THEN page.archived:=false;
  END IF;
  UPDATE public.store_visual_pages SET version=page.version+1,draft_revision=page.draft_revision,
   published_revision=page.published_revision,scheduled_revision=page.scheduled_revision,
   publish_at=page.publish_at,archived=page.archived,updated_at=clock_timestamp()
   WHERE id=p_id RETURNING * INTO page;
 END IF;
 receipt:=jsonb_build_object('request_id',p_request_id,'action',p_action,'page',to_jsonb(page));
 INSERT INTO public.store_visual_page_receipts(request_id,actor,page_id,request,result) VALUES(p_request_id,p_actor,p_id,req,receipt);
 RETURN receipt;
END;
$$;
REVOKE ALL ON FUNCTION public.mutate_store_visual_page(uuid,uuid,integer,uuid,text,text,text,jsonb,integer,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.mutate_store_visual_page(uuid,uuid,integer,uuid,text,text,text,jsonb,integer,timestamptz) TO service_role;

-- Exact revision projection; no private draft or receipt columns leave the database.
CREATE FUNCTION public.read_store_visual_page(p_slug text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' SET row_security=off AS $$
 SELECT jsonb_build_object('slug',p.slug,'kind',p.kind,'revision',r.revision,'document',r.document)
 FROM public.store_visual_pages p
 JOIN public.store_visual_page_revisions r ON r.page_id=p.id AND r.revision=
   CASE WHEN p.publish_at<=statement_timestamp() THEN p.scheduled_revision ELSE p.published_revision END
 WHERE p.slug=p_slug AND p.kind<>'template' AND NOT p.archived AND p.slug !~ '^qa(-|$)'
   AND r.document->>'title' !~* '^\s*\[qa\]';
$$;
REVOKE ALL ON FUNCTION public.read_store_visual_page(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.read_store_visual_page(text) TO service_role;
RESET lock_timeout;

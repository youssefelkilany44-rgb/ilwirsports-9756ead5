-- Forward-only candidate. Agent05 reserve version and apply only after media lineage.
-- The index tracks known content-addressed references, never authorizes deletion.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='30s';
CREATE TABLE public.store_media_reference_sources (
 source text PRIMARY KEY,
 id_column text NOT NULL,
 revision_column text,
 fields text[] NOT NULL,
 cursor_id uuid,
 cursor_revision integer NOT NULL DEFAULT 0,
 backfilled boolean NOT NULL DEFAULT false,
 scanned bigint NOT NULL DEFAULT 0 CHECK(scanned>=0),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE public.store_media_references (
 source text NOT NULL REFERENCES public.store_media_reference_sources(source),
 record_id uuid NOT NULL,
 record_revision integer NOT NULL CHECK(record_revision>=0),
 field text NOT NULL,
 sha256 text NOT NULL CHECK(sha256 ~ '^[0-9a-f]{64}$'),
 PRIMARY KEY(source,record_id,record_revision,field,sha256)
);
CREATE INDEX store_media_references_hash_idx ON public.store_media_references(sha256,source,record_id,record_revision,field);
CREATE TABLE public.store_media_reference_gaps (
 source text NOT NULL REFERENCES public.store_media_reference_sources(source),
 record_id uuid NOT NULL,
 record_revision integer NOT NULL CHECK(record_revision>=0),
 field text NOT NULL,
 reason text NOT NULL CHECK(reason='oversized'),
 PRIMARY KEY(source,record_id,record_revision,field)
);
CREATE TABLE public.store_media_reference_backfill_receipts (
 request_id uuid PRIMARY KEY,
 actor uuid NOT NULL,
 source text NOT NULL REFERENCES public.store_media_reference_sources(source),
 batch_limit integer NOT NULL CHECK(batch_limit BETWEEN 1 AND 100),
 result jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.store_media_reference_backfill_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_media_reference_backfill_receipts FROM PUBLIC,anon,authenticated,service_role;
ALTER TABLE public.store_media_reference_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_media_references ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_media_reference_gaps ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_media_reference_sources,public.store_media_references,public.store_media_reference_gaps FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO public.store_media_reference_sources(source,id_column,revision_column,fields) VALUES
 ('products','id',NULL,ARRAY['thumb_url','video_url','video_poster_url','spin_frames','metadata','description','faq','pillars','customer_input_schema','external_url']),
 ('product_images','id',NULL,ARRAY['url']),
 ('store_collections','id',NULL,ARRAY['hero_url','subtitle']),
 ('store_homepage_sections','id',NULL,ARRAY['payload']),
 ('store_versions','id',NULL,ARRAY['snapshot']),
 ('articles','id',NULL,ARRAY['hero_url','metadata','body_md','excerpt']),
 ('store_visual_page_revisions','page_id','revision',ARRAY['document']),
 ('store_visual_page_receipts','request_id',NULL,ARRAY['request','result']),
 ('article_agent_revisions','id',NULL,ARRAY['previous_content']),
 ('store_product_input_drafts','product_id',NULL,ARRAY['draft']),
 ('product_seo_drafts','product_id',NULL,ARRAY['faq','pillars']),
 ('product_ai_drafts','id',NULL,ARRAY['snapshot']),
 ('store_audit_log','id',NULL,ARRAY['before','after']),
 ('store_media_uploads','id',NULL,ARRAY['origin_source_sha','origin_url']);
-- Inspect only pinned typed fields. Text length is checked before JSON conversion;
-- JSONB is detoasted for its binary bound, then only string keys/values are read.
-- Do not serialize the source row: unrelated columns can be large or have casts.
CREATE FUNCTION public.bounded_store_media_reference_value(p_value text)
RETURNS TABLE(value text,oversized boolean) LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT CASE WHEN octet_length(p_value)<=2097152 THEN p_value END,
        coalesce(octet_length(p_value)>2097152,false);
$$;
CREATE FUNCTION public.bounded_store_media_reference_value(p_value jsonb)
RETURNS TABLE(value text,oversized boolean) LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE extracted text;
BEGIN
 IF p_value IS NULL THEN RETURN QUERY SELECT NULL::text,false; RETURN; END IF;
 -- An empty extraction path detoasts JSONB before pg_column_size. Testing the
 -- stored/compressed datum alone would let a very large compressible value in.
 IF pg_column_size(p_value #> '{}')>2097152 THEN
  RETURN QUERY SELECT NULL::text,true; RETURN;
 END IF;
 -- Numeric/boolean/null values cannot contain a media path. Avoid converting
 -- whole JSONB to text (a small binary numeric may expand to 131072 digits).
 -- Strict recursive paths avoid lax-mode duplicate unwrapping of nested arrays.
 SELECT coalesce(string_agg(parts.part,E'\n'),'') INTO extracted FROM (
  SELECT v #>> '{}' AS part FROM jsonb_path_query(p_value,'strict $.** ? (@.type() == "string")') AS v
  UNION ALL
  SELECT v #>> '{}' AS part FROM jsonb_path_query(p_value,'strict $.** ? (@.type() == "object").keyvalue().key') AS v
 ) parts;
 IF octet_length(extracted)>2097152 THEN RETURN QUERY SELECT NULL::text,true;
 ELSE RETURN QUERY SELECT extracted,false; END IF;
END $$;
REVOKE ALL ON FUNCTION public.bounded_store_media_reference_value(text),public.bounded_store_media_reference_value(jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.sync_store_media_reference_row(p_source text,p_id uuid,p_revision integer,p_fields text[],p_row anyelement,p_deleted boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE f text; v text; too_large boolean; derivative boolean;
BEGIN
 DELETE FROM public.store_media_references WHERE source=p_source AND record_id=p_id AND record_revision=p_revision;
 DELETE FROM public.store_media_reference_gaps WHERE source=p_source AND record_id=p_id AND record_revision=p_revision;
 IF p_deleted THEN RETURN; END IF;
 FOREACH f IN ARRAY p_fields LOOP
  -- Identifier comes solely from the migration-owned allowlist; row data stays
  -- in the typed parameter. The field helper rejects oversized values first.
  EXECUTE format('SELECT value,oversized FROM public.bounded_store_media_reference_value(($1).%I)',f)
   INTO v,too_large USING p_row;
  IF too_large THEN
   INSERT INTO public.store_media_reference_gaps VALUES(p_source,p_id,p_revision,f,'oversized') ON CONFLICT DO NOTHING;
   CONTINUE;
  END IF;
  IF v IS NULL THEN CONTINUE; END IF;
  IF p_source='store_media_uploads' AND f='origin_source_sha' THEN
   EXECUTE 'SELECT ($1).origin_kind=''derivative''' INTO derivative USING p_row;
   IF derivative AND v ~ '^[0-9a-f]{64}$' THEN
    INSERT INTO public.store_media_references VALUES(p_source,p_id,p_revision,f,v) ON CONFLICT DO NOTHING;
   END IF;
   CONTINUE;
  END IF;
  -- Count conservative path mentions regardless of host or URL query aliases.
  INSERT INTO public.store_media_references(source,record_id,record_revision,field,sha256)
  SELECT DISTINCT p_source,p_id,p_revision,f,lower(m[1])
   FROM regexp_matches(v,'library/([0-9a-f]{64})[.](jpg|jpeg|png|webp|gif|mp4|webm|pdf)','gi') AS m
   ON CONFLICT DO NOTHING;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.sync_store_media_reference_row(text,uuid,integer,text[],anyelement,boolean) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.capture_store_media_reference_row() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.store_media_reference_sources%ROWTYPE; old_id uuid; new_id uuid; old_rev integer:=0; new_rev integer:=0; comparison text; changed boolean:=false;
BEGIN
 IF TG_TABLE_SCHEMA<>'public' THEN RAISE EXCEPTION 'media_reference_invalid_source'; END IF;
 SELECT * INTO STRICT s FROM public.store_media_reference_sources WHERE source=TG_TABLE_NAME;
 IF TG_OP<>'INSERT' THEN
  EXECUTE format('SELECT ($1).%I',s.id_column) INTO old_id USING OLD;
  IF s.revision_column IS NOT NULL THEN
   EXECUTE format('SELECT ($1).%I',s.revision_column) INTO old_rev USING OLD;
  END IF;
 END IF;
 IF TG_OP<>'DELETE' THEN
  EXECUTE format('SELECT ($1).%I',s.id_column) INTO new_id USING NEW;
  IF s.revision_column IS NOT NULL THEN
   EXECUTE format('SELECT ($1).%I',s.revision_column) INTO new_rev USING NEW;
  END IF;
 END IF;
 IF TG_OP='UPDATE' AND old_id=new_id AND old_rev=new_rev THEN
  SELECT string_agg(format('($1).%1$I IS DISTINCT FROM ($2).%1$I',f),' OR ') INTO comparison
   FROM unnest(s.fields||CASE WHEN s.source='store_media_uploads' THEN ARRAY['origin_kind'] ELSE ARRAY[]::text[] END) AS f;
  EXECUTE 'SELECT '||comparison INTO changed USING OLD,NEW;
  IF NOT changed THEN RETURN NULL; END IF;
 END IF;
 IF TG_OP='DELETE' OR (TG_OP='UPDATE' AND (old_id IS DISTINCT FROM new_id OR old_rev IS DISTINCT FROM new_rev)) THEN
  PERFORM public.sync_store_media_reference_row(s.source,old_id,old_rev,s.fields,OLD,true);
 END IF;
 IF TG_OP<>'DELETE' THEN
  PERFORM public.sync_store_media_reference_row(s.source,new_id,new_rev,s.fields,NEW);
 END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.capture_store_media_reference_row() FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.reset_store_media_reference_source() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF TG_TABLE_SCHEMA<>'public' THEN RAISE EXCEPTION 'media_reference_invalid_source'; END IF;
 DELETE FROM public.store_media_references WHERE source=TG_TABLE_NAME;
 DELETE FROM public.store_media_reference_gaps WHERE source=TG_TABLE_NAME;
 UPDATE public.store_media_reference_sources SET cursor_id=NULL,cursor_revision=0,scanned=0,backfilled=false,updated_at=clock_timestamp() WHERE source=TG_TABLE_NAME;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.reset_store_media_reference_source() FROM PUBLIC,anon,authenticated,service_role;
-- Install only on a pinned allowlist. Missing tables or columns fail migration preflight.
DO $$
DECLARE s public.store_media_reference_sources%ROWTYPE; f text;
BEGIN
 FOR s IN SELECT * FROM public.store_media_reference_sources LOOP
  FOREACH f IN ARRAY s.fields||ARRAY[s.id_column]||CASE WHEN s.revision_column IS NULL THEN ARRAY[]::text[] ELSE ARRAY[s.revision_column] END LOOP
   IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_attribute WHERE attrelid=to_regclass(format('public.%I',s.source)) AND attname=f AND NOT attisdropped) THEN
    RAISE EXCEPTION 'media_reference_missing_column: %.%',s.source,f;
   END IF;
  END LOOP;
  -- Pin supported reference value types before installing any live trigger.
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_attribute WHERE attrelid=to_regclass(format('public.%I',s.source))
    AND attname=ANY(s.fields) AND atttypid NOT IN ('text'::regtype,'jsonb'::regtype)) THEN
   RAISE EXCEPTION 'media_reference_unsupported_field_type: %',s.source;
  END IF;
  EXECUTE format('CREATE TRIGGER store_media_capture_ref AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.capture_store_media_reference_row()',s.source);
 END LOOP;
END $$;
CREATE FUNCTION public.backfill_store_media_references(p_actor uuid,p_source text,p_request uuid,p_limit integer DEFAULT 25)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='3s' AS $$
DECLARE s public.store_media_reference_sources%ROWTYPE; receipt public.store_media_reference_backfill_receipts%ROWTYPE; r record; query text; n integer:=0; response jsonb;
BEGIN
 IF NOT (coalesce(public.has_role(p_actor,'admin'::public.app_role),false) OR coalesce(public.has_role(p_actor,'super_admin'::public.app_role),false)) THEN RAISE EXCEPTION 'media_reference_forbidden'; END IF;
 IF p_request IS NULL OR p_limit IS NULL OR p_limit<1 OR p_limit>100 THEN RAISE EXCEPTION 'media_reference_invalid_limit'; END IF;
 SELECT * INTO s FROM public.store_media_reference_sources WHERE source=p_source;
 IF NOT FOUND THEN RAISE EXCEPTION 'media_reference_invalid_source'; END IF;
 -- Lock the source relation before progress to keep TRUNCATE lock ordering
 -- consistent. NO KEY UPDATE permits FK key-share checks from live writers.
 EXECUTE format('LOCK TABLE public.%I IN ROW SHARE MODE',s.source);
 SELECT * INTO STRICT s FROM public.store_media_reference_sources WHERE source=p_source FOR NO KEY UPDATE;
 SELECT * INTO receipt FROM public.store_media_reference_backfill_receipts WHERE request_id=p_request;
 IF FOUND THEN
  IF receipt.actor IS DISTINCT FROM p_actor OR receipt.source IS DISTINCT FROM p_source OR receipt.batch_limit IS DISTINCT FROM p_limit THEN
   RAISE EXCEPTION 'media_reference_request_conflict';
  END IF;
  RETURN receipt.result;
 END IF;
 IF NOT s.backfilled THEN
  IF s.revision_column IS NULL THEN
   query:=format('SELECT t.%1$I AS id,0 AS rev FROM public.%2$I t WHERE ($1 IS NULL OR t.%1$I>$1) ORDER BY t.%1$I LIMIT $3 FOR UPDATE',s.id_column,s.source);
  ELSE
   query:=format('SELECT t.%1$I AS id,t.%2$I AS rev FROM public.%3$I t WHERE ($1 IS NULL OR (t.%1$I,t.%2$I)>($1,$2)) ORDER BY t.%1$I,t.%2$I LIMIT $3 FOR UPDATE',s.id_column,s.revision_column,s.source);
  END IF;
  FOR r IN EXECUTE query USING s.cursor_id,s.cursor_revision,p_limit LOOP
   -- The batch query already owns this row lock. Read its typed value in a
   -- source-specific statement, avoiding cached heterogeneous record-field plans.
   EXECUTE format('SELECT public.sync_store_media_reference_row($1,$2,$3,$4,t) FROM public.%I t WHERE t.%I=$2%s',
     s.source,s.id_column,CASE WHEN s.revision_column IS NULL THEN '' ELSE format(' AND t.%I=$3',s.revision_column) END)
    USING s.source,r.id,r.rev,s.fields;
   s.cursor_id:=r.id; s.cursor_revision:=r.rev; n:=n+1;
  END LOOP;
  UPDATE public.store_media_reference_sources SET cursor_id=s.cursor_id,cursor_revision=s.cursor_revision,backfilled=(n<p_limit),scanned=scanned+n,updated_at=clock_timestamp() WHERE source=s.source RETURNING * INTO s;
 END IF;
 response:=jsonb_build_object('requestId',p_request,'source',s.source,'processed',n,'scanned',s.scanned,'backfilled',s.backfilled);
 INSERT INTO public.store_media_reference_backfill_receipts(request_id,actor,source,batch_limit,result) VALUES(p_request,p_actor,p_source,p_limit,response);
 RETURN response;
END $$;
REVOKE ALL ON FUNCTION public.backfill_store_media_references(uuid,text,uuid,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.backfill_store_media_references(uuid,text,uuid,integer) TO service_role;
CREATE FUNCTION public.inspect_store_media_reference_index(p_actor uuid,p_asset uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' STABLE AS $$
DECLARE a public.store_media_assets%ROWTYPE; items jsonb; coverage jsonb; total bigint;
BEGIN
 IF NOT (coalesce(public.has_role(p_actor,'admin'::public.app_role),false) OR coalesce(public.has_role(p_actor,'super_admin'::public.app_role),false) OR coalesce(public.has_role(p_actor,'store_manager'::public.app_role),false)) THEN RAISE EXCEPTION 'media_reference_forbidden'; END IF;
 SELECT * INTO a FROM public.store_media_assets WHERE id=p_asset;
 IF NOT FOUND THEN RAISE EXCEPTION 'media_reference_unknown_asset'; END IF;
 SELECT count(*) INTO total FROM public.store_media_references WHERE sha256=a.sha256;
 SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.source,r.record_id,r.record_revision,r.field),'[]'::jsonb) INTO items FROM
 (SELECT source,record_id,record_revision,field FROM public.store_media_references WHERE sha256=a.sha256 ORDER BY source,record_id,record_revision,field LIMIT 500) r;
 SELECT coalesce(jsonb_agg(jsonb_build_object('source',s.source,'backfilled',s.backfilled,'scanned',s.scanned,'gapCount',(SELECT count(*) FROM public.store_media_reference_gaps g WHERE g.source=s.source),'updatedAt',s.updated_at) ORDER BY s.source),'[]'::jsonb) INTO coverage FROM public.store_media_reference_sources s;
 RETURN jsonb_build_object('assetId',a.id,'matchedCount',total,'usage',items,'coverage',coverage,'complete',false,'physicalDeletionAllowed',false,
  'note','Transactional index of pinned known sources. External aliases, future writers and oversized fields may remain unknown. Never a deletion authorization.');
END $$;
REVOKE ALL ON FUNCTION public.inspect_store_media_reference_index(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.inspect_store_media_reference_index(uuid,uuid) TO service_role;
-- Declarative source reset events; the handler uses DELETE, never a table truncation.
CREATE TRIGGER store_media_reset_ref AFTER TRUNCATE ON public.products FOR EACH STATEMENT EXECUTE FUNCTION public.reset_store_media_reference_source();
CREATE TRIGGER store_media_reset_ref AFTER TRUNCATE ON public.product_images FOR EACH STATEMENT EXECUTE FUNCTION public.reset_store_media_reference_source();
CREATE TRIGGER store_media_reset_ref AFTER TRUNCATE ON public.store_collections FOR EACH STATEMENT EXECUTE FUNCTION public.reset_store_media_reference_source();
CREATE TRIGGER store_media_reset_ref AFTER TRUNCATE ON public.store_homepage_sections FOR EACH STATEMENT EXECUTE FUNCTION public.reset_store_media_reference_source();
CREATE TRIGGER store_media_reset_ref AFTER TRUNCATE ON public.store_versions FOR EACH STATEMENT EXECUTE FUNCTION public.reset_store_media_reference_source();
CREATE TRIGGER store_media_reset_ref AFTER TRUNCATE ON public.articles FOR EACH STATEMENT EXECUTE FUNCTION public.reset_store_media_reference_source();
CREATE TRIGGER store_media_reset_ref AFTER TRUNCATE ON public.store_visual_page_revisions FOR EACH STATEMENT EXECUTE FUNCTION public.reset_store_media_reference_source();
CREATE TRIGGER store_media_reset_ref AFTER TRUNCATE ON public.store_visual_page_receipts FOR EACH STATEMENT EXECUTE FUNCTION public.reset_store_media_reference_source();
CREATE TRIGGER store_media_reset_ref AFTER TRUNCATE ON public.article_agent_revisions FOR EACH STATEMENT EXECUTE FUNCTION public.reset_store_media_reference_source();
CREATE TRIGGER store_media_reset_ref AFTER TRUNCATE ON public.store_product_input_drafts FOR EACH STATEMENT EXECUTE FUNCTION public.reset_store_media_reference_source();
CREATE TRIGGER store_media_reset_ref AFTER TRUNCATE ON public.product_seo_drafts FOR EACH STATEMENT EXECUTE FUNCTION public.reset_store_media_reference_source();
CREATE TRIGGER store_media_reset_ref AFTER TRUNCATE ON public.product_ai_drafts FOR EACH STATEMENT EXECUTE FUNCTION public.reset_store_media_reference_source();
CREATE TRIGGER store_media_reset_ref AFTER TRUNCATE ON public.store_audit_log FOR EACH STATEMENT EXECUTE FUNCTION public.reset_store_media_reference_source();
CREATE TRIGGER store_media_reset_ref AFTER TRUNCATE ON public.store_media_uploads FOR EACH STATEMENT EXECUTE FUNCTION public.reset_store_media_reference_source();
COMMIT;

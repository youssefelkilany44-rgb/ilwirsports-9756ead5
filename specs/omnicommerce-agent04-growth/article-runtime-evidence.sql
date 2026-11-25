-- Forward candidate after article-pipeline-policy.sql. Agent05 is sole writer.
-- Adds executable evidence gates to the existing skill receipts and cron.
-- No schedule/provider call; operator activation remains OFF by default.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='45s';
ALTER TABLE public.omni_article_skill_policy ADD COLUMN runtime_enabled boolean NOT NULL DEFAULT false;

CREATE TABLE public.article_runtime_corpus(
 article_id uuid PRIMARY KEY REFERENCES public.articles(id) ON DELETE CASCADE,
 body_digest text NOT NULL, complete boolean NOT NULL, shingles bigint[] NOT NULL,
 refreshed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX article_runtime_corpus_shingles ON public.article_runtime_corpus USING gin(shingles);
ALTER TABLE public.article_runtime_corpus ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.article_runtime_corpus FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.omni_article_runtime_shingles(p_body text)
RETURNS bigint[] LANGUAGE plpgsql IMMUTABLE SET search_path=public,pg_temp AS $$
DECLARE words text[]; result bigint[];
BEGIN
 IF octet_length(coalesce(p_body,''))>160000 THEN RETURN NULL; END IF;
 words=regexp_split_to_array(trim(regexp_replace(lower(coalesce(p_body,'')),'[^[:alnum:]]+',' ','g')),' +');
 SELECT coalesce(array_agg(DISTINCT hashtextextended(array_to_string(words[i:i+4],' '),0)),'{}'::bigint[]) INTO result
 FROM generate_series(1,greatest(0,cardinality(words)-4)) i;
 RETURN result;
END $$;
CREATE FUNCTION public.omni_article_runtime_corpus_capture()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE shingles bigint[];
BEGIN
 shingles=public.omni_article_runtime_shingles(NEW.body_md);
 INSERT INTO public.article_runtime_corpus(article_id,body_digest,complete,shingles)
 VALUES(NEW.id,encode(sha256(convert_to(coalesce(NEW.body_md,''),'UTF8')),'hex'),shingles IS NOT NULL,coalesce(shingles,'{}'))
 ON CONFLICT(article_id) DO UPDATE SET body_digest=excluded.body_digest,complete=excluded.complete,shingles=excluded.shingles,refreshed_at=clock_timestamp();
 RETURN NEW;
END $$;
CREATE TRIGGER omni_article_runtime_corpus_capture AFTER INSERT OR UPDATE OF body_md ON public.articles
 FOR EACH ROW EXECUTE FUNCTION public.omni_article_runtime_corpus_capture();

CREATE FUNCTION public.omni_article_runtime_corpus_backfill(p_limit integer DEFAULT 25)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE a public.articles; shingles bigint[]; n integer:=0;
BEGIN
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 25 THEN RAISE EXCEPTION 'article_runtime_backfill_limit'; END IF;
 FOR a IN SELECT x.* FROM public.articles x LEFT JOIN public.article_runtime_corpus c ON c.article_id=x.id
 WHERE c.article_id IS NULL OR c.body_digest<>encode(sha256(convert_to(coalesce(x.body_md,''),'UTF8')),'hex')
 ORDER BY x.id LIMIT p_limit FOR SHARE OF x SKIP LOCKED LOOP
  shingles=public.omni_article_runtime_shingles(a.body_md);
  INSERT INTO public.article_runtime_corpus(article_id,body_digest,complete,shingles)
  VALUES(a.id,encode(sha256(convert_to(coalesce(a.body_md,''),'UTF8')),'hex'),shingles IS NOT NULL,coalesce(shingles,'{}'))
  ON CONFLICT(article_id) DO UPDATE SET body_digest=excluded.body_digest,complete=excluded.complete,shingles=excluded.shingles,refreshed_at=clock_timestamp();
  n=n+1;
 END LOOP;
 RETURN n;
END $$;

CREATE FUNCTION public.omni_article_runtime_digest(a public.articles)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public,pg_temp AS $$
 SELECT encode(sha256(convert_to(jsonb_build_array(a.id,a.product_id,a.slug,a.title,a.body_md,a.faq,a.hero_url,a.excerpt,a.seo_title,a.meta_description,a.author_name,
 a.metadata->'source_binding',a.metadata->'editorial_brief',a.metadata->'public_sessions_snapshot',a.metadata->'sources',a.metadata->'article_style')::text,'UTF8')),'hex')
$$;

CREATE TABLE public.article_runtime_evidence(
 article_id uuid PRIMARY KEY REFERENCES public.articles(id) ON DELETE CASCADE,
 article_version timestamptz NOT NULL, content_digest text NOT NULL,
 fingerprint text NOT NULL CHECK(fingerprint ~ '^[0-9a-f]{64}$'),
 report jsonb NOT NULL CHECK(jsonb_typeof(report)='object' AND length(report::text)<10500),
 observed_at timestamptz NOT NULL, expires_at timestamptz NOT NULL
);
ALTER TABLE public.article_runtime_evidence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.article_runtime_evidence FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.article_runtime_evidence TO service_role;

CREATE FUNCTION public.omni_article_runtime_inventory(a public.articles)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE own bigint[]; maximum numeric; complete boolean; identities boolean; intent boolean; n integer; links jsonb;
BEGIN
 own=public.omni_article_runtime_shingles(a.body_md);
 SELECT count(*) INTO n FROM public.articles;
 complete=own IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.articles x LEFT JOIN public.article_runtime_corpus c ON c.article_id=x.id
  WHERE c.article_id IS NULL OR NOT c.complete OR c.body_digest<>encode(sha256(convert_to(coalesce(x.body_md,''),'UTF8')),'hex'));
 SELECT coalesce(max(shared.n::numeric/nullif(cardinality(own)+cardinality(c.shingles)-shared.n,0)),0) INTO maximum
 FROM public.article_runtime_corpus c CROSS JOIN LATERAL(SELECT count(*) n FROM unnest(own) w WHERE w=ANY(c.shingles)) shared
 WHERE c.article_id<>a.id AND c.complete AND c.shingles&&own;
 identities=EXISTS(SELECT 1 FROM public.articles x WHERE x.id<>a.id AND
  (x.slug=a.slug OR trim(regexp_replace(lower(x.title),'[^[:alnum:]]+',' ','g'))=trim(regexp_replace(lower(a.title),'[^[:alnum:]]+',' ','g'))));
 intent=coalesce(a.metadata->>'intent_key','')<>'' AND EXISTS(SELECT 1 FROM public.articles x WHERE x.id<>a.id AND x.metadata->>'intent_key'=a.metadata->>'intent_key');
 SELECT coalesce(jsonb_agg(url ORDER BY url),'[]'::jsonb) INTO links FROM (
  SELECT 'https://ilwirsports.app'||url url FROM unnest(ARRAY['/sessions','/clubs','/futsal-kuala-lumpur','/football-kuala-lumpur','/badminton-petaling-jaya']) url
  UNION SELECT 'https://ilwirsports.app/blog/'||x.slug FROM public.articles x WHERE x.id<>a.id AND x.status::text='published' AND x.metadata->'indexable' IS DISTINCT FROM 'false'::jsonb AND x.slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
 ) approved;
 RETURN jsonb_build_object('complete',complete,'similarity',CASE WHEN complete THEN maximum ELSE NULL END,'duplicateIdentity',identities,'competingIntent',intent,'count',n,'internalLinks',links);
END $$;

CREATE FUNCTION public.omni_article_runtime_context(p_article uuid,p_version timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE a public.articles; evidence public.article_runtime_evidence; inventory jsonb; source_current boolean; hero boolean; product_url text;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.omni_article_skill_policy WHERE id AND enabled AND pipeline_enabled AND runtime_enabled) THEN RETURN jsonb_build_object('enabled',false,'current',false); END IF;
 SELECT * INTO a FROM public.articles WHERE id=p_article AND updated_at=p_version AND status::text='draft' AND metadata->'auto'='true'::jsonb AND metadata->'manual_lock' IS DISTINCT FROM 'true'::jsonb;
 IF NOT FOUND THEN RETURN jsonb_build_object('enabled',true,'current',false); END IF;
 PERFORM public.omni_article_runtime_corpus_backfill(25);
 inventory=public.omni_article_runtime_inventory(a);
 IF a.metadata->>'article_agent'='product' THEN
  source_current=public.omni_article_source_binding(a.product_id)=a.metadata->'source_binding';
  hero=public.omni_article_skill_database_gate(a)->'approved_hero'='true'::jsonb;
  SELECT 'https://ilwirsports.app/product/'||slug INTO product_url FROM public.products WHERE id=a.product_id;
 ELSE source_current=public.omni_article_editorial_source(a) IS NOT NULL;
  hero=a.hero_url=('https://ilwirsports.app/og/cards/'||(a.metadata->'editorial_brief'->>'sport')||'.png');
 END IF;
 SELECT * INTO evidence FROM public.article_runtime_evidence WHERE article_id=a.id AND article_version=a.updated_at
 AND content_digest=public.omni_article_runtime_digest(a) AND expires_at>clock_timestamp();
 -- A newly added or changed manual/draft peer must invalidate an old corpus verdict.
 IF evidence.report->'corpus'->'count' IS DISTINCT FROM inventory->'count' OR inventory->'complete' IS DISTINCT FROM 'true'::jsonb
 OR (inventory->>'similarity')::numeric>=0.35 OR inventory->'duplicateIdentity'='true'::jsonb OR inventory->'competingIntent'='true'::jsonb THEN evidence.report=NULL; END IF;
 RETURN jsonb_build_object('enabled',true,'current',true,'kind',a.metadata->>'article_agent','canonicalProduct',product_url,'sourceCurrent',coalesce(source_current,false),'heroApproved',coalesce(hero,false),'inventory',inventory,'cached',evidence.report);
END $$;

CREATE FUNCTION public.omni_article_runtime_record(p_lease uuid,p_article uuid,p_version timestamptz,p_report jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE a public.articles; inventory jsonb; s jsonb; expected text[]; actual text[]; observed timestamptz; canonical text; computed boolean;
BEGIN
 PERFORM 1 FROM public.omni_article_skill_policy WHERE id AND enabled AND pipeline_enabled AND runtime_enabled AND pipeline_lease=p_lease AND pipeline_lease_until>clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'article_runtime_lease_required'; END IF;
 SELECT * INTO a FROM public.articles WHERE id=p_article AND updated_at=p_version AND status::text='draft'
 AND metadata->'auto'='true'::jsonb AND metadata->'manual_lock' IS DISTINCT FROM 'true'::jsonb FOR SHARE NOWAIT;
 IF NOT FOUND THEN RETURN false; END IF;
 IF p_report->>'version' IS DISTINCT FROM 'ilwir-article-runtime-1' OR p_report->>'kind' IS DISTINCT FROM a.metadata->>'article_agent'
 OR coalesce(p_report->>'fingerprint','') !~ '^[0-9a-f]{64}$' OR coalesce(p_report->>'inputDigest','') !~ '^[0-9a-f]{64}$'
 OR p_report->>'locale' IS DISTINCT FROM 'en-MY' OR p_report->>'geography' IS DISTINCT FROM 'MY'
 OR coalesce(p_report->>'state','') NOT IN('prepared','blocked') OR length(p_report::text)>=10500
 OR jsonb_typeof(p_report->'stages') IS DISTINCT FROM 'array' OR jsonb_typeof(p_report->'sources') IS DISTINCT FROM 'array'
 OR jsonb_typeof(p_report->'verifiedLinks') IS DISTINCT FROM 'array' OR jsonb_typeof(p_report->'styleFlags') IS DISTINCT FROM 'array'
 THEN RAISE EXCEPTION 'article_runtime_report_invalid'; END IF;
 observed=(p_report->>'observedAt')::timestamptz;
 IF observed IS NULL OR observed>clock_timestamp()+interval '1 minute' OR observed<clock_timestamp()-interval '2 minutes' OR jsonb_array_length(p_report->'sources')>4 THEN RAISE EXCEPTION 'article_runtime_report_invalid'; END IF;
 SELECT array_agg(x->>'name' ORDER BY x->>'name') INTO actual FROM jsonb_array_elements(p_report->'stages') x;
 IF actual IS DISTINCT FROM ARRAY['brief_and_intent','cannibalization','fact_check','humanizer','image_accessibility','independent_editorial_review','internal_linking','localization','metadata_schema','originality','research','source_verification']
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_report->'stages') x WHERE coalesce(x->>'state','') NOT IN('passed','blocked','pending') OR
  (x->>'name' IN('fact_check','independent_editorial_review')) IS DISTINCT FROM (x->>'state'='pending')) THEN RAISE EXCEPTION 'article_runtime_stages_invalid'; END IF;
 inventory=public.omni_article_runtime_inventory(a);
 FOR s IN SELECT * FROM jsonb_array_elements(p_report->'sources') LOOP
  IF coalesce(s->>'url','') !~ '^https://[^[:space:]?#@]+$' OR s->>'status' IS DISTINCT FROM '200' OR coalesce(s->>'digest','') !~ '^[0-9a-f]{64}$' OR coalesce(s->>'kind','') NOT IN('internal_route','reviewed_authority')
   OR length(coalesce(s->>'excerpt','')) NOT BETWEEN 100 AND 1000 OR length(coalesce(s->>'scope','')) NOT BETWEEN 10 AND 600
   OR s->>'observedAt' IS NULL OR (s->>'observedAt')::timestamptz NOT BETWEEN clock_timestamp()-interval '1 day' AND clock_timestamp()+interval '1 minute'
  THEN RAISE EXCEPTION 'article_runtime_source_invalid'; END IF;
  IF s->>'kind'='internal_route' THEN
   IF NOT (inventory->'internalLinks' ? (s->>'url')) THEN RAISE EXCEPTION 'article_runtime_source_not_approved'; END IF;
  ELSIF (clock_timestamp() AT TIME ZONE 'UTC')::date NOT BETWEEN '2026-11-19'::date AND '2026-11-19'::date+90
   OR s->>'url' NOT IN('https://www.fifatrainingcentre.com/en/environment/resources/futsal/futsal-coaching-manual.php','https://www.fifatrainingcentre.com/en/practice/grassroots.php','https://www.uefa.com/futsaleuro/news/02a1-1fb24e8f7cf0-770f187e1dd7-1000--football-vs-futsal-the-key-differences/')
  THEN RAISE EXCEPTION 'article_runtime_source_not_approved'; END IF;
 END LOOP;
 IF a.product_id IS NOT NULL THEN SELECT 'https://ilwirsports.app/product/'||slug INTO canonical FROM public.products WHERE id=a.product_id; END IF;
 SELECT array_agg(DISTINCT url ORDER BY url) INTO expected FROM (SELECT source_row.value->>'url' url FROM jsonb_array_elements(p_report->'sources') source_row(value) UNION SELECT canonical WHERE canonical IS NOT NULL) urls;
 SELECT array_agg(DISTINCT value ORDER BY value) INTO actual FROM jsonb_array_elements_text(p_report->'verifiedLinks');
 IF actual IS DISTINCT FROM expected THEN RAISE EXCEPTION 'article_runtime_links_invalid'; END IF;
 computed=NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p_report->'stages') x WHERE x->>'state'='blocked');
 IF (p_report->>'state'='prepared') IS DISTINCT FROM computed THEN RAISE EXCEPTION 'article_runtime_state_invalid'; END IF;
 IF computed AND (inventory->'complete' IS DISTINCT FROM 'true'::jsonb OR (inventory->>'similarity')::numeric>=0.35
 OR inventory->'duplicateIdentity'='true'::jsonb OR inventory->'competingIntent'='true'::jsonb OR p_report->'styleFlags' IS DISTINCT FROM '[]'::jsonb)
 THEN RAISE EXCEPTION 'article_runtime_database_gate_failed'; END IF;
 INSERT INTO public.article_runtime_evidence(article_id,article_version,content_digest,fingerprint,report,observed_at,expires_at)
 VALUES(a.id,a.updated_at,public.omni_article_runtime_digest(a),p_report->>'fingerprint',p_report,observed,observed+CASE WHEN computed THEN interval '1 day' ELSE interval '15 minutes' END)
 ON CONFLICT(article_id) DO UPDATE SET article_version=excluded.article_version,content_digest=excluded.content_digest,fingerprint=excluded.fingerprint,report=excluded.report,observed_at=excluded.observed_at,expires_at=excluded.expires_at;
 RETURN true;
END $$;

CREATE FUNCTION public.omni_article_runtime_valid(a public.articles,p_version timestamptz DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE r public.article_runtime_evidence; inventory jsonb;
BEGIN
 SELECT * INTO r FROM public.article_runtime_evidence WHERE article_id=a.id AND article_version=coalesce(p_version,a.updated_at)
 AND content_digest=public.omni_article_runtime_digest(a) AND expires_at>clock_timestamp() AND report->>'state'='prepared';
 IF NOT FOUND THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(r.report->'sources') s WHERE s->>'kind'='reviewed_authority'
  AND (clock_timestamp() AT TIME ZONE 'UTC')::date NOT BETWEEN '2026-11-19'::date AND '2026-11-19'::date+90) THEN RETURN false; END IF;
 inventory=public.omni_article_runtime_inventory(a);
 RETURN inventory->'complete'='true'::jsonb AND (inventory->>'similarity')::numeric<0.35
 AND inventory->'duplicateIdentity'='false'::jsonb AND inventory->'competingIntent'='false'::jsonb;
END $$;

CREATE FUNCTION public.omni_article_runtime_review_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE a public.articles; runtime public.article_runtime_evidence;
BEGIN
 IF NEW.state<>'passed' OR NOT EXISTS(SELECT 1 FROM public.omni_article_skill_policy WHERE id AND runtime_enabled) THEN RETURN NEW; END IF;
 SELECT * INTO a FROM public.articles WHERE id=NEW.article_id AND updated_at=NEW.article_version;
 SELECT * INTO runtime FROM public.article_runtime_evidence WHERE article_id=NEW.article_id;
 IF a.id IS NULL OR NOT public.omni_article_runtime_valid(a) OR NEW.review->'runtime'->>'version' IS DISTINCT FROM 'ilwir-article-runtime-1'
 OR NEW.review->'runtime'->>'fingerprint' IS DISTINCT FROM runtime.fingerprint OR NEW.review->'runtime'->'styleFlags' IS DISTINCT FROM '[]'::jsonb
 OR NEW.review->'runtime'->>'sourceCoverage' IS DISTINCT FROM 'supported' THEN RAISE EXCEPTION 'article_runtime_review_required'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER omni_article_runtime_review_guard BEFORE INSERT OR UPDATE OF state ON public.article_skill_receipts
 FOR EACH ROW EXECUTE FUNCTION public.omni_article_runtime_review_guard();

CREATE FUNCTION public.omni_article_runtime_publication_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE version timestamptz; runtime public.article_runtime_evidence;
BEGIN
 IF NEW.status::text<>'published' OR NEW.metadata->'auto' IS DISTINCT FROM 'true'::jsonb OR NEW.metadata->'manual_lock'='true'::jsonb
 OR NEW.metadata->>'article_agent' NOT IN('product','hub') OR NOT EXISTS(SELECT 1 FROM public.omni_article_skill_policy WHERE id AND runtime_enabled) THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN version=OLD.updated_at; ELSE version=NEW.updated_at; END IF;
 SELECT * INTO runtime FROM public.article_runtime_evidence WHERE article_id=NEW.id;
 IF NOT public.omni_article_runtime_valid(NEW,version) OR NOT EXISTS(SELECT 1 FROM public.article_skill_receipts r WHERE r.id::text=NEW.metadata->>'article_skill_receipt_id'
  AND r.article_id=NEW.id AND r.article_version=version AND r.state='passed' AND r.review->'runtime'->>'fingerprint'=runtime.fingerprint
  AND r.review->'runtime'->'styleFlags'='[]'::jsonb AND r.review->'runtime'->>'sourceCoverage'='supported') THEN RAISE EXCEPTION 'article_runtime_publication_required'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER omni_article_runtime_publication_guard BEFORE INSERT OR UPDATE OF status,published_at ON public.articles
 FOR EACH ROW EXECUTE FUNCTION public.omni_article_runtime_publication_guard();

REVOKE ALL ON FUNCTION public.omni_article_runtime_shingles(text),public.omni_article_runtime_corpus_capture(),public.omni_article_runtime_digest(public.articles),public.omni_article_runtime_inventory(public.articles),public.omni_article_runtime_valid(public.articles,timestamptz),public.omni_article_runtime_review_guard(),public.omni_article_runtime_publication_guard() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.omni_article_runtime_context(uuid,timestamptz),public.omni_article_runtime_record(uuid,uuid,timestamptz,jsonb),public.omni_article_runtime_corpus_backfill(integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omni_article_runtime_context(uuid,timestamptz),public.omni_article_runtime_record(uuid,uuid,timestamptz,jsonb),public.omni_article_runtime_corpus_backfill(integer) TO service_role;
-- Product-only fallback remains strict until an exact current private source
-- receipt validates the additional link. Other catalog/hero/quality gates stay.
CREATE FUNCTION public.omni_article_runtime_link_allowed(a public.articles,p_href text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM public.omni_article_skill_policy p,public.article_runtime_evidence r
 WHERE p.id AND p.enabled AND p.pipeline_enabled AND p.runtime_enabled AND r.article_id=a.id
 AND r.content_digest=public.omni_article_runtime_digest(a) AND r.expires_at>clock_timestamp()
 AND r.report->>'state'='prepared' AND r.report->'verifiedLinks' ? CASE WHEN p_href LIKE '/%' AND p_href NOT LIKE '//%' THEN 'https://ilwirsports.app'||p_href ELSE p_href END)
$$;
REVOKE ALL ON FUNCTION public.omni_article_runtime_link_allowed(public.articles,text) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.omni_article_skill_database_gate(a public.articles)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=public,pg_temp AS $$
DECLARE p public.products; words int; duplicate_paragraphs int; duplicate_headings int; invalid_links int; link_count int; claim_count int; hero_ok boolean;
BEGIN
 SELECT * INTO p FROM public.products WHERE id=a.product_id;
 IF NOT FOUND THEN RETURN jsonb_build_object('pass',false,'reason','source_missing'); END IF;
 SELECT count(*) INTO words FROM regexp_split_to_table(trim(coalesce(a.body_md,'')), '\s+') w WHERE w<>'';
 WITH paragraphs AS(SELECT trim(regexp_replace(lower(x),'[^[:alnum:]]+',' ','g')) s FROM regexp_split_to_table(coalesce(a.body_md,''),'\n[[:space:]]*\n') x),
 meaningful AS(SELECT s FROM paragraphs WHERE cardinality(regexp_split_to_array(s,' +'))>=12)
 SELECT count(*)-count(DISTINCT s) INTO duplicate_paragraphs FROM meaningful;
 WITH headings AS(SELECT trim(regexp_replace(lower(x[1]),'[^[:alnum:]]+',' ','g')) s FROM regexp_matches(coalesce(a.body_md,''),'^#{2,4}[[:blank:]]+([^\n]+)$','gn') x)
 SELECT count(*)-count(DISTINCT s) INTO duplicate_headings FROM headings;
 SELECT count(*) FILTER(WHERE x[1] NOT IN('/product/'||p.slug,'https://ilwirsports.app/product/'||p.slug) AND x[1] NOT LIKE '#%' AND NOT public.omni_article_runtime_link_allowed(a,x[1])),
 count(*) FILTER(WHERE x[1] IN('/product/'||p.slug,'https://ilwirsports.app/product/'||p.slug))
 INTO invalid_links,link_count FROM regexp_matches(coalesce(a.body_md,''),'\]\(([^[:space:])]+)','g') x;
 SELECT count(*) INTO claim_count FROM regexp_matches(concat_ws(' ',a.title,a.body_md,a.faq::text),
 '\m(UPF[[:space:]]*[0-9]+|[0-9]+[[:space:]]*GSM|[0-9]+[[:space:]]*%[[:space:]]*(cotton|polyester|spandex|nylon)|[0-9]+[- ]way[[:space:]]*stretch|moisture[- ]wicking|quick[- ]dry|anti[- ]odou?r|UV protection|waterproof|sweatproof|flat seams|compression fit|certified|laboratory.tested|guaranteed delivery|ships? in [0-9]+ days)\M','gi') x
 WHERE strpos(lower(concat_ws(' ',p.title,p.description)),lower(x[1]))=0;
 hero_ok=a.hero_url IS NOT NULL AND a.hero_url ~* '^https://[^ /]+/[^ ]+\.(png|jpe?g|webp|avif)([?#]|$)'
 AND a.hero_url !~* '/(icon-[0-9]+|favicon|logo)(\.[a-z0-9]+)?([?#]|$)'
 AND (a.hero_url=p.thumb_url OR a.hero_url=p.primary_media OR EXISTS(SELECT 1 FROM public.product_images i WHERE i.product_id=p.id AND i.url=a.hero_url));
 RETURN jsonb_build_object('pass',coalesce(words>=300 AND duplicate_paragraphs=0 AND duplicate_headings=0 AND invalid_links=0 AND link_count>0 AND claim_count=0 AND hero_ok,false),
 'word_count',words,'duplicate_paragraphs',duplicate_paragraphs,'duplicate_headings',duplicate_headings,'invalid_links',invalid_links,'canonical_links',link_count,'unsupported_claims',claim_count,'approved_hero',coalesce(hero_ok,false));
END $$;
-- Reconcile disjoint, current, first-publication capacity. This is an upper
-- bound assuming every remaining review succeeds; it never promises output.
CREATE OR REPLACE FUNCTION public.omni_article_publication_day(p_day date)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE p jsonb; target int; published int; verified int; generated int; rejected int; attempted int; gen_remaining int; review_remaining int; backlog int; reviewable int; active_reviews int; shortfall int; verify_shortfall int; closed boolean; full_window boolean; today date:=(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
BEGIN
 IF p_day IS NULL OR p_day>today OR p_day<today-31 THEN RAISE EXCEPTION 'article_publication_day_invalid'; END IF;
 SELECT pipeline_policy INTO p FROM public.omni_article_skill_policy WHERE id;
 SELECT coalesce((evidence->>'target')::int,(p->>'publicationTarget')::int) INTO target FROM public.article_agent_daily_reconciliations WHERE run_day=p_day;
 target=coalesce(target,(p->>'publicationTarget')::int);
 SELECT count(*),count(*) FILTER(WHERE public_verified_at IS NOT NULL) INTO published,verified
 FROM public.article_agent_publication_receipts WHERE history_known AND qualified AND first_publication_day=p_day;
 SELECT count(*) FILTER(WHERE kind IN('product','hub') AND provider_started_at IS NOT NULL),count(DISTINCT result_article_id) FILTER(WHERE kind IN('product','hub')),
 greatest(0,(p->>'generationAttempts')::int-count(*) FILTER(WHERE kind IN('product','hub'))),
 greatest(0,(p->>'reviewAttempts')::int-count(*) FILTER(WHERE kind='review'))
 INTO attempted,generated,gen_remaining,review_remaining FROM public.article_agent_runs WHERE run_day=p_day;
 SELECT count(*) INTO rejected FROM (
   SELECT article_id FROM public.article_skill_receipts WHERE state IN('blocked','rejected')
   AND (coalesce(finished_at,created_at) AT TIME ZONE 'Asia/Kuala_Lumpur')::date=p_day
   UNION SELECT result_article_id FROM public.article_agent_runs WHERE run_day=p_day AND kind IN('product','hub')
   AND status='skipped' AND result_article_id IS NOT NULL AND detail LIKE '%"blocked":%'
 ) rejected_articles;
 WITH eligible AS (SELECT r.article_id,coalesce(bool_or(r.state='passed' AND (NOT EXISTS(SELECT 1 FROM public.omni_article_skill_policy WHERE id AND runtime_enabled) OR (public.omni_article_runtime_valid(a) AND r.review->'runtime'->>'fingerprint'=(SELECT fingerprint FROM public.article_runtime_evidence WHERE article_id=a.id)))),false) passed,bool_or(r.state='reviewing' AND r.lease_until>clock_timestamp() AND EXISTS(SELECT 1 FROM public.article_agent_runs b WHERE b.id=r.budget_run_id AND b.status='claimed')) reviewing
 FROM public.article_skill_receipts r JOIN public.articles a ON a.id=r.article_id
 JOIN public.article_agent_publication_receipts first_receipt ON first_receipt.article_id=a.id AND first_receipt.history_known AND first_receipt.first_published_at IS NULL
 WHERE r.state IN('passed','queued','reviewing','retry_wait') AND a.status::text='draft' AND a.updated_at=r.article_version AND public.omni_article_skill_digest(a)=r.content_digest
 AND a.metadata->'auto'='true'::jsonb AND a.metadata->'manual_lock' IS DISTINCT FROM 'true'::jsonb
 AND CASE WHEN r.registry_version='2.0.0' THEN public.omni_article_editorial_source(a)=r.source_fingerprint AND public.omni_article_editorial_database_gate(a)
 ELSE public.omni_article_source_binding(a.product_id)=a.metadata->'source_binding'
 AND public.omni_article_source_binding(a.product_id)->>'fingerprint'=r.source_fingerprint AND public.omni_article_skill_database_gate(a)->'pass'='true'::jsonb END
 GROUP BY r.article_id) SELECT count(*) FILTER(WHERE passed),count(*) FILTER(WHERE NOT passed AND NOT reviewing),count(*) FILTER(WHERE NOT passed AND reviewing) INTO backlog,reviewable,active_reviews FROM eligible;
 shortfall=greatest(0,target-published);verify_shortfall=greatest(0,target-verified);closed=p_day<today;
 full_window=closed AND EXISTS(SELECT 1 FROM public.article_agent_policy_windows w WHERE w.policy_version=p->>'version'
 AND w.started_at <= (p_day::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')
 AND coalesce(w.ended_at,clock_timestamp()) >= ((p_day+1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur'));
 IF closed THEN gen_remaining=0;review_remaining=0;backlog=0;reviewable=0;active_reviews=0; END IF;
 RETURN jsonb_build_object('day',p_day,'timeZone','Asia/Kuala_Lumpur','policyVersion',p->>'version','target',target,
   'attempted',attempted,'generated',generated,'rejected',rejected,'published',published,'publiclyVerified',verified,'verifiedBacklog',backlog,'reviewableBacklog',reviewable,'activeReviewBacklog',active_reviews,
   'generationRemaining',gen_remaining,'reviewRemaining',review_remaining,'shortfall',shortfall,'publicVerificationShortfall',verify_shortfall,
   'minimumGenerationDeficit',greatest(0,shortfall-backlog-active_reviews-reviewable-gen_remaining),'minimumReviewDeficit',greatest(0,shortfall-backlog-active_reviews-review_remaining),
   'optimisticMaximumPublications',published+backlog+active_reviews+least(reviewable+gen_remaining,review_remaining),
   'unavoidablePublicationDeficit',greatest(0,target-published-backlog-active_reviews-least(reviewable+gen_remaining,review_remaining)),
   'completeDay',closed,'fullDayObserved',full_window,'accepted',closed AND full_window AND verify_shortfall=0,'spendingEvidence','attempt_caps_only_cost_unavailable',
   'alert',CASE WHEN shortfall>0 THEN 'target_shortfall' WHEN verify_shortfall>0 THEN 'public_verification_shortfall' ELSE 'none' END);
END $$;

ALTER TABLE public.omni_article_skill_policy ADD COLUMN shortfall_alerts_enabled boolean NOT NULL DEFAULT false;
CREATE TABLE public.article_agent_shortfall_alerts(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),run_day date NOT NULL,admin_user_id uuid NOT NULL,
 recipient_hash text NOT NULL CHECK(recipient_hash ~ '^[0-9a-f]{64}$'),
 lease uuid NOT NULL DEFAULT gen_random_uuid(),lease_until timestamptz NOT NULL DEFAULT clock_timestamp()+interval '2 minutes',
 state text NOT NULL DEFAULT 'claimed' CHECK(state IN('claimed','provider_started','provider_accepted','suppressed','uncertain','authority_changed')),
 evidence jsonb NOT NULL,provider_started_at timestamptz,finished_at timestamptz,
 UNIQUE(run_day,admin_user_id),UNIQUE(run_day,recipient_hash)
);
ALTER TABLE public.article_agent_shortfall_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.article_agent_shortfall_alerts FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.article_agent_shortfall_alerts TO service_role;

CREATE FUNCTION public.omni_article_shortfall_claim()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE day date:=(clock_timestamp() AT TIME ZONE 'Asia/Kuala_Lumpur')::date-1; evidence jsonb; u record; r public.article_agent_shortfall_alerts;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.omni_article_skill_policy WHERE id AND enabled AND pipeline_enabled AND shortfall_alerts_enabled) THEN RETURN NULL; END IF;
 -- The unique receipt is retained even if a worker dies after transport start.
 UPDATE public.article_agent_shortfall_alerts SET state='uncertain',finished_at=clock_timestamp()
 WHERE state IN('claimed','provider_started') AND lease_until<clock_timestamp();
 evidence=public.omni_article_publication_day(day);
 IF evidence->'completeDay' IS DISTINCT FROM 'true'::jsonb OR evidence->'fullDayObserved' IS DISTINCT FROM 'true'::jsonb OR evidence->>'alert'='none' THEN RETURN NULL; END IF;
 INSERT INTO public.article_agent_daily_reconciliations(run_day,evidence) VALUES(day,evidence)
 ON CONFLICT(run_day) DO UPDATE SET evidence=excluded.evidence,reconciled_at=clock_timestamp();
 FOR u IN SELECT x.id,lower(trim(x.email)) email FROM auth.users x
 WHERE x.email_confirmed_at IS NOT NULL AND x.email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
 AND EXISTS(SELECT 1 FROM public.user_roles roles WHERE roles.user_id=x.id AND roles.role::text IN('admin','super_admin'))
 AND NOT EXISTS(SELECT 1 FROM public.article_agent_shortfall_alerts sent WHERE sent.run_day=day AND (sent.admin_user_id=x.id OR sent.recipient_hash=encode(sha256(convert_to(lower(trim(x.email)),'UTF8')),'hex')))
 ORDER BY x.id LIMIT 5 LOOP
  INSERT INTO public.article_agent_shortfall_alerts(run_day,admin_user_id,recipient_hash,evidence)
  VALUES(day,u.id,encode(sha256(convert_to(u.email,'UTF8')),'hex'),evidence) ON CONFLICT DO NOTHING RETURNING * INTO r;
  IF FOUND THEN RETURN jsonb_build_object('id',r.id,'lease',r.lease,'recipientHash',r.recipient_hash,'recipientEmail',u.email,'evidence',r.evidence); END IF;
 END LOOP;
 RETURN NULL;
END $$;

CREATE FUNCTION public.omni_article_shortfall_start(p_id uuid,p_lease uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE r public.article_agent_shortfall_alerts;
BEGIN
 SELECT * INTO r FROM public.article_agent_shortfall_alerts WHERE id=p_id AND lease=p_lease AND state='claimed' AND lease_until>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.omni_article_skill_policy WHERE id AND enabled AND pipeline_enabled AND shortfall_alerts_enabled)
 OR NOT EXISTS(SELECT 1 FROM auth.users u JOIN public.user_roles roles ON roles.user_id=u.id
 WHERE u.id=r.admin_user_id AND roles.role::text IN('admin','super_admin') AND u.email_confirmed_at IS NOT NULL
 AND encode(sha256(convert_to(lower(trim(u.email)),'UTF8')),'hex')=r.recipient_hash)
 OR public.omni_article_publication_day(r.run_day)->>'alert'='none'
 THEN UPDATE public.article_agent_shortfall_alerts SET state='authority_changed',finished_at=clock_timestamp() WHERE id=r.id;RETURN false;END IF;
 UPDATE public.article_agent_shortfall_alerts SET state='provider_started',provider_started_at=clock_timestamp() WHERE id=r.id;
 RETURN true;
END $$;
CREATE FUNCTION public.omni_article_shortfall_finish(p_id uuid,p_lease uuid,p_outcome text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF p_outcome IS NULL OR p_outcome NOT IN('provider_accepted','suppressed','uncertain') THEN RAISE EXCEPTION 'article_shortfall_outcome_invalid'; END IF;
 UPDATE public.article_agent_shortfall_alerts SET state=p_outcome,finished_at=clock_timestamp()
 WHERE id=p_id AND lease=p_lease AND state='provider_started';RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.omni_article_shortfall_claim(),public.omni_article_shortfall_start(uuid,uuid),public.omni_article_shortfall_finish(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omni_article_shortfall_claim(),public.omni_article_shortfall_start(uuid,uuid),public.omni_article_shortfall_finish(uuid,uuid,text) TO service_role;

-- Periodic research stays in the existing private article planning memory.
-- One bounded observation per maintenance tick; no new schedule or paid AI.
ALTER TABLE public.article_agent_memory ADD COLUMN runtime_evidence jsonb;
CREATE FUNCTION public.omni_article_runtime_observation_claim(p_lease uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE day date:=(clock_timestamp() AT TIME ZONE 'Asia/Kuala_Lumpur')::date; key text; kind text; period text; existing public.article_agent_memory; found_key text;
BEGIN
 PERFORM 1 FROM public.omni_article_skill_policy WHERE id AND enabled AND pipeline_enabled AND runtime_enabled AND pipeline_lease=p_lease AND pipeline_lease_until>clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RETURN NULL;END IF;
 FOR kind,period IN SELECT * FROM (VALUES('daily',day::text),('weekly',(day-((extract(isodow FROM day)::int)-1))::text),('monthly',to_char(day,'YYYY-MM'))) periods LOOP
  key='research:runtime_'||kind||'_'||period;
  INSERT INTO public.article_agent_memory(topic_key,kind,state,last_action,checked_at,next_review_at,runtime_evidence)
  VALUES(key,'research','research','runtime_observation_claimed',clock_timestamp(),clock_timestamp()+interval '6 hours',jsonb_build_object('attempts',1,'lease',p_lease,'period',period,'kind',kind)) ON CONFLICT DO NOTHING RETURNING topic_key INTO found_key;
  IF found_key IS NULL THEN
   UPDATE public.article_agent_memory SET checked_at=clock_timestamp(),next_review_at=clock_timestamp()+interval '6 hours',
    runtime_evidence=runtime_evidence||jsonb_build_object('lease',p_lease,'attempts',(runtime_evidence->>'attempts')::int+1)
   WHERE topic_key=key AND last_action='runtime_observation_claimed' AND next_review_at<clock_timestamp() AND (runtime_evidence->>'attempts')::int<3 RETURNING topic_key INTO found_key;
  END IF;
  IF found_key IS NOT NULL THEN RETURN jsonb_build_object('key',key,'kind',kind,'period',period,'inventory',
   (SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'url','https://ilwirsports.app/blog/'||a.slug,'title',a.title,'owned',a.metadata->'auto'='true'::jsonb AND a.metadata->'manual_lock' IS DISTINCT FROM 'true'::jsonb,'publishedAt',a.published_at,'heroUrl',a.hero_url)),'[]'::jsonb) FROM (SELECT * FROM public.articles WHERE status::text='published' ORDER BY id LIMIT 1001) a),
   'technical',public.omni_article_publication_day(day-1)); END IF;
 END LOOP;
 RETURN NULL;
END $$;
CREATE FUNCTION public.omni_article_runtime_observation_finish(p_lease uuid,p_key text,p_evidence jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF p_key !~ '^research:runtime_(daily|weekly|monthly)_[0-9-]{7,10}$' OR p_evidence->>'version' IS DISTINCT FROM 'ilwir-article-runtime-1'
 OR jsonb_typeof(p_evidence) IS DISTINCT FROM 'object' OR length(p_evidence::text)>24000 THEN RAISE EXCEPTION 'article_runtime_observation_invalid'; END IF;
 UPDATE public.article_agent_memory SET runtime_evidence=runtime_evidence||p_evidence,last_action='runtime_observation_recorded',checked_at=clock_timestamp(),next_review_at=NULL
 WHERE topic_key=p_key AND runtime_evidence->>'lease'=p_lease::text AND last_action='runtime_observation_claimed';RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.omni_article_runtime_observation_claim(uuid),public.omni_article_runtime_observation_finish(uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omni_article_runtime_observation_claim(uuid),public.omni_article_runtime_observation_finish(uuid,text,jsonb) TO service_role;
-- Only exact public article destinations sharing meaningful catalog title
-- terms are proposed; the server must still fetch and bind each destination.
CREATE FUNCTION public.omni_article_runtime_link_candidates(p_product uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('url',url,'title',title)),'[]'::jsonb) FROM (
  SELECT 'https://ilwirsports.app/blog/'||a.slug url,a.title
  FROM public.articles a JOIN public.products p ON p.id=p_product
  WHERE EXISTS(SELECT 1 FROM public.omni_article_skill_policy WHERE id AND enabled AND pipeline_enabled AND runtime_enabled)
  AND a.status::text='published' AND a.metadata->'indexable' IS DISTINCT FROM 'false'::jsonb AND a.product_id IS DISTINCT FROM p.id
  AND a.slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND EXISTS(SELECT 1 FROM regexp_split_to_table(lower(p.title),'[^a-z0-9]+') word
    WHERE length(word)>=5 AND word NOT IN('ilwir','sports','guide','training') AND lower(a.title) LIKE '%'||word||'%')
  ORDER BY a.id LIMIT 2
 ) candidates
$$;
REVOKE ALL ON FUNCTION public.omni_article_runtime_link_candidates(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omni_article_runtime_link_candidates(uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.omni_article_pipeline_pending_editorial(p_passed boolean,p_limit integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE rows jsonb;
BEGIN
 IF p_limit IS NULL OR p_limit NOT BETWEEN 0 AND 3 OR p_passed IS NULL THEN RAISE EXCEPTION 'article_pending_limit_invalid'; END IF;
 SELECT coalesce(jsonb_agg(candidate.row),'[]'::jsonb) INTO rows FROM (
   SELECT to_jsonb(a)||jsonb_build_object('receipt_id',r.id) AS row
   FROM public.articles a LEFT JOIN LATERAL (
     SELECT sr.id,sr.state FROM public.article_skill_receipts sr WHERE sr.article_id=a.id
     AND sr.article_version=a.updated_at AND sr.registry_version='2.0.0'
     AND sr.content_digest=public.omni_article_skill_digest(a) AND sr.source_fingerprint=public.omni_article_editorial_source(a)
     AND (NOT EXISTS(SELECT 1 FROM public.omni_article_skill_policy WHERE id AND runtime_enabled) OR (public.omni_article_runtime_valid(a) AND sr.deterministic->'worker_observation'->'runtime'->>'fingerprint'=(SELECT fingerprint FROM public.article_runtime_evidence WHERE article_id=a.id)))
     ORDER BY sr.created_at,sr.id LIMIT 1
   ) r ON true
   WHERE a.status::text='draft' AND a.metadata->'auto'='true'::jsonb AND a.metadata->>'article_agent'='hub'
   AND a.metadata->'manual_lock'='false'::jsonb AND public.omni_article_editorial_database_gate(a)
   AND CASE WHEN p_passed THEN r.state='passed' ELSE r.id IS NULL AND a.metadata->>'autopilot_status'='queued_independent_review' END
   ORDER BY a.updated_at,a.id LIMIT p_limit
 ) candidate;
 RETURN rows;
END $$;

CREATE OR REPLACE FUNCTION public.omni_article_pipeline_claim()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE p public.omni_article_skill_policy; expired public.article_skill_receipts; stage text; today date:=(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date; gen_used int; review_used int; hero_used int; review_pending boolean; hero_pending boolean;
BEGIN
 SELECT * INTO p FROM public.omni_article_skill_policy WHERE id FOR UPDATE SKIP LOCKED;
 IF NOT FOUND OR NOT p.pipeline_enabled OR NOT p.enabled OR p.pipeline_lease_until>clock_timestamp() THEN RETURN NULL; END IF;
 -- A previous provider call may have consumed credits even if the process
 -- vanished. Expiry records failure, and never releases its daily slot.
 UPDATE public.article_agent_runs SET status='failed',finished_at=clock_timestamp(),detail='pipeline_lease_expired_outcome_uncertain'
 WHERE pipeline_lease=p.pipeline_lease AND status='claimed';
 -- Recovery must precede stage selection. An expired reviewing receipt can be
 -- the only remaining work after writing is exhausted; it must not depend on
 -- a different queued review making the review stage reachable first.
 FOR expired IN SELECT * FROM public.article_skill_receipts WHERE state='reviewing' AND lease_until<=clock_timestamp() ORDER BY lease_until,id LIMIT 10 FOR UPDATE SKIP LOCKED LOOP
   UPDATE public.article_agent_runs SET status='failed',finished_at=clock_timestamp(),detail='article_skill_review_lease_expired'
   WHERE id=expired.budget_run_id AND status='claimed';
   UPDATE public.article_skill_receipts SET state=CASE WHEN attempts>=(p.pipeline_policy->>'retryLimit')::int THEN 'failed' ELSE 'retry_wait' END,lease_token=NULL,lease_until=NULL,
     available_at=clock_timestamp()+interval '1 hour',finished_at=CASE WHEN attempts>=(p.pipeline_policy->>'retryLimit')::int THEN clock_timestamp() ELSE NULL END WHERE id=expired.id;
 END LOOP;
 IF p.runtime_enabled THEN
  WITH invalid AS (
   SELECT r.id FROM public.article_skill_receipts r JOIN public.articles a ON a.id=r.article_id
   LEFT JOIN public.article_runtime_evidence e ON e.article_id=a.id
   WHERE r.state IN('queued','retry_wait') AND (NOT public.omni_article_runtime_valid(a)
    OR r.deterministic->'worker_observation'->'runtime'->>'fingerprint' IS DISTINCT FROM e.fingerprint)
   ORDER BY r.created_at,r.id LIMIT 20 FOR UPDATE OF r SKIP LOCKED
  ) UPDATE public.article_skill_receipts SET state='stale',finished_at=clock_timestamp() WHERE id IN(SELECT id FROM invalid);
 END IF;
 SELECT count(*) FILTER(WHERE kind IN('product','hub')),count(*) FILTER(WHERE kind='review'),count(*) FILTER(WHERE kind='hero')
 INTO gen_used,review_used,hero_used FROM public.article_agent_runs WHERE run_day=today;
 review_pending=EXISTS(SELECT 1 FROM public.article_skill_receipts WHERE state IN('queued','retry_wait') AND available_at<=clock_timestamp() AND attempts<(p.pipeline_policy->>'retryLimit')::int);
 hero_pending=EXISTS(SELECT 1 FROM public.articles WHERE status::text IN('draft','scheduled') AND hero_url IS NULL AND metadata->'auto'='true'::jsonb AND metadata->'manual_lock' IS DISTINCT FROM 'true'::jsonb);
 stage=CASE
   WHEN hero_pending AND hero_used<(p.pipeline_policy->>'heroAttempts')::int AND mod(p.pipeline_turn,6)=5 THEN 'hero'
   WHEN review_pending AND review_used<(p.pipeline_policy->>'reviewAttempts')::int
     AND (p.pipeline_last_stage IS DISTINCT FROM 'review' OR gen_used>=(p.pipeline_policy->>'generationAttempts')::int) THEN 'review'
   WHEN gen_used<(p.pipeline_policy->>'generationAttempts')::int THEN 'generation'
   WHEN review_pending AND review_used<(p.pipeline_policy->>'reviewAttempts')::int THEN 'review'
   WHEN hero_pending AND hero_used<(p.pipeline_policy->>'heroAttempts')::int THEN 'hero'
   ELSE 'maintenance' END;
 UPDATE public.omni_article_skill_policy SET pipeline_turn=pipeline_turn+1,pipeline_last_stage=stage,
   pipeline_lease=gen_random_uuid(),pipeline_lease_until=clock_timestamp()+interval '3 minutes',pipeline_last_outcome='running'
 WHERE id RETURNING * INTO p;
 RETURN jsonb_build_object('policy',p.pipeline_policy,'stage',stage,'lease',p.pipeline_lease,'turn',p.pipeline_turn,
   'generationKind',CASE WHEN mod(gen_used,2)=0 THEN 'product' ELSE 'hub' END);
END $$;

COMMIT;

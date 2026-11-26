-- Candidate: depends on existing article_agent_runs slots and R4 article source fence.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
CREATE TABLE public.article_skill_receipts(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 article_id uuid NOT NULL REFERENCES public.articles(id) ON DELETE CASCADE,
 article_version timestamptz NOT NULL,
 fingerprint text NOT NULL CHECK(fingerprint ~ '^[0-9a-f]{64}$'),
 source_fingerprint text NOT NULL CHECK(source_fingerprint ~ '^[0-9a-f]{64}$'),
 content_digest text NOT NULL CHECK(content_digest ~ '^[0-9a-f]{64}$'),
 registry_version text NOT NULL CHECK(registry_version='1.0.0'),
 deterministic jsonb NOT NULL CHECK(jsonb_typeof(deterministic)='object' AND length(deterministic::text)<12000),
 state text NOT NULL CHECK(state IN ('queued','blocked','reviewing','retry_wait','passed','rejected','stale','failed')),
 attempts int NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 3),
 available_at timestamptz NOT NULL DEFAULT now(), lease_token uuid, lease_until timestamptz,
 budget_run_id uuid REFERENCES public.article_agent_runs(id),
 review jsonb, created_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz,
 UNIQUE(article_id,fingerprint,registry_version)
);
ALTER TABLE public.article_skill_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.article_skill_receipts FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON TABLE public.article_skill_receipts TO service_role;
-- Separate operator-owned activation, never inferred from mutable article metadata.
CREATE TABLE public.omni_article_skill_policy(id boolean PRIMARY KEY DEFAULT true CHECK(id),enabled boolean NOT NULL DEFAULT false);
INSERT INTO public.omni_article_skill_policy(id,enabled) VALUES(true,false);
ALTER TABLE public.omni_article_skill_policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.omni_article_skill_policy FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON TABLE public.omni_article_skill_policy TO service_role;
CREATE FUNCTION public.omni_article_skill_digest(a public.articles)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public,pg_temp AS $$
 SELECT encode(sha256(convert_to(jsonb_build_array(a.id,a.product_id,a.slug,a.title,a.body_md,a.faq,a.hero_url)::text,'UTF8')),'hex')
$$;
-- Independently derive a conservative SQL gate from locked DB rows. The worker
-- report is supplemental evidence only; neither an arbitrary pass bit nor a
-- fabricated score proves an external provider response.
CREATE FUNCTION public.omni_article_skill_database_gate(a public.articles)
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
 SELECT count(*) FILTER(WHERE x[1] NOT IN('/product/'||p.slug,'https://ilwirsports.app/product/'||p.slug) AND x[1] NOT LIKE '#%'),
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
REVOKE ALL ON FUNCTION public.omni_article_skill_digest(public.articles),public.omni_article_skill_database_gate(public.articles) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.omni_article_skill_enqueue(p_article uuid,p_version timestamptz,p_fingerprint text,p_source text,p_report jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE r public.article_skill_receipts; a public.articles; binding jsonb; computed_pass boolean; db_gate jsonb; report jsonb;
BEGIN
 IF jsonb_typeof(p_report->'pass') IS DISTINCT FROM 'boolean' OR p_report->>'fingerprint' IS DISTINCT FROM p_fingerprint
 OR p_report->>'version' IS DISTINCT FROM '1.0.0' THEN RAISE EXCEPTION 'invalid_skill_report'; END IF;
 IF jsonb_typeof(p_report->'results') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'invalid_skill_report'; END IF;
 IF jsonb_array_length(p_report->'results')<>3 OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_report->'results') x
 WHERE jsonb_typeof(x->'pass') IS DISTINCT FROM 'boolean' OR x->>'version' IS DISTINCT FROM '1.0.0')
 OR (SELECT array_agg(x->>'name' ORDER BY x->>'name') FROM jsonb_array_elements(p_report->'results') x)
 IS DISTINCT FROM ARRAY['editorial_originality','product_fact_check','source_and_link_check'] THEN RAISE EXCEPTION 'invalid_skill_report'; END IF;
 SELECT bool_and(x->'pass'='true'::jsonb) INTO computed_pass FROM jsonb_array_elements(p_report->'results') x;
 IF p_report->'pass' IS DISTINCT FROM to_jsonb(computed_pass) THEN RAISE EXCEPTION 'invalid_skill_report'; END IF;
 SELECT * INTO a FROM public.articles WHERE id=p_article AND updated_at=p_version AND status='draft'
 AND metadata->'auto'='true'::jsonb AND metadata->>'article_agent'='product' AND metadata->'manual_lock' IS DISTINCT FROM 'true'::jsonb
 AND metadata->'source_binding'->>'fingerprint'=p_source FOR SHARE NOWAIT;
 IF NOT FOUND THEN RETURN jsonb_build_object('state','stale'); END IF;
 binding=public.omni_article_source_binding(a.product_id);
 IF binding IS NULL OR binding IS DISTINCT FROM a.metadata->'source_binding' THEN RETURN jsonb_build_object('state','stale'); END IF;
 db_gate=public.omni_article_skill_database_gate(a);
 report=jsonb_build_object('worker_observation',p_report,'database_validation',db_gate);
 INSERT INTO public.article_skill_receipts(article_id,article_version,fingerprint,source_fingerprint,content_digest,registry_version,deterministic,state)
 VALUES(p_article,p_version,p_fingerprint,p_source,public.omni_article_skill_digest(a),'1.0.0',report,CASE WHEN computed_pass AND db_gate->'pass'='true'::jsonb THEN 'queued' ELSE 'blocked' END)
 ON CONFLICT(article_id,fingerprint,registry_version) DO NOTHING;
 SELECT * INTO r FROM public.article_skill_receipts WHERE article_id=p_article AND fingerprint=p_fingerprint AND registry_version='1.0.0';
 IF r.deterministic IS DISTINCT FROM report OR r.content_digest IS DISTINCT FROM public.omni_article_skill_digest(a) OR r.source_fingerprint IS DISTINCT FROM p_source THEN RAISE EXCEPTION 'skill_receipt_conflict'; END IF;
 RETURN to_jsonb(r);
END $$;

CREATE FUNCTION public.omni_article_skill_claim()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE r public.article_skill_receipts; b uuid; today date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.omni_article_skill_policy WHERE id AND enabled) THEN RETURN NULL; END IF;
 IF NOT pg_try_advisory_xact_lock(hashtextextended('ilwir.article.skill.review',0)) THEN RETURN NULL; END IF;
 -- Expired calls consume their original daily budget. Never re-use their slot.
 UPDATE public.article_agent_runs SET status='failed',finished_at=now(),detail='article_skill_review_lease_expired'
 WHERE status='claimed' AND id IN(SELECT budget_run_id FROM public.article_skill_receipts WHERE state='reviewing' AND lease_until<=now());
 UPDATE public.article_skill_receipts SET state=CASE WHEN attempts>=3 THEN 'failed' ELSE 'retry_wait' END,
 lease_token=NULL,lease_until=NULL,available_at=now()+interval '1 hour',finished_at=CASE WHEN attempts>=3 THEN now() ELSE NULL END
 WHERE state='reviewing' AND lease_until<=now();
 UPDATE public.article_skill_receipts r1 SET state='stale',finished_at=now()
 WHERE state IN ('queued','retry_wait') AND NOT EXISTS(SELECT 1 FROM public.articles a WHERE a.id=r1.article_id AND a.updated_at=r1.article_version AND a.status='draft'
 AND a.metadata->'manual_lock' IS DISTINCT FROM 'true'::jsonb AND a.metadata->'auto'='true'::jsonb AND a.metadata->>'article_agent'='product');
 SELECT * INTO r FROM public.article_skill_receipts WHERE state IN('queued','retry_wait') AND available_at<=now() AND attempts<3 ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RETURN NULL; END IF;
 INSERT INTO public.article_agent_runs(run_day,kind,slot,status) VALUES(today,'review',1,'claimed') ON CONFLICT(run_day,kind,slot) DO NOTHING RETURNING id INTO b;
 IF b IS NULL THEN RETURN NULL; END IF;
 UPDATE public.article_skill_receipts SET state='reviewing',attempts=attempts+1,lease_token=gen_random_uuid(),lease_until=now()+interval '5 minutes',budget_run_id=b WHERE id=r.id RETURNING * INTO r;
 RETURN to_jsonb(r);
END $$;

CREATE FUNCTION public.omni_article_skill_finish(p_id uuid,p_lease uuid,p_state text,p_review jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE r public.article_skill_receipts; next_state text; a public.articles; binding jsonb;
BEGIN
 SELECT * INTO r FROM public.article_skill_receipts WHERE id=p_id AND state='reviewing' AND lease_token=p_lease AND lease_until>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'skill_review_lease_lost'; END IF;
 IF p_state NOT IN('passed','rejected','stale','failed') OR jsonb_typeof(p_review) IS DISTINCT FROM 'object' OR length(p_review::text)>4000 THEN RAISE EXCEPTION 'invalid_skill_review'; END IF;
 IF p_state='passed' AND (NOT EXISTS(SELECT 1 FROM public.omni_article_skill_policy WHERE id AND enabled) OR jsonb_typeof(p_review->'score') IS DISTINCT FROM 'number' OR (p_review->>'score')::numeric NOT BETWEEN 90 AND 100 OR (p_review->>'score')::numeric<>trunc((p_review->>'score')::numeric)
 OR p_review->'critical' IS DISTINCT FROM '[]'::jsonb OR p_review->'quality' IS DISTINCT FROM '[]'::jsonb OR p_review->>'kind' IS DISTINCT FROM 'separate_model_review' OR p_review->>'model' IS DISTINCT FROM 'google/gemini-2.5-flash') THEN RAISE EXCEPTION 'skill_review_gate_failed'; END IF;
 SELECT * INTO a FROM public.articles WHERE id=r.article_id AND updated_at=r.article_version AND status='draft'
 AND metadata->'auto'='true'::jsonb AND metadata->>'article_agent'='product' AND metadata->'manual_lock' IS DISTINCT FROM 'true'::jsonb FOR SHARE NOWAIT;
 IF NOT FOUND OR public.omni_article_skill_digest(a) IS DISTINCT FROM r.content_digest THEN p_state='stale';
 ELSIF p_state IN ('passed','rejected') THEN
 binding=public.omni_article_source_binding(a.product_id);
 IF binding IS NULL OR binding IS DISTINCT FROM a.metadata->'source_binding' OR binding->>'fingerprint' IS DISTINCT FROM r.source_fingerprint OR public.omni_article_skill_database_gate(a)->'pass' IS DISTINCT FROM 'true'::jsonb THEN p_state='stale'; END IF;
 END IF;
 next_state=CASE WHEN p_state='failed' AND r.attempts<3 THEN 'retry_wait' ELSE p_state END;
 UPDATE public.article_agent_runs SET status=CASE WHEN p_state IN('passed','rejected') THEN 'completed' WHEN p_state='stale' THEN 'skipped' ELSE 'failed' END,
 finished_at=now(),detail='article_skill_review:'||p_state WHERE id=r.budget_run_id AND status='claimed';
 IF NOT FOUND THEN RAISE EXCEPTION 'skill_budget_receipt_missing'; END IF;
 UPDATE public.article_skill_receipts SET state=next_state,review=p_review,lease_token=NULL,lease_until=NULL,available_at=now()+interval '1 hour',
 finished_at=CASE WHEN next_state='retry_wait' THEN NULL ELSE now() END WHERE id=p_id RETURNING * INTO r;
 RETURN to_jsonb(r);
END $$;
REVOKE ALL ON FUNCTION public.omni_article_skill_enqueue(uuid,timestamptz,text,text,jsonb),public.omni_article_skill_claim(),public.omni_article_skill_finish(uuid,uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omni_article_skill_enqueue(uuid,timestamptz,text,text,jsonb),public.omni_article_skill_claim(),public.omni_article_skill_finish(uuid,uuid,text,jsonb) TO service_role;
CREATE FUNCTION public.omni_article_skill_publication_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE binding jsonb;
BEGIN
 IF NEW.status::text<>'published' OR NEW.metadata->'auto' IS DISTINCT FROM 'true'::jsonb
 OR NEW.metadata->>'article_agent' IS DISTINCT FROM 'product' OR NEW.metadata->'manual_lock'='true'::jsonb THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND OLD.status::text='published' AND OLD.published_at IS NOT DISTINCT FROM NEW.published_at THEN RETURN NEW; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.omni_article_skill_policy WHERE id AND enabled)
 AND NEW.metadata->'article_skill_review_required' IS DISTINCT FROM 'true'::jsonb
 AND NOT EXISTS(SELECT 1 FROM public.article_skill_receipts WHERE article_id=NEW.id) THEN RETURN NEW; END IF;
 IF TG_OP='INSERT' THEN RAISE EXCEPTION 'article_skill_publication_gate_failed'; END IF;
 IF OLD.status::text='published' AND OLD.published_at IS NOT DISTINCT FROM NEW.published_at THEN RETURN NEW; END IF;
 binding=public.omni_article_source_binding(NEW.product_id);
 IF binding IS DISTINCT FROM NEW.metadata->'source_binding' OR binding IS NULL THEN RAISE EXCEPTION 'article_skill_source_changed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.article_skill_receipts r WHERE r.id::text=NEW.metadata->>'article_skill_receipt_id'
 AND r.article_id=NEW.id AND r.article_version=OLD.updated_at AND r.state='passed'
 AND r.content_digest=public.omni_article_skill_digest(NEW) AND r.content_digest=public.omni_article_skill_digest(OLD)
 AND r.deterministic->'database_validation'->'pass'='true'::jsonb
 AND r.source_fingerprint=binding->>'fingerprint'
 AND r.review->'critical'='[]'::jsonb AND r.review->'quality'='[]'::jsonb
 AND NEW.body_md IS NOT DISTINCT FROM OLD.body_md AND NEW.title IS NOT DISTINCT FROM OLD.title
 AND NEW.hero_url IS NOT DISTINCT FROM OLD.hero_url AND NEW.faq IS NOT DISTINCT FROM OLD.faq) THEN
 RAISE EXCEPTION 'article_skill_publication_gate_failed'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.omni_article_skill_publication_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER omni_article_skill_publication_guard BEFORE INSERT OR UPDATE OF status,published_at ON public.articles
 FOR EACH ROW EXECUTE FUNCTION public.omni_article_skill_publication_guard();
COMMIT;

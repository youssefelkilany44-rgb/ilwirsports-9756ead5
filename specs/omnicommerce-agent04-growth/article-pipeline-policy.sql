-- Forward-only candidate. Agent05 reserves/applies after source + skill receipts.
-- Extends the existing Article Brain policy, budget ledger and authenticated cron.
-- No cron is installed here. Default activation is OFF; no customer sends.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='45s';

ALTER TABLE public.omni_article_skill_policy
 ADD COLUMN pipeline_enabled boolean NOT NULL DEFAULT false,
 ADD COLUMN pipeline_policy jsonb NOT NULL DEFAULT '{"version":"2026-11-25.1","publicationTarget":10,"generationAttempts":10,"revisionAttempts":3,"reviewAttempts":10,"heroAttempts":1,"maxPublicationsPerTick":3,"maxTickDurationMs":90000,"retryLimit":3}'::jsonb,
 ADD COLUMN pipeline_turn bigint NOT NULL DEFAULT 0,
 ADD COLUMN pipeline_last_stage text,
 ADD COLUMN pipeline_lease uuid,
 ADD COLUMN pipeline_lease_until timestamptz,
 ADD COLUMN pipeline_last_outcome text,
 ADD COLUMN pipeline_last_diagnostics jsonb,
 ADD COLUMN pipeline_last_finished_at timestamptz,
 ADD COLUMN pipeline_product_cursor_at timestamptz,
 ADD COLUMN pipeline_product_cursor_id uuid,
 ADD COLUMN pipeline_installed_at timestamptz NOT NULL DEFAULT now(),
 ADD CONSTRAINT omni_article_pipeline_product_cursor_shape CHECK ((pipeline_product_cursor_at IS NULL)=(pipeline_product_cursor_id IS NULL)),
 ADD CONSTRAINT omni_article_pipeline_policy_shape CHECK (coalesce(
   pipeline_policy->>'version'='2026-11-25.1' AND
   jsonb_typeof(pipeline_policy->'publicationTarget')='number' AND (pipeline_policy->>'publicationTarget')::int BETWEEN 10 AND 30 AND
   jsonb_typeof(pipeline_policy->'generationAttempts')='number' AND (pipeline_policy->>'generationAttempts')::int BETWEEN 0 AND 10 AND
   jsonb_typeof(pipeline_policy->'revisionAttempts')='number' AND (pipeline_policy->>'revisionAttempts')::int BETWEEN 0 AND 3 AND
   (pipeline_policy->>'revisionAttempts')::int <= (pipeline_policy->>'generationAttempts')::int AND
   jsonb_typeof(pipeline_policy->'reviewAttempts')='number' AND (pipeline_policy->>'reviewAttempts')::int BETWEEN 0 AND 10 AND
   jsonb_typeof(pipeline_policy->'heroAttempts')='number' AND (pipeline_policy->>'heroAttempts')::int BETWEEN 0 AND 1 AND
   jsonb_typeof(pipeline_policy->'maxPublicationsPerTick')='number' AND (pipeline_policy->>'maxPublicationsPerTick')::int BETWEEN 1 AND 3 AND
   jsonb_typeof(pipeline_policy->'maxTickDurationMs')='number' AND (pipeline_policy->>'maxTickDurationMs')::int BETWEEN 75000 AND 90000 AND
   jsonb_typeof(pipeline_policy->'retryLimit')='number' AND (pipeline_policy->>'retryLimit')::int BETWEEN 1 AND 3
 ,false));

CREATE TABLE public.article_agent_policy_windows (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 policy_version text NOT NULL,
 started_at timestamptz NOT NULL,
 ended_at timestamptz,
 CHECK(ended_at IS NULL OR ended_at>=started_at)
);
CREATE UNIQUE INDEX article_agent_one_open_policy_window ON public.article_agent_policy_windows((true)) WHERE ended_at IS NULL;
ALTER TABLE public.article_agent_policy_windows ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.article_agent_policy_windows FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.article_agent_policy_windows TO service_role;
CREATE FUNCTION public.omni_article_pipeline_policy_window()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF ROW(NEW.enabled,NEW.pipeline_enabled,NEW.pipeline_policy) IS NOT DISTINCT FROM ROW(OLD.enabled,OLD.pipeline_enabled,OLD.pipeline_policy) THEN RETURN NEW; END IF;
 UPDATE public.article_agent_policy_windows SET ended_at=clock_timestamp() WHERE ended_at IS NULL;
 IF NEW.enabled AND NEW.pipeline_enabled THEN
  INSERT INTO public.article_agent_policy_windows(policy_version,started_at) VALUES(NEW.pipeline_policy->>'version',clock_timestamp());
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.omni_article_pipeline_policy_window() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER omni_article_pipeline_policy_window BEFORE UPDATE OF enabled,pipeline_enabled,pipeline_policy ON public.omni_article_skill_policy
 FOR EACH ROW EXECUTE FUNCTION public.omni_article_pipeline_policy_window();

ALTER TABLE public.article_agent_runs
 ADD COLUMN pipeline_policy_version text,
 ADD COLUMN pipeline_stage text CHECK (pipeline_stage IN ('generation','revision','review','hero')),
 ADD COLUMN pipeline_lease uuid,
 ADD COLUMN provider_started_at timestamptz,
 ADD COLUMN result_article_id uuid REFERENCES public.articles(id) ON DELETE SET NULL,
 ADD COLUMN provider_usage jsonb CHECK (provider_usage IS NULL OR (jsonb_typeof(provider_usage)='object' AND length(provider_usage::text)<2000));
CREATE UNIQUE INDEX article_agent_one_charge_per_pipeline_tick ON public.article_agent_runs(pipeline_lease) WHERE pipeline_lease IS NOT NULL;

-- Old deployment instances cannot bypass the global policy with legacy inserts.
CREATE FUNCTION public.omni_article_pipeline_budget_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE p public.omni_article_skill_policy;
BEGIN
 IF NEW.kind NOT IN('product','hub','review','hero') THEN RETURN NEW; END IF;
 SELECT * INTO p FROM public.omni_article_skill_policy WHERE id FOR SHARE;
 IF NOT p.pipeline_enabled THEN RETURN NEW; END IF;
 IF NEW.pipeline_lease IS NULL OR NEW.pipeline_lease IS DISTINCT FROM p.pipeline_lease
 OR p.pipeline_lease_until IS NULL OR p.pipeline_lease_until<=clock_timestamp()
 OR NEW.pipeline_policy_version IS DISTINCT FROM p.pipeline_policy->>'version'
 OR NEW.run_day IS DISTINCT FROM (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date
 OR NEW.status<>'claimed' OR NEW.pipeline_stage IS NULL
 OR p.pipeline_last_stage IS DISTINCT FROM (CASE WHEN NEW.pipeline_stage='revision' THEN 'generation' ELSE NEW.pipeline_stage END)
 THEN RAISE EXCEPTION 'article_pipeline_reservation_required'; END IF;
 IF NEW.kind IN('product','hub') AND (SELECT count(*) FROM public.article_agent_runs WHERE run_day=NEW.run_day AND kind IN('product','hub')) >= (p.pipeline_policy->>'generationAttempts')::int
 OR NEW.kind='review' AND (SELECT count(*) FROM public.article_agent_runs WHERE run_day=NEW.run_day AND kind='review') >= (p.pipeline_policy->>'reviewAttempts')::int
 OR NEW.kind='hero' AND (SELECT count(*) FROM public.article_agent_runs WHERE run_day=NEW.run_day AND kind='hero') >= (p.pipeline_policy->>'heroAttempts')::int
 THEN RAISE EXCEPTION 'article_pipeline_budget_exhausted'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.omni_article_pipeline_budget_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER omni_article_pipeline_budget_guard BEFORE INSERT ON public.article_agent_runs
 FOR EACH ROW EXECUTE FUNCTION public.omni_article_pipeline_budget_guard();

-- Every existing row has explicitly unknown first-publication history. Newly
-- inserted agent-owned drafts have provable first-publication eligibility.
-- Withdrawal/republication never creates a second first publication.
CREATE TABLE public.article_agent_publication_receipts (
 article_id uuid PRIMARY KEY REFERENCES public.articles(id) ON DELETE RESTRICT,
 kind text NOT NULL CHECK(kind IN ('product','hub')),
 history_known boolean NOT NULL,
 qualified boolean NOT NULL DEFAULT false,
 observed_at timestamptz NOT NULL DEFAULT now(),
 first_published_at timestamptz,
 first_publication_day date,
 first_slug text,
 first_title text,
 first_content_digest text,
 first_policy_version text,
 first_public_evidence jsonb,
 public_verified_at timestamptz,
 probe_attempts integer NOT NULL DEFAULT 0 CHECK(probe_attempts BETWEEN 0 AND 5),
 probe_lease uuid,
 probe_lease_until timestamptz,
 probe_available_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.article_agent_publication_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.article_agent_publication_receipts FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.article_agent_publication_receipts TO service_role;
CREATE INDEX article_agent_publication_day_idx ON public.article_agent_publication_receipts(first_publication_day) WHERE history_known;
INSERT INTO public.article_agent_publication_receipts(article_id,kind,history_known)
 SELECT id,metadata->>'article_agent',false FROM public.articles
 WHERE metadata->'auto'='true'::jsonb AND metadata->>'article_agent' IN ('product','hub');

CREATE TABLE public.article_agent_daily_reconciliations (
 run_day date PRIMARY KEY,
 evidence jsonb NOT NULL CHECK(jsonb_typeof(evidence)='object'),
 reconciled_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.article_agent_daily_reconciliations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.article_agent_daily_reconciliations FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.article_agent_daily_reconciliations TO service_role;

CREATE FUNCTION public.omni_article_first_publication_receipt()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE p jsonb; published_at timestamptz:=clock_timestamp(); agent_owned boolean;
BEGIN
 agent_owned=coalesce(NEW.metadata->'auto'='true'::jsonb AND NEW.metadata->>'article_agent' IN('product','hub'),false);
 -- Ownership is a qualification condition, not a way to erase history. A
 -- tracked draft may be manually published and later restored to automation.
 IF NOT agent_owned AND NOT EXISTS(SELECT 1 FROM public.article_agent_publication_receipts WHERE article_id=NEW.id) THEN RETURN NEW; END IF;
 IF agent_owned AND TG_OP='INSERT' THEN
   INSERT INTO public.article_agent_publication_receipts(article_id,kind,history_known)
   VALUES(NEW.id,NEW.metadata->>'article_agent',NEW.status::text='draft') ON CONFLICT DO NOTHING;
 ELSIF agent_owned THEN
   INSERT INTO public.article_agent_publication_receipts(article_id,kind,history_known)
   VALUES(NEW.id,NEW.metadata->>'article_agent',false) ON CONFLICT DO NOTHING;
 END IF;
 IF TG_OP='INSERT' OR NEW.status::text<>'published' THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND OLD.status::text='published' THEN RETURN NEW; END IF;
 SELECT pipeline_policy INTO p FROM public.omni_article_skill_policy WHERE id;
 UPDATE public.article_agent_publication_receipts SET
   first_published_at=published_at,first_publication_day=(published_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date,
   first_slug=NEW.slug,first_title=NEW.title,first_content_digest=public.omni_article_skill_digest(NEW),
   first_policy_version=p->>'version',
   qualified=coalesce(agent_owned AND NEW.metadata->'manual_lock' IS DISTINCT FROM 'true'::jsonb AND NEW.metadata->'indexable'='true'::jsonb
     AND EXISTS(SELECT 1 FROM public.omni_article_skill_policy WHERE id AND enabled AND pipeline_enabled)
     AND EXISTS(SELECT 1 FROM public.article_skill_receipts r WHERE r.id::text=NEW.metadata->>'article_skill_receipt_id'
       AND r.article_id=NEW.id AND r.article_version=OLD.updated_at AND r.state='passed'
       AND r.content_digest=public.omni_article_skill_digest(NEW) AND r.deterministic->'database_validation'->'pass'='true'::jsonb
       AND r.review->'critical'='[]'::jsonb AND r.review->'quality'='[]'::jsonb AND (r.review->>'score')::numeric>=90),false)
 WHERE article_id=NEW.id AND first_published_at IS NULL AND history_known;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.omni_article_first_publication_receipt() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER omni_article_first_publication_receipt AFTER INSERT OR UPDATE OF status,published_at ON public.articles
 FOR EACH ROW EXECUTE FUNCTION public.omni_article_first_publication_receipt();

CREATE FUNCTION public.omni_article_pipeline_budget(p_lease uuid,p_kind text,p_stage text,p_limit integer,p_day date)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE p public.omni_article_skill_policy; b public.article_agent_runs; n integer; cap integer; today date:=(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
BEGIN
 SELECT * INTO p FROM public.omni_article_skill_policy WHERE id AND pipeline_enabled AND pipeline_lease=p_lease AND pipeline_lease_until>clock_timestamp() FOR UPDATE;
 IF NOT FOUND OR p_day IS DISTINCT FROM today THEN RAISE EXCEPTION 'article_pipeline_lease_lost'; END IF;
 IF p_stage IS NULL OR p_kind IS NULL OR p_limit IS NULL OR p_stage NOT IN('generation','revision','review','hero') OR p_limit NOT BETWEEN 0 AND 10 OR
   (p_stage IN('generation','revision') AND p_kind NOT IN('product','hub')) OR
   (p_stage='review' AND p_kind<>'review') OR (p_stage='hero' AND p_kind<>'hero') OR
   p.pipeline_last_stage IS DISTINCT FROM (CASE WHEN p_stage='revision' THEN 'generation' ELSE p_stage END) THEN RAISE EXCEPTION 'article_pipeline_budget_invalid'; END IF;
 -- One charged operation per leased tick. Crashes and uncertain responses
 -- consume the reservation; no failed/rejected attempt becomes free credit.
 IF EXISTS(SELECT 1 FROM public.article_agent_runs WHERE pipeline_lease=p_lease) THEN RETURN NULL; END IF;
 IF p_stage IN('generation','revision') THEN
   cap=(p.pipeline_policy->>'generationAttempts')::int;
   IF (SELECT count(*) FROM public.article_agent_runs WHERE run_day=today AND kind IN('product','hub'))>=cap THEN RETURN NULL; END IF;
   IF p_stage='revision' AND (SELECT count(*) FROM public.article_agent_runs WHERE run_day=today AND pipeline_stage='revision')>=(p.pipeline_policy->>'revisionAttempts')::int THEN RETURN NULL; END IF;
 ELSE cap=(p.pipeline_policy->>CASE WHEN p_stage='review' THEN 'reviewAttempts' ELSE 'heroAttempts' END)::int;
   IF (SELECT count(*) FROM public.article_agent_runs WHERE run_day=today AND kind=p_kind)>=cap THEN RETURN NULL; END IF;
 END IF;
 FOR n IN 1..least(cap,p_limit,10) LOOP
   INSERT INTO public.article_agent_runs(run_day,kind,slot,status,pipeline_policy_version,pipeline_stage,pipeline_lease)
   VALUES(today,p_kind,n,'claimed',p.pipeline_policy->>'version',p_stage,p_lease)
   ON CONFLICT(run_day,kind,slot) DO NOTHING RETURNING * INTO b;
   IF FOUND THEN RETURN jsonb_build_object('id',b.id,'slot',b.slot); END IF;
 END LOOP;
 RETURN NULL;
END $$;

CREATE FUNCTION public.omni_article_pipeline_provider_start(p_lease uuid,p_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 PERFORM 1 FROM public.omni_article_skill_policy WHERE id AND pipeline_enabled AND pipeline_lease=p_lease AND pipeline_lease_until>clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'article_pipeline_lease_lost'; END IF;
 UPDATE public.article_agent_runs SET provider_started_at=clock_timestamp()
 WHERE id=p_id AND pipeline_lease=p_lease AND status='claimed' AND provider_started_at IS NULL
 AND run_day=(clock_timestamp() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
 RETURN FOUND;
END $$;

CREATE FUNCTION public.omni_article_pipeline_budget_finish(p_lease uuid,p_id uuid,p_status text,p_detail text,p_article uuid DEFAULT NULL,p_usage jsonb DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF p_status IS NULL OR p_detail IS NULL OR p_status NOT IN('completed','failed','skipped') OR length(p_detail)>400 OR
 (p_usage IS NOT NULL AND (jsonb_typeof(p_usage)<>'object' OR length(p_usage::text)>2000)) THEN RAISE EXCEPTION 'article_pipeline_receipt_invalid'; END IF;
 UPDATE public.article_agent_runs SET status=p_status,detail=p_detail,finished_at=clock_timestamp(),result_article_id=p_article,provider_usage=p_usage
 WHERE id=p_id AND pipeline_lease=p_lease AND status='claimed';
 RETURN FOUND;
END $$;

CREATE FUNCTION public.omni_article_pipeline_claim()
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

CREATE FUNCTION public.omni_article_publication_day(p_day date)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE p jsonb; target int; published int; verified int; generated int; rejected int; attempted int; gen_remaining int; review_remaining int; backlog int; reviewable int; shortfall int; verify_shortfall int; closed boolean; full_window boolean; today date:=(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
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
 SELECT count(DISTINCT r.article_id) FILTER(WHERE r.state='passed'),count(DISTINCT r.article_id) FILTER(WHERE r.state IN('queued','reviewing','retry_wait')) INTO backlog,reviewable
 FROM public.article_skill_receipts r JOIN public.articles a ON a.id=r.article_id
 JOIN public.article_agent_publication_receipts first_receipt ON first_receipt.article_id=a.id AND first_receipt.history_known AND first_receipt.first_published_at IS NULL
 WHERE r.state IN('passed','queued','reviewing','retry_wait') AND a.status::text='draft' AND a.updated_at=r.article_version AND public.omni_article_skill_digest(a)=r.content_digest
 AND a.metadata->'auto'='true'::jsonb AND a.metadata->'manual_lock' IS DISTINCT FROM 'true'::jsonb
 AND CASE WHEN r.registry_version='2.0.0' THEN public.omni_article_editorial_source(a)=r.source_fingerprint AND public.omni_article_editorial_database_gate(a)
 ELSE public.omni_article_source_binding(a.product_id)=a.metadata->'source_binding'
 AND public.omni_article_source_binding(a.product_id)->>'fingerprint'=r.source_fingerprint AND public.omni_article_skill_database_gate(a)->'pass'='true'::jsonb END;
 shortfall=greatest(0,target-published);verify_shortfall=greatest(0,target-verified);closed=p_day<today;
 full_window=closed AND EXISTS(SELECT 1 FROM public.article_agent_policy_windows w WHERE w.policy_version=p->>'version'
 AND w.started_at <= (p_day::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')
 AND coalesce(w.ended_at,clock_timestamp()) >= ((p_day+1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur'));
 IF closed THEN gen_remaining=0;review_remaining=0;backlog=0;reviewable=0; END IF;
 RETURN jsonb_build_object('day',p_day,'timeZone','Asia/Kuala_Lumpur','policyVersion',p->>'version','target',target,
   'attempted',attempted,'generated',generated,'rejected',rejected,'published',published,'publiclyVerified',verified,'verifiedBacklog',backlog,'reviewableBacklog',reviewable,
   'generationRemaining',gen_remaining,'reviewRemaining',review_remaining,'shortfall',shortfall,'publicVerificationShortfall',verify_shortfall,
   'minimumGenerationDeficit',greatest(0,shortfall-backlog-reviewable-gen_remaining),'minimumReviewDeficit',greatest(0,shortfall-backlog-review_remaining),
   'completeDay',closed,'fullDayObserved',full_window,'accepted',closed AND full_window AND verify_shortfall=0,'spendingEvidence','attempt_caps_only_cost_unavailable',
   'alert',CASE WHEN shortfall>0 THEN 'target_shortfall' WHEN verify_shortfall>0 THEN 'public_verification_shortfall' ELSE 'none' END);
END $$;

CREATE FUNCTION public.omni_article_pipeline_finish(p_lease uuid,p_outcome text,p_diagnostics jsonb DEFAULT '{}'::jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE today date:=(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date; day date;
BEGIN
 IF p_outcome IS NULL OR p_outcome NOT IN('completed','failed') THEN RAISE EXCEPTION 'article_pipeline_outcome_invalid'; END IF;
 IF jsonb_typeof(p_diagnostics) IS DISTINCT FROM 'object' OR length(p_diagnostics::text)>1000
 OR EXISTS(SELECT 1 FROM jsonb_each(p_diagnostics) e WHERE e.key NOT IN('stage','budget','editorial','review','hero')
 OR jsonb_typeof(e.value) IS DISTINCT FROM 'string' OR (e.value#>>'{}') !~ '^[a-z0-9_:]{1,100}$')
 THEN RAISE EXCEPTION 'article_pipeline_diagnostics_invalid'; END IF;
 UPDATE public.omni_article_skill_policy SET pipeline_lease_until=NULL,pipeline_last_outcome=p_outcome,
 pipeline_last_diagnostics=p_diagnostics,pipeline_last_finished_at=clock_timestamp()
 WHERE id AND pipeline_lease=p_lease;
 IF NOT FOUND THEN RAISE EXCEPTION 'article_pipeline_lease_lost'; END IF;
 FOREACH day IN ARRAY ARRAY[today-1,today] LOOP
   INSERT INTO public.article_agent_daily_reconciliations(run_day,evidence)
   VALUES(day,public.omni_article_publication_day(day))
   ON CONFLICT(run_day) DO UPDATE SET evidence=EXCLUDED.evidence,reconciled_at=clock_timestamp();
 END LOOP;
 RETURN true;
END $$;

CREATE FUNCTION public.omni_article_pipeline_next_public_probe(p_lease uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE r public.article_agent_publication_receipts;
BEGIN
 PERFORM 1 FROM public.omni_article_skill_policy WHERE id AND pipeline_enabled AND pipeline_lease=p_lease AND pipeline_lease_until>clock_timestamp();
 IF NOT FOUND THEN RAISE EXCEPTION 'article_pipeline_lease_lost'; END IF;
 SELECT r1.* INTO r FROM public.article_agent_publication_receipts r1 JOIN public.articles a ON a.id=r1.article_id
 WHERE r1.history_known AND r1.qualified AND r1.first_published_at IS NOT NULL AND r1.public_verified_at IS NULL AND r1.probe_attempts<5
 AND r1.probe_available_at<=clock_timestamp() AND (r1.probe_lease_until IS NULL OR r1.probe_lease_until<=clock_timestamp())
 AND a.status::text='published' AND a.slug=r1.first_slug AND public.omni_article_skill_digest(a)=r1.first_content_digest
 ORDER BY r1.first_published_at,r1.article_id LIMIT 1 FOR UPDATE OF r1 SKIP LOCKED;
 IF NOT FOUND THEN RETURN NULL; END IF;
 UPDATE public.article_agent_publication_receipts SET probe_attempts=probe_attempts+1,probe_lease=gen_random_uuid(),probe_lease_until=clock_timestamp()+interval '1 minute'
 WHERE article_id=r.article_id RETURNING * INTO r;
 RETURN jsonb_build_object('id',r.article_id,'slug',r.first_slug,'title',r.first_title,'attempt',r.probe_attempts,'lease',r.probe_lease,
   'hero_url',(SELECT hero_url FROM public.articles WHERE id=r.article_id));
END $$;

CREATE FUNCTION public.omni_article_editorial_inventory()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE inventory jsonb;
BEGIN
 -- One MVCC statement, not a silently truncated client-side scan.
 SELECT CASE WHEN count(*)>10000 THEN NULL ELSE coalesce(jsonb_agg(jsonb_build_object('slug',slug,'title',title) ORDER BY id),'[]'::jsonb) END
 INTO inventory FROM (SELECT id,slug,title FROM public.articles ORDER BY id LIMIT 10001) complete_inventory;
 IF inventory IS NULL THEN RAISE EXCEPTION 'article_deduplication_inventory_limit'; END IF;
 RETURN inventory;
END $$;

CREATE FUNCTION public.omni_article_pipeline_pending_products(p_limit integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE rows jsonb:='[]'; p public.omni_article_skill_policy; candidate record; binding jsonb; last_id uuid; last_at timestamptz;
BEGIN
 IF p_limit IS NULL OR p_limit NOT BETWEEN 0 AND 3 THEN RAISE EXCEPTION 'article_pending_limit_invalid'; END IF;
 IF p_limit=0 THEN RETURN rows; END IF;
 SELECT * INTO p FROM public.omni_article_skill_policy WHERE id AND enabled AND pipeline_enabled FOR UPDATE;
 IF NOT FOUND THEN RETURN rows; END IF;
 -- A durable keyset advances even across missing, busy or stale sources and
 -- later readiness failures. Never let an ineligible oldest prefix monopolize
 -- the publication/recovery allowance. At most 30 drafts are inspected/tick.
 FOR candidate IN
   SELECT a.id,a.status,a.title,a.slug,a.body_md,a.excerpt,a.seo_title,a.meta_description,a.hero_url,a.author_name,a.faq,a.metadata,a.product_id,a.updated_at
   FROM public.articles a WHERE a.status::text='draft' AND a.metadata->'auto'='true'::jsonb
   AND a.metadata->>'article_agent'='product' AND a.metadata->'manual_lock' IS DISTINCT FROM 'true'::jsonb
   AND (p.pipeline_product_cursor_at IS NULL OR ROW(a.updated_at,a.id)>ROW(p.pipeline_product_cursor_at,p.pipeline_product_cursor_id))
   ORDER BY a.updated_at,a.id LIMIT 30
 LOOP
   last_id=candidate.id;last_at=candidate.updated_at;
   IF candidate.metadata->'source_binding_required' IS DISTINCT FROM 'true'::jsonb THEN CONTINUE; END IF;
   BEGIN
     binding=public.omni_article_source_binding(candidate.product_id);
   EXCEPTION WHEN lock_not_available THEN CONTINUE;
     WHEN raise_exception THEN IF SQLERRM='article_source_busy' THEN CONTINUE; ELSE RAISE; END IF;
   END;
   IF binding IS NULL OR binding IS DISTINCT FROM candidate.metadata->'source_binding' THEN CONTINUE; END IF;
   rows=rows||jsonb_build_array(to_jsonb(candidate));
   EXIT WHEN jsonb_array_length(rows)>=p_limit;
 END LOOP;
 -- No rows after the cursor wraps the next bounded scan back to the beginning.
 UPDATE public.omni_article_skill_policy SET pipeline_product_cursor_at=last_at,pipeline_product_cursor_id=last_id WHERE id;
 RETURN rows;
END $$;

ALTER TABLE public.article_skill_receipts DROP CONSTRAINT article_skill_receipts_registry_version_check;
ALTER TABLE public.article_skill_receipts ADD CONSTRAINT article_skill_receipts_registry_version_check CHECK(registry_version IN('1.0.0','2.0.0'));

CREATE FUNCTION public.omni_article_editorial_source(a public.articles)
RETURNS text LANGUAGE plpgsql STABLE SET search_path=public,pg_temp AS $$
DECLARE observed timestamptz; brief jsonb; sources jsonb;
BEGIN
 IF a.metadata->'auto' IS DISTINCT FROM 'true'::jsonb OR a.metadata->>'article_agent' IS DISTINCT FROM 'hub'
 OR a.metadata->'manual_lock' IS DISTINCT FROM 'false'::jsonb THEN RETURN NULL; END IF;
 brief=a.metadata->'editorial_brief';sources=a.metadata->'sources';
 IF jsonb_typeof(brief) IS DISTINCT FROM 'object' OR brief->>'slug' IS DISTINCT FROM a.slug OR brief->>'title' IS DISTINCT FROM a.title
 OR coalesce(brief->>'sport','') NOT IN('futsal','football','badminton','basketball','padel','pickleball')
 OR jsonb_typeof(brief->'links') IS DISTINCT FROM 'array' OR jsonb_typeof(sources) IS DISTINCT FROM 'array'
 OR jsonb_typeof(a.metadata->'public_sessions_snapshot') IS DISTINCT FROM 'object' THEN RETURN NULL; END IF;
 IF jsonb_array_length(sources) NOT BETWEEN 2 AND 8 OR jsonb_array_length(brief->'links') NOT BETWEEN 2 AND 5 THEN RETURN NULL; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements_text(brief->'links') link WHERE link NOT IN(
   'https://ilwirsports.app/sessions','https://ilwirsports.app/clubs','https://ilwirsports.app/futsal-kuala-lumpur',
   'https://ilwirsports.app/football-kuala-lumpur','https://ilwirsports.app/badminton-petaling-jaya')) THEN RETURN NULL; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements_text(sources) link WHERE link NOT IN(
   'https://ilwirsports.app/sessions','https://ilwirsports.app/clubs','https://ilwirsports.app/futsal-kuala-lumpur',
   'https://ilwirsports.app/football-kuala-lumpur','https://ilwirsports.app/badminton-petaling-jaya',
   'https://www.fifatrainingcentre.com/en/environment/resources/futsal/futsal-coaching-manual.php',
   'https://www.fifatrainingcentre.com/en/practice/grassroots.php',
   'https://www.uefa.com/futsaleuro/news/02a1-1fb24e8f7cf0-770f187e1dd7-1000--football-vs-futsal-the-key-differences/')) THEN RETURN NULL; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements_text(sources) link WHERE link NOT LIKE 'https://ilwirsports.app/%') AND
   (a.metadata->>'source_reviewed_on' IS DISTINCT FROM '2026-11-19' OR now()<'2026-11-19T00:00:00Z' OR now()>'2026-11-19T00:00:00Z'::timestamptz+interval '90 days') THEN RETURN NULL; END IF;
 observed=(a.metadata->'public_sessions_snapshot'->>'observed_at')::timestamptz;
 IF observed IS NULL OR observed>now()+interval '1 minute' OR observed<now()-interval '1 day'
 OR a.metadata->'public_sessions_snapshot'->>'sport' IS DISTINCT FROM brief->>'sport' THEN RETURN NULL; END IF;
 RETURN encode(sha256(convert_to(jsonb_build_array(brief,sources,a.metadata->'public_sessions_snapshot',a.metadata->'source_reviewed_on')::text,'UTF8')),'hex');
EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow OR invalid_text_representation THEN RETURN NULL;
END $$;

CREATE FUNCTION public.omni_article_editorial_database_gate(a public.articles)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path=public,pg_temp AS $$
DECLARE words integer; headings integer; invalid_links integer; paragraphs integer; distinct_paragraphs integer; style jsonb;
BEGIN
 IF public.omni_article_editorial_source(a) IS NULL OR jsonb_typeof(a.faq) IS DISTINCT FROM 'array' THEN RETURN false; END IF;
 style=a.metadata->'article_style';
 IF jsonb_typeof(style) IS DISTINCT FROM 'object' OR style->>'version' IS DISTINCT FROM 'ilwir-plain-language-1'
 OR style->'flags' IS DISTINCT FROM '[]'::jsonb OR style->>'resultDigest' IS DISTINCT FROM encode(sha256(convert_to(coalesce(a.body_md,''),'UTF8')),'hex')
 OR jsonb_typeof(a.metadata->'readiness_score') IS DISTINCT FROM 'number' THEN RETURN false; END IF;
 IF (a.metadata->>'readiness_score')::numeric<80 OR jsonb_array_length(a.faq) NOT BETWEEN 4 AND 8
 OR a.hero_url IS NULL OR a.hero_url NOT LIKE 'https://ilwirsports.app/og/cards/%.png' THEN RETURN false; END IF;
 IF coalesce(length(trim(a.excerpt)),0) NOT BETWEEN 1 AND 280 OR coalesce(length(trim(a.seo_title)),0) NOT BETWEEN 1 AND 65
 OR coalesce(length(trim(a.meta_description)),0) NOT BETWEEN 1 AND 165
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(a.faq) f WHERE jsonb_typeof(f->'q') IS DISTINCT FROM 'string'
 OR jsonb_typeof(f->'a') IS DISTINCT FROM 'string' OR length(trim(f->>'q'))=0 OR length(trim(f->>'a'))<45) THEN RETURN false; END IF;
 SELECT count(*) INTO words FROM regexp_split_to_table(trim(coalesce(a.body_md,'')),'\s+') w WHERE w<>'';
 SELECT count(*) INTO headings FROM regexp_matches(coalesce(a.body_md,''),'^##[[:blank:]]+[^[:space:]]','gn');
 SELECT count(*) INTO invalid_links FROM regexp_matches(coalesce(a.body_md,''),'\]\(([^[:space:])]+)','g') x
 WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements_text(a.metadata->'sources') s WHERE s=x[1] OR s='https://ilwirsports.app'||x[1]);
 SELECT count(*),count(DISTINCT paragraph) INTO paragraphs,distinct_paragraphs FROM (
  SELECT trim(regexp_replace(lower(text),'\s+',' ','g')) paragraph FROM regexp_split_to_table(a.body_md,'\n[[:space:]]*\n') text
 ) p WHERE length(paragraph)>=100;
 RETURN words BETWEEN 1100 AND 2400 AND headings>=7 AND invalid_links=0
 AND (paragraphs<5 OR distinct_paragraphs::numeric/paragraphs>=0.82)
 AND a.body_md LIKE '%](/sessions)%' AND a.body_md LIKE '%](/clubs)%'
 AND concat_ws(' ',a.title,a.body_md,a.excerpt,a.seo_title,a.meta_description,a.faq::text) !~* '\m(delves?|delved|delving|unparalleled|game[- ]changing|unlock your potential|elevate your game to new heights|it is important to note that|it is worth noting that|it''s important to note that|it''s worth noting that|in (today''s|the modern) (fast-paced|ever-evolving|digital) (world|landscape))\M';
END $$;

CREATE FUNCTION public.omni_article_editorial_skill_enqueue(p_article uuid,p_version timestamptz,p_report jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE a public.articles; r public.article_skill_receipts; source text; pass boolean; report_fingerprint text;
BEGIN
 report_fingerprint=p_report->>'fingerprint';
 IF jsonb_typeof(p_report) IS DISTINCT FROM 'object' OR p_report->>'version' IS DISTINCT FROM '2.0.0'
 OR jsonb_typeof(p_report->'pass') IS DISTINCT FROM 'boolean' OR report_fingerprint IS NULL OR report_fingerprint !~ '^[0-9a-f]{64}$'
 OR p_report->'results' IS DISTINCT FROM jsonb_build_array(jsonb_build_object('name','editorial_source_check','version','2.0.0','pass',p_report->'pass')) THEN RAISE EXCEPTION 'invalid_editorial_skill_report'; END IF;
 SELECT * INTO a FROM public.articles WHERE id=p_article AND updated_at=p_version AND status::text='draft' FOR SHARE NOWAIT;
 IF NOT FOUND THEN RETURN jsonb_build_object('state','stale'); END IF;
 source=public.omni_article_editorial_source(a);
 IF source IS NULL THEN RETURN jsonb_build_object('state','stale'); END IF;
 pass=coalesce(public.omni_article_editorial_database_gate(a) AND p_report->'pass'='true'::jsonb,false);
 INSERT INTO public.article_skill_receipts(article_id,article_version,fingerprint,source_fingerprint,content_digest,registry_version,deterministic,state)
 VALUES(a.id,a.updated_at,report_fingerprint,source,public.omni_article_skill_digest(a),'2.0.0',
 jsonb_build_object('worker_observation',p_report,'database_validation',jsonb_build_object('pass',pass)),CASE WHEN pass THEN 'queued' ELSE 'blocked' END)
 ON CONFLICT(article_id,fingerprint,registry_version) DO NOTHING;
 SELECT * INTO r FROM public.article_skill_receipts sr WHERE sr.article_id=a.id AND sr.fingerprint=report_fingerprint AND sr.registry_version='2.0.0';
 IF r.content_digest IS DISTINCT FROM public.omni_article_skill_digest(a) OR r.source_fingerprint IS DISTINCT FROM source THEN RAISE EXCEPTION 'editorial_skill_receipt_conflict'; END IF;
 RETURN to_jsonb(r);
END $$;

CREATE FUNCTION public.omni_article_pipeline_pending_editorial(p_passed boolean,p_limit integer)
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
     ORDER BY sr.created_at,sr.id LIMIT 1
   ) r ON true
   WHERE a.status::text='draft' AND a.metadata->'auto'='true'::jsonb AND a.metadata->>'article_agent'='hub'
   AND a.metadata->'manual_lock'='false'::jsonb AND public.omni_article_editorial_database_gate(a)
   AND CASE WHEN p_passed THEN r.state='passed' ELSE r.id IS NULL AND a.metadata->>'autopilot_status'='queued_independent_review' END
   ORDER BY a.updated_at,a.id LIMIT p_limit
 ) candidate;
 RETURN rows;
END $$;

CREATE FUNCTION public.omni_article_pipeline_skill_claim(p_pipeline_lease uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE r public.article_skill_receipts; p public.omni_article_skill_policy; b jsonb;
BEGIN
 SELECT * INTO p FROM public.omni_article_skill_policy WHERE id AND pipeline_enabled AND pipeline_last_stage='review'
 AND pipeline_lease=p_pipeline_lease AND pipeline_lease_until>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'article_pipeline_lease_lost'; END IF;
 WITH stale AS (
  SELECT r1.id FROM public.article_skill_receipts r1 WHERE r1.state IN('queued','retry_wait')
  AND NOT EXISTS(SELECT 1 FROM public.articles a WHERE a.id=r1.article_id AND a.updated_at=r1.article_version
    AND a.status::text='draft' AND a.metadata->'auto'='true'::jsonb AND a.metadata->'manual_lock' IS DISTINCT FROM 'true'::jsonb
    AND public.omni_article_skill_digest(a)=r1.content_digest
    AND CASE WHEN r1.registry_version='2.0.0' THEN public.omni_article_editorial_source(a)=r1.source_fingerprint
      ELSE public.omni_article_source_binding(a.product_id)->>'fingerprint'=r1.source_fingerprint END)
  ORDER BY r1.created_at,r1.id LIMIT 20 FOR UPDATE OF r1 SKIP LOCKED
 ) UPDATE public.article_skill_receipts r1 SET state='stale',finished_at=clock_timestamp() WHERE r1.id IN(SELECT id FROM stale);
 SELECT sr.* INTO r FROM public.article_skill_receipts sr JOIN public.articles a ON a.id=sr.article_id
 WHERE sr.state IN('queued','retry_wait') AND sr.available_at<=clock_timestamp() AND sr.attempts<(p.pipeline_policy->>'retryLimit')::int
 AND a.status::text='draft' AND a.updated_at=sr.article_version AND a.metadata->'auto'='true'::jsonb AND a.metadata->'manual_lock' IS DISTINCT FROM 'true'::jsonb
 AND public.omni_article_skill_digest(a)=sr.content_digest
 AND CASE WHEN sr.registry_version='2.0.0' THEN public.omni_article_editorial_source(a)=sr.source_fingerprint
   ELSE public.omni_article_source_binding(a.product_id)->>'fingerprint'=sr.source_fingerprint END
 ORDER BY sr.created_at,sr.id LIMIT 1 FOR UPDATE OF sr SKIP LOCKED;
 IF NOT FOUND THEN RETURN NULL; END IF;
 b=public.omni_article_pipeline_budget(p_pipeline_lease,'review','review',(p.pipeline_policy->>'reviewAttempts')::int,(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date);
 IF b IS NULL THEN RETURN NULL; END IF;
 UPDATE public.article_skill_receipts SET state='reviewing',attempts=attempts+1,lease_token=gen_random_uuid(),lease_until=clock_timestamp()+interval '1 minute',budget_run_id=(b->>'id')::uuid
 WHERE id=r.id RETURNING * INTO r;
 RETURN to_jsonb(r);
END $$;

CREATE FUNCTION public.omni_article_pipeline_skill_finish(p_id uuid,p_lease uuid,p_state text,p_review jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE r public.article_skill_receipts; a public.articles; source text; binding jsonb; next_state text;
BEGIN
 SELECT * INTO r FROM public.article_skill_receipts WHERE id=p_id AND state='reviewing' AND lease_token=p_lease AND lease_until>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'skill_review_lease_lost'; END IF;
 IF p_state IS NULL OR p_state NOT IN('passed','rejected','stale','failed') OR jsonb_typeof(p_review) IS DISTINCT FROM 'object' OR length(p_review::text)>4000 THEN RAISE EXCEPTION 'invalid_skill_review'; END IF;
 IF p_state IN('passed','rejected') AND NOT EXISTS(SELECT 1 FROM public.article_agent_runs WHERE id=r.budget_run_id AND provider_started_at IS NOT NULL) THEN RAISE EXCEPTION 'skill_provider_start_missing'; END IF;
 IF p_state='passed' AND (jsonb_typeof(p_review->'score') IS DISTINCT FROM 'number' OR (p_review->>'score')::numeric NOT BETWEEN 90 AND 100
 OR p_review->'critical' IS DISTINCT FROM '[]'::jsonb OR p_review->'quality' IS DISTINCT FROM '[]'::jsonb OR p_review->>'kind' IS DISTINCT FROM 'separate_model_review') THEN RAISE EXCEPTION 'skill_review_gate_failed'; END IF;
 SELECT * INTO a FROM public.articles WHERE id=r.article_id AND updated_at=r.article_version AND status::text='draft'
 AND metadata->'auto'='true'::jsonb AND metadata->'manual_lock' IS DISTINCT FROM 'true'::jsonb FOR SHARE NOWAIT;
 IF NOT FOUND OR public.omni_article_skill_digest(a) IS DISTINCT FROM r.content_digest THEN p_state='stale';
 ELSIF r.registry_version='2.0.0' THEN
   source=public.omni_article_editorial_source(a);
   IF source IS NULL OR source IS DISTINCT FROM r.source_fingerprint OR NOT public.omni_article_editorial_database_gate(a) THEN p_state='stale'; END IF;
 ELSE
   binding=public.omni_article_source_binding(a.product_id);
   IF binding IS NULL OR binding IS DISTINCT FROM a.metadata->'source_binding' OR binding->>'fingerprint' IS DISTINCT FROM r.source_fingerprint
   OR public.omni_article_skill_database_gate(a)->'pass' IS DISTINCT FROM 'true'::jsonb THEN p_state='stale'; END IF;
 END IF;
 next_state=CASE WHEN p_state='failed' AND r.attempts<(SELECT (pipeline_policy->>'retryLimit')::int FROM public.omni_article_skill_policy WHERE id) THEN 'retry_wait' ELSE p_state END;
 UPDATE public.article_agent_runs SET status=CASE WHEN p_state IN('passed','rejected') THEN 'completed' WHEN p_state='stale' THEN 'skipped' ELSE 'failed' END,
   finished_at=clock_timestamp(),detail='article_skill_review:'||p_state,result_article_id=r.article_id,
   provider_usage=CASE WHEN jsonb_typeof(p_review->'usage')='object' THEN p_review->'usage' ELSE NULL END
 WHERE id=r.budget_run_id AND status='claimed';
 IF NOT FOUND THEN RAISE EXCEPTION 'skill_budget_receipt_missing'; END IF;
 UPDATE public.article_skill_receipts SET state=next_state,review=p_review,lease_token=NULL,lease_until=NULL,available_at=clock_timestamp()+interval '1 hour',
   finished_at=CASE WHEN next_state='retry_wait' THEN NULL ELSE clock_timestamp() END WHERE id=p_id RETURNING * INTO r;
 RETURN to_jsonb(r);
END $$;

CREATE FUNCTION public.omni_article_editorial_publication_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE source text;
BEGIN
 IF NEW.status::text<>'published' OR NEW.metadata->'auto' IS DISTINCT FROM 'true'::jsonb OR NEW.metadata->>'article_agent' IS DISTINCT FROM 'hub'
 OR NEW.metadata->'manual_lock'='true'::jsonb THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND OLD.status::text='published' AND OLD.published_at IS NOT DISTINCT FROM NEW.published_at THEN RETURN NEW; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.omni_article_skill_policy WHERE id AND pipeline_enabled) AND NEW.metadata->'article_skill_review_required' IS DISTINCT FROM 'true'::jsonb THEN RETURN NEW; END IF;
 IF TG_OP='INSERT' THEN RAISE EXCEPTION 'editorial_skill_publication_gate_failed'; END IF;
 source=public.omni_article_editorial_source(NEW);
 IF source IS NULL OR source IS DISTINCT FROM public.omni_article_editorial_source(OLD) OR NOT public.omni_article_editorial_database_gate(NEW) THEN RAISE EXCEPTION 'editorial_source_or_quality_changed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.article_skill_receipts r WHERE r.id::text=NEW.metadata->>'article_skill_receipt_id' AND r.registry_version='2.0.0'
 AND r.article_id=NEW.id AND r.article_version=OLD.updated_at AND r.state='passed' AND r.source_fingerprint=source
 AND r.content_digest=public.omni_article_skill_digest(NEW) AND r.content_digest=public.omni_article_skill_digest(OLD)
 AND r.deterministic->'database_validation'->'pass'='true'::jsonb AND r.review->'critical'='[]'::jsonb AND r.review->'quality'='[]'::jsonb
 AND (r.review->>'score')::numeric>=90) THEN RAISE EXCEPTION 'editorial_skill_publication_gate_failed'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER omni_article_editorial_publication_guard BEFORE INSERT OR UPDATE OF status,published_at ON public.articles
 FOR EACH ROW EXECUTE FUNCTION public.omni_article_editorial_publication_guard();

CREATE FUNCTION public.omni_article_pipeline_record_public_probe(p_id uuid,p_attempt integer,p_lease uuid,p_evidence jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE r public.article_agent_publication_receipts; a public.articles; verified boolean; canonical text;
BEGIN
 SELECT * INTO r FROM public.article_agent_publication_receipts WHERE article_id=p_id AND probe_attempts=p_attempt AND probe_lease=p_lease AND probe_lease_until>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'article_public_probe_lease_lost'; END IF;
 IF jsonb_typeof(p_evidence) IS DISTINCT FROM 'object' OR length(p_evidence::text)>12000 THEN RAISE EXCEPTION 'article_public_probe_invalid'; END IF;
 SELECT * INTO a FROM public.articles WHERE id=p_id FOR SHARE NOWAIT;
 canonical='https://ilwirsports.app/blog/'||r.first_slug;
 verified=coalesce(a.status::text='published' AND public.omni_article_skill_digest(a)=r.first_content_digest AND a.slug=r.first_slug
 AND p_evidence->>'url'=canonical AND p_evidence->>'canonical'=canonical
 AND p_evidence->'http_status'='200'::jsonb AND p_evidence->'sitemap_http_status'='200'::jsonb
 AND p_evidence->'article_heading'='true'::jsonb AND p_evidence->'article_schema'='true'::jsonb
 AND p_evidence->'meta_description'='true'::jsonb AND p_evidence->'noindex'='false'::jsonb
 AND p_evidence->'sitemap_member'='true'::jsonb AND p_evidence->'hero_observed'='true'::jsonb,false);
 UPDATE public.article_agent_publication_receipts SET first_public_evidence=p_evidence,
 public_verified_at=CASE WHEN verified THEN clock_timestamp() ELSE NULL END,probe_lease=NULL,probe_lease_until=NULL,probe_available_at=clock_timestamp()+interval '15 minutes'
 WHERE article_id=p_id;
 RETURN jsonb_build_object('article_id',p_id,'verified',verified,'attempt',p_attempt);
END $$;

REVOKE ALL ON FUNCTION public.omni_article_editorial_source(public.articles),public.omni_article_editorial_database_gate(public.articles),public.omni_article_editorial_publication_guard() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.omni_article_pipeline_budget(uuid,text,text,integer,date),public.omni_article_pipeline_provider_start(uuid,uuid),
 public.omni_article_pipeline_budget_finish(uuid,uuid,text,text,uuid,jsonb),public.omni_article_pipeline_claim(),public.omni_article_publication_day(date),
 public.omni_article_pipeline_finish(uuid,text,jsonb),public.omni_article_pipeline_next_public_probe(uuid),public.omni_article_pipeline_record_public_probe(uuid,integer,uuid,jsonb),
 public.omni_article_editorial_inventory(),public.omni_article_pipeline_pending_products(integer),public.omni_article_pipeline_pending_editorial(boolean,integer),public.omni_article_editorial_skill_enqueue(uuid,timestamptz,jsonb),
 public.omni_article_pipeline_skill_claim(uuid),public.omni_article_pipeline_skill_finish(uuid,uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omni_article_pipeline_budget(uuid,text,text,integer,date),public.omni_article_pipeline_provider_start(uuid,uuid),
 public.omni_article_pipeline_budget_finish(uuid,uuid,text,text,uuid,jsonb),public.omni_article_pipeline_claim(),public.omni_article_publication_day(date),
 public.omni_article_pipeline_finish(uuid,text,jsonb),public.omni_article_pipeline_next_public_probe(uuid),public.omni_article_pipeline_record_public_probe(uuid,integer,uuid,jsonb),
 public.omni_article_editorial_inventory(),public.omni_article_pipeline_pending_products(integer),public.omni_article_pipeline_pending_editorial(boolean,integer),public.omni_article_editorial_skill_enqueue(uuid,timestamptz,jsonb),
 public.omni_article_pipeline_skill_claim(uuid),public.omni_article_pipeline_skill_finish(uuid,uuid,text,jsonb) TO service_role;
COMMIT;

-- Agent 04 Round 2, bounded transactional local workflow actions.
-- No external provider calls, financial mutation, or customer communication.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE IF NOT EXISTS public.omni_workflows (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL CHECK(length(name) BETWEEN 1 AND 100),
 trigger_kind text NOT NULL CHECK(trigger_kind IN ('daily','weekly','product.published','product.updated','product.unpublished','price.changed','inventory.changed','inventory.replenished','order.created','order.paid','order.refunded','payment.updated','refund.settled','entitlement.granted','entitlement.revoked')),
 condition_kind text NOT NULL CHECK(condition_kind IN ('always','product_public')),
 actions jsonb NOT NULL CHECK(jsonb_typeof(actions)='array' AND jsonb_array_length(actions) BETWEEN 1 AND 4),
 state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','active','paused')),
 version integer NOT NULL DEFAULT 1, active_since timestamptz, dispatch_checked_at timestamptz,
 actor uuid NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.omni_workflow_runs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workflow_id uuid NOT NULL REFERENCES public.omni_workflows(id),
 workflow_version integer NOT NULL, event_key text NOT NULL, source_event_key text, product_id uuid, retry_of uuid UNIQUE REFERENCES public.omni_workflow_runs(id),
 condition_kind text NOT NULL, actions jsonb NOT NULL, test_mode boolean NOT NULL DEFAULT false,
 state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','retry_wait','completed','skipped','cancelled','dead_letter')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 3),
 next_attempt_at timestamptz NOT NULL DEFAULT now(), steps jsonb NOT NULL DEFAULT '[]',
 last_error text, failed_action text, attempt_history jsonb NOT NULL DEFAULT '[]', created_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz, acknowledged_at timestamptz, acknowledged_by uuid,
 UNIQUE(workflow_id,event_key)
);
CREATE INDEX IF NOT EXISTS omni_workflow_runs_due ON public.omni_workflow_runs(next_attempt_at,created_at) WHERE state IN ('queued','retry_wait');
CREATE INDEX IF NOT EXISTS omni_workflow_runs_history ON public.omni_workflow_runs(workflow_id,created_at DESC);
CREATE INDEX IF NOT EXISTS omni_workflow_runs_cursor ON public.omni_workflow_runs(created_at DESC,id DESC);
CREATE TABLE IF NOT EXISTS public.omni_workflow_budget(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 daily_attempt_limit integer NOT NULL DEFAULT 200 CHECK(daily_attempt_limit BETWEEN 1 AND 500),
 max_per_tick integer NOT NULL DEFAULT 20 CHECK(max_per_tick BETWEEN 1 AND 20),
 version integer NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now(), actor uuid
);
INSERT INTO public.omni_workflow_budget(singleton) VALUES(true) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS public.omni_workflow_day_usage(
 run_day date PRIMARY KEY, attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0)
);
ALTER TABLE public.omni_workflow_budget ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.omni_workflow_day_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.omni_workflow_budget,public.omni_workflow_day_usage FROM PUBLIC,anon,authenticated,service_role;
ALTER TABLE public.omni_workflows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.omni_workflow_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.omni_workflows,public.omni_workflow_runs FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.omni_workflows,public.omni_workflow_runs TO service_role;

CREATE OR REPLACE FUNCTION public.omni_workflow_control_impl(p_actor uuid,p_op text,p_body jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE w public.omni_workflows; j public.omni_workflow_runs; a jsonb; t text; c text; n text;
 page_limit integer; page_items jsonb; more boolean; cursor_row record; b public.omni_workflow_budget;
BEGIN
 IF p_actor IS NULL OR jsonb_typeof(p_body) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'invalid_input'; END IF;
 -- Serialize configuration changes with scheduler. All mutations occur within transaction.
 IF NOT pg_try_advisory_xact_lock(hashtextextended('ilwir.omni.workflow.v1',0)) THEN RAISE EXCEPTION 'busy'; END IF;
 IF p_op='list' THEN
  page_limit=greatest(1,least(coalesce((p_body->>'limit')::integer,50),50));
  IF (p_body->>'before_created_at' IS NULL)<>(p_body->>'before_id' IS NULL)
    OR (p_body->>'state' IS NOT NULL AND p_body->>'state' NOT IN ('queued','retry_wait','completed','skipped','cancelled','dead_letter'))
    THEN RAISE EXCEPTION 'invalid_input'; END IF;
  WITH page AS (
    SELECT * FROM public.omni_workflow_runs
    WHERE (p_body->>'workflow_id' IS NULL OR workflow_id=(p_body->>'workflow_id')::uuid)
      AND (p_body->>'run_id' IS NULL OR id=(p_body->>'run_id')::uuid)
      AND (p_body->>'state' IS NULL OR state=p_body->>'state')
      AND (p_body->>'before_created_at' IS NULL OR (created_at,id)<((p_body->>'before_created_at')::timestamptz,(p_body->>'before_id')::uuid))
    ORDER BY created_at DESC,id DESC LIMIT page_limit+1
  ), numbered AS (
    SELECT *,row_number() OVER(ORDER BY created_at DESC,id DESC) AS rn FROM page
  )
  SELECT coalesce(jsonb_agg(to_jsonb(numbered)-'rn'-'acknowledged_by' ORDER BY rn) FILTER(WHERE rn<=page_limit),'[]'),count(*)>page_limit
    INTO page_items,more FROM numbered;
  SELECT * INTO b FROM public.omni_workflow_budget WHERE singleton;
  RETURN jsonb_build_object('workflows',COALESCE((SELECT jsonb_agg(to_jsonb(x)-'actor' ORDER BY x.updated_at DESC,x.id) FROM (SELECT * FROM public.omni_workflows ORDER BY updated_at DESC,id LIMIT 50) x),'[]'),
   'runs',page_items,'dead_letters',(SELECT count(*) FROM public.omni_workflow_runs WHERE state='dead_letter'),
   'unacknowledged_failures',(SELECT count(*) FROM public.omni_workflow_runs WHERE state='dead_letter' AND acknowledged_at IS NULL),
   'runs_complete',NOT more,
   'next_cursor',CASE WHEN more THEN jsonb_build_object('before_created_at',page_items->(page_limit-1)->>'created_at','before_id',page_items->(page_limit-1)->>'id') ELSE NULL END,
   'budget',to_jsonb(b)-'actor','attempts_today',coalesce((SELECT attempts FROM public.omni_workflow_day_usage WHERE run_day=(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date),0));
 END IF;
 IF p_op='budget' THEN
  UPDATE public.omni_workflow_budget SET daily_attempt_limit=(p_body->>'daily_attempt_limit')::integer,
   max_per_tick=(p_body->>'max_per_tick')::integer,version=version+1,actor=p_actor,updated_at=now()
   WHERE singleton AND version=(p_body->>'version')::integer RETURNING * INTO b;
  IF NOT FOUND THEN RAISE EXCEPTION 'conflict'; END IF;
  RETURN to_jsonb(b)-'actor';
 END IF;
 IF p_op='acknowledge' THEN
  UPDATE public.omni_workflow_runs SET acknowledged_at=now(),acknowledged_by=p_actor
   WHERE id=(p_body->>'id')::uuid AND state='dead_letter' AND acknowledged_at IS NULL RETURNING * INTO j;
  IF NOT FOUND THEN RAISE EXCEPTION 'conflict'; END IF;
  RETURN to_jsonb(j)-'acknowledged_by';
 END IF;
 IF p_op='retry' THEN
  SELECT * INTO j FROM public.omni_workflow_runs WHERE id=(p_body->>'id')::uuid FOR UPDATE;
  IF NOT FOUND OR j.state<>'dead_letter' OR j.retry_of IS NOT NULL
    OR EXISTS(SELECT 1 FROM public.omni_workflow_runs WHERE retry_of=j.id) THEN RAISE EXCEPTION 'retry_not_eligible'; END IF;
  SELECT * INTO w FROM public.omni_workflows WHERE id=j.workflow_id FOR UPDATE;
  IF NOT FOUND OR w.version<>j.workflow_version OR (NOT j.test_mode AND w.state<>'active')
    THEN RAISE EXCEPTION 'workflow_changed'; END IF;
  IF j.test_mode AND (SELECT count(*) FROM public.omni_workflow_runs WHERE test_mode AND created_at>=now()-interval '1 hour')>=20
    THEN RAISE EXCEPTION 'test_budget'; END IF;
  INSERT INTO public.omni_workflow_runs(workflow_id,workflow_version,event_key,source_event_key,product_id,condition_kind,actions,test_mode,retry_of)
   VALUES(j.workflow_id,j.workflow_version,'retry:'||j.id,coalesce(j.source_event_key,j.event_key),j.product_id,j.condition_kind,j.actions,j.test_mode,j.id)
   RETURNING * INTO j;
  RETURN to_jsonb(j);
 END IF;
 IF p_op='cancel' THEN
  UPDATE public.omni_workflow_runs SET state='cancelled',finished_at=now()
   WHERE id=(p_body->>'id')::uuid AND state IN ('queued','retry_wait') RETURNING * INTO j;
  IF NOT FOUND THEN RAISE EXCEPTION 'conflict'; END IF;
  RETURN to_jsonb(j);
 END IF;
 IF p_op IN ('create','edit') THEN
  n=trim(p_body->>'name'); t=p_body->>'trigger'; c=p_body->>'condition'; a=p_body->'actions';
  IF n IS NULL OR length(n) NOT BETWEEN 1 AND 100 OR t IS NULL OR t NOT IN ('daily','weekly','product.published','product.updated','product.unpublished','price.changed','inventory.changed','inventory.replenished','order.created','order.paid','order.refunded','payment.updated','refund.settled','entitlement.granted','entitlement.revoked')
    OR c IS NULL OR c NOT IN ('always','product_public') OR jsonb_typeof(a) IS DISTINCT FROM 'array'
    THEN RAISE EXCEPTION 'invalid_config'; END IF;
  IF jsonb_array_length(a) NOT BETWEEN 1 AND 4 OR EXISTS(SELECT 1 FROM jsonb_array_elements(a) x
    WHERE jsonb_typeof(x)<>'string' OR x#>>'{}' NOT IN ('catalog_snapshot','article_snapshot','article_research','inventory_snapshot','price_parity_snapshot','order_ledger_snapshot','article_job_snapshot'))
    OR (c='product_public' AND t NOT IN ('product.published','product.updated','price.changed','inventory.changed','inventory.replenished'))
    OR (a ? 'article_research' AND t NOT IN ('product.published','product.updated'))
    THEN RAISE EXCEPTION 'invalid_config'; END IF;
  IF p_op='create' THEN
   IF (SELECT count(*) FROM public.omni_workflows)>=50 THEN RAISE EXCEPTION 'workflow_limit'; END IF;
   INSERT INTO public.omni_workflows(name,trigger_kind,condition_kind,actions,actor) VALUES(n,t,c,a,p_actor) RETURNING * INTO w;
   RETURN to_jsonb(w)-'actor';
  END IF;
 END IF;
 SELECT * INTO w FROM public.omni_workflows WHERE id=(p_body->>'id')::uuid FOR UPDATE;
 IF NOT FOUND OR w.version IS DISTINCT FROM (p_body->>'version')::integer THEN RAISE EXCEPTION 'conflict'; END IF;
 IF p_op='edit' THEN
  IF w.state='active' THEN RAISE EXCEPTION 'pause_before_edit'; END IF;
  UPDATE public.omni_workflows SET name=n,trigger_kind=t,condition_kind=c,actions=a,version=version+1,actor=p_actor,updated_at=now() WHERE id=w.id RETURNING * INTO w;
 ELSIF p_op='activate' THEN
  IF w.state='active' THEN RAISE EXCEPTION 'conflict'; END IF;
  UPDATE public.omni_workflows SET state='active',active_since=clock_timestamp(),dispatch_checked_at=NULL,version=version+1,actor=p_actor,updated_at=now() WHERE id=w.id RETURNING * INTO w;
 ELSIF p_op='pause' THEN
  IF w.state<>'active' THEN RAISE EXCEPTION 'conflict'; END IF;
  UPDATE public.omni_workflows SET state='paused',version=version+1,actor=p_actor,updated_at=now() WHERE id=w.id RETURNING * INTO w;
  UPDATE public.omni_workflow_runs SET state='cancelled',finished_at=now() WHERE workflow_id=w.id AND NOT test_mode AND state IN ('queued','retry_wait');
 ELSIF p_op='test' THEN
  IF (w.condition_kind='product_public' OR w.actions ? 'article_research') AND p_body->>'product_id' IS NULL THEN RAISE EXCEPTION 'product_required'; END IF;
  IF (SELECT count(*) FROM public.omni_workflow_runs WHERE test_mode AND created_at>=now()-interval '1 hour')>=20 THEN RAISE EXCEPTION 'test_budget'; END IF;
  INSERT INTO public.omni_workflow_runs(workflow_id,workflow_version,event_key,product_id,condition_kind,actions,test_mode)
   VALUES(w.id,w.version,'test:'||gen_random_uuid(),(p_body->>'product_id')::uuid,w.condition_kind,w.actions,true) RETURNING * INTO j;
  RETURN to_jsonb(j);
 ELSE RAISE EXCEPTION 'invalid_operation';
 END IF;
 RETURN to_jsonb(w)-'actor';
END $$;

CREATE OR REPLACE FUNCTION public.omni_workflow_tick(p_limit integer DEFAULT 20,p_legacy_events boolean DEFAULT true,p_events_enabled boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE w record; e record; j record; canonical_event record; action_name text; receipts jsonb; result jsonb; is_public boolean;
 n integer:=0; failed integer:=0; skipped integer:=0; completed integer:=0; queued integer:=0; added integer; k text; cap integer; budget_limit integer; tick_limit integer; spent integer; today date;
BEGIN
 cap=greatest(1,least(coalesce(p_limit,20),20));
 IF NOT pg_try_advisory_xact_lock(hashtextextended('ilwir.omni.workflow.v1',0)) THEN RETURN jsonb_build_object('state','busy'); END IF;
 SELECT daily_attempt_limit,max_per_tick INTO STRICT budget_limit,tick_limit FROM public.omni_workflow_budget WHERE singleton;
 today=(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
 INSERT INTO public.omni_workflow_day_usage(run_day) VALUES(today) ON CONFLICT DO NOTHING;
 SELECT attempts INTO STRICT spent FROM public.omni_workflow_day_usage WHERE run_day=today FOR UPDATE;
 cap=least(cap,tick_limit,greatest(0,budget_limit-spent));
 IF cap=0 THEN RETURN jsonb_build_object('state','budget_exhausted','attempts_today',spent,'daily_attempt_limit',budget_limit); END IF;
 FOR w IN SELECT * FROM public.omni_workflows WHERE state='active' ORDER BY dispatch_checked_at NULLS FIRST,id LOOP
  EXIT WHEN queued>=cap;
  UPDATE public.omni_workflows SET dispatch_checked_at=clock_timestamp() WHERE id=w.id;
  IF w.trigger_kind IN ('daily','weekly') THEN
   k=w.trigger_kind||':'||CASE WHEN w.trigger_kind='daily' THEN to_char(now() AT TIME ZONE 'Asia/Kuala_Lumpur','YYYY-MM-DD') ELSE to_char(now() AT TIME ZONE 'Asia/Kuala_Lumpur','IYYY-IW') END;
   INSERT INTO public.omni_workflow_runs(workflow_id,workflow_version,event_key,condition_kind,actions)
    VALUES(w.id,w.version,k,w.condition_kind,w.actions) ON CONFLICT(workflow_id,event_key) DO NOTHING;
   GET DIAGNOSTICS added=ROW_COUNT; queued=queued+added;
  ELSIF p_events_enabled AND p_legacy_events AND w.trigger_kind='product.published' THEN
   FOR e IN SELECT r.event_id,r.product_id FROM public.article_product_event_receipts r JOIN public.store_audit_log a ON a.id=r.event_id AND a.entity_id=r.product_id AND a.action='product.publish' AND a.entity='products'
    WHERE a.created_at>=w.active_since AND NOT EXISTS(SELECT 1 FROM public.omni_workflow_runs q WHERE q.workflow_id=w.id AND q.event_key='product:'||r.event_id)
    ORDER BY a.created_at,r.event_id LIMIT 1
   LOOP
    INSERT INTO public.omni_workflow_runs(workflow_id,workflow_version,event_key,product_id,condition_kind,actions)
     VALUES(w.id,w.version,'product:'||e.event_id,e.product_id,w.condition_kind,w.actions) ON CONFLICT(workflow_id,event_key) DO NOTHING;
    GET DIAGNOSTICS added=ROW_COUNT; queued=queued+added;
   END LOOP;
  END IF;
 END LOOP;
 -- All effects are transactional SQL; interrupted transactions roll back both steps and receipts.
 FOR j IN SELECT * FROM public.omni_workflow_runs WHERE state IN ('queued','retry_wait') AND next_attempt_at<=now()
  AND (test_mode OR coalesce(source_event_key,event_key) !~ '^(canonical|product):' OR (p_events_enabled AND ((p_legacy_events AND coalesce(source_event_key,event_key) LIKE 'product:%') OR (NOT p_legacy_events AND coalesce(source_event_key,event_key) LIKE 'canonical:%'))))
  ORDER BY created_at,id LIMIT cap FOR UPDATE SKIP LOCKED LOOP
  n=n+1;
  BEGIN
   receipts='[]'; action_name=NULL;
   is_public=false;
   IF j.product_id IS NOT NULL THEN
    PERFORM 1 FROM public.products WHERE id=j.product_id AND status='published' AND is_active IS TRUE AND catalog_visible IS TRUE AND archived_at IS NULL AND draft_of IS NULL AND (early_access_until IS NULL OR early_access_until<=now()) AND lower(btrim(coalesce(slug,''))) NOT IN ('qa-free-dua-card','qa-ramadan-training-plan') FOR SHARE NOWAIT;
    is_public=FOUND;
   END IF;
   IF NOT j.test_mode AND coalesce(j.source_event_key,j.event_key) LIKE 'canonical:%' THEN
    SELECT aggregate_kind,aggregate_id INTO STRICT canonical_event FROM public.store_omni_events_v1
      WHERE 'canonical:'||event_id=coalesce(j.source_event_key,j.event_key);
    IF NOT pg_try_advisory_xact_lock(hashtextextended('ilwir.omni.v1:'||canonical_event.aggregate_kind||':'||canonical_event.aggregate_id::text,0)) THEN
     RAISE EXCEPTION 'source_revision_busy';
    END IF;
    IF NOT EXISTS(SELECT 1 FROM public.store_omni_events_v1 ce WHERE 'canonical:'||ce.event_id=coalesce(j.source_event_key,j.event_key)
      AND (ce.aggregate_kind NOT IN ('product','product_media','variant','product_package') OR ce.transaction_identity=(
       SELECT v.transaction_identity FROM public.store_omni_events_v1 v WHERE v.aggregate_kind=ce.aggregate_kind AND v.aggregate_id=ce.aggregate_id ORDER BY v.aggregate_revision DESC LIMIT 1))) THEN
     UPDATE public.omni_workflow_runs SET state='skipped',finished_at=now(),last_error='stale_event',attempts=attempts+1 WHERE id=j.id;
     skipped=skipped+1; CONTINUE;
    END IF;
   END IF;
   IF NOT j.test_mode AND j.product_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.store_audit_log original JOIN public.store_audit_log newer
     ON newer.entity_id=original.entity_id AND newer.entity='products' AND newer.action IN ('product.publish','product.unpublish')
      AND newer.created_at>original.created_at
    WHERE 'product:'||original.id=coalesce(j.source_event_key,j.event_key)
   ) THEN
    UPDATE public.omni_workflow_runs SET state='skipped',finished_at=now(),last_error='stale_event',attempts=attempts+1 WHERE id=j.id;
    skipped=skipped+1; CONTINUE;
   END IF;
   IF j.condition_kind='product_public' AND NOT is_public THEN
    UPDATE public.omni_workflow_runs SET state='skipped',finished_at=now(),last_error='condition_not_met',attempts=attempts+1 WHERE id=j.id;
    skipped=skipped+1; CONTINUE;
   END IF;
   FOR action_name IN SELECT jsonb_array_elements_text(j.actions) LOOP
    IF action_name='catalog_snapshot' THEN
     SELECT jsonb_build_object('public_products',count(*) FILTER(WHERE status='published' AND is_active IS TRUE AND catalog_visible IS TRUE AND archived_at IS NULL AND draft_of IS NULL AND (early_access_until IS NULL OR early_access_until<=now()) AND lower(btrim(coalesce(slug,''))) NOT IN ('qa-free-dua-card','qa-ramadan-training-plan')),
      'catalog_records',count(*),'basis','products') INTO result FROM public.products;
    ELSIF action_name='article_snapshot' THEN
     SELECT jsonb_build_object('published',count(*) FILTER(WHERE status='published'),'drafts',count(*) FILTER(WHERE status='draft'),'basis','articles') INTO result FROM public.articles;
    ELSIF action_name='inventory_snapshot' THEN
     SELECT jsonb_build_object('variants',count(*),'low_stock_variants',count(*) FILTER(WHERE v.stock IS NOT NULL AND v.reserved IS NOT NULL AND greatest(0,v.stock-v.reserved)<=3),
      'unknown_stock_or_reserved',count(*) FILTER(WHERE v.stock IS NULL OR v.reserved IS NULL),
      'over_reserved',count(*) FILTER(WHERE v.reserved>v.stock),'threshold_units',3,'basis','public_product_variants')
     INTO result FROM public.product_variants v JOIN public.products p ON p.id=v.product_id
     WHERE p.status='published' AND p.is_active IS TRUE AND p.catalog_visible IS TRUE AND p.archived_at IS NULL AND p.draft_of IS NULL AND (p.early_access_until IS NULL OR p.early_access_until<=now()) AND lower(btrim(coalesce(p.slug,''))) NOT IN ('qa-free-dua-card','qa-ramadan-training-plan') AND p.product_kind='physical' AND (j.product_id IS NULL OR p.id=j.product_id);
    ELSIF action_name='price_parity_snapshot' THEN
     SELECT jsonb_build_object('variants_with_package',count(*),'price_mismatches',count(*) FILTER(WHERE k.id IS NOT NULL AND k.price_cents IS NOT NULL AND v.price_cents IS NOT NULL AND k.price_cents<>v.price_cents),
      'unknown_package_or_price',count(*) FILTER(WHERE k.id IS NULL OR k.price_cents IS NULL OR v.price_cents IS NULL),'basis','catalog_package_variant_parity_not_checkout_quote')
     INTO result FROM public.product_variants v JOIN public.products p ON p.id=v.product_id
      LEFT JOIN public.product_packages k ON k.id=v.package_id AND k.product_id=p.id
     WHERE v.package_id IS NOT NULL AND p.status='published' AND p.is_active IS TRUE AND p.catalog_visible IS TRUE AND p.archived_at IS NULL AND p.draft_of IS NULL AND (p.early_access_until IS NULL OR p.early_access_until<=now()) AND lower(btrim(coalesce(p.slug,''))) NOT IN ('qa-free-dua-card','qa-ramadan-training-plan') AND (j.product_id IS NULL OR p.id=j.product_id);
    ELSIF action_name='order_ledger_snapshot' THEN
     SELECT jsonb_build_object('orders',count(*),'paid_state_orders',count(*) FILTER(WHERE o.status IN ('paid','packed','shipped','delivered')),
      'refunded_state_orders',count(*) FILTER(WHERE o.status='refunded'),
      'paid_without_matching_capture',count(*) FILTER(WHERE o.status IN ('paid','packed','shipped','delivered') AND NOT EXISTS(SELECT 1 FROM public.payments p WHERE p.order_id=o.id AND p.status='succeeded' AND p.amount_cents=o.total_cents AND p.currency=o.currency)),
      'refunded_without_provider_receipt',count(*) FILTER(WHERE o.status='refunded' AND NOT EXISTS(SELECT 1 FROM public.refund_requests r WHERE r.order_id=o.id AND r.status='refunded' AND r.settled_at IS NOT NULL AND r.provider_ref IS NOT NULL AND length(trim(r.provider_ref))>0)),
      'basis','recent_order_state_diagnostics_not_financial_reconciliation','days',7)
     INTO result FROM public.orders o WHERE o.payment_mode='live' AND o.refund_of_order_id IS NULL AND (o.commerce_quote IS NOT NULL OR EXISTS(SELECT 1 FROM public.order_items oi WHERE oi.order_id=o.id AND oi.variant_id IS NOT NULL)) AND o.created_at>=now()-interval '7 days' AND o.created_at<now();
    ELSIF action_name='article_job_snapshot' THEN
     SELECT jsonb_build_object('runs',count(*),'failed',count(*) FILTER(WHERE status='failed'),'completed',count(*) FILTER(WHERE status='completed'),
      'basis','article_agent_runs','days',7) INTO result FROM public.article_agent_runs WHERE run_day>=today-6 AND run_day<=today;
    ELSIF action_name='article_research' THEN
     IF NOT is_public THEN result=jsonb_build_object('outcome','source_not_public');
     ELSIF EXISTS(SELECT 1 FROM public.articles WHERE product_id=j.product_id) THEN result=jsonb_build_object('outcome','article_preserved');
     ELSIF j.test_mode THEN result=jsonb_build_object('outcome','would_queue','test_mode',true);
     ELSE
      INSERT INTO public.article_agent_memory(topic_key,kind,state,source_ids,last_action,last_reason)
       VALUES('product:'||j.product_id,'product','research',jsonb_build_array(j.product_id),'product_published','Workflow research request')
       ON CONFLICT(topic_key) DO NOTHING;
      GET DIAGNOSTICS added=ROW_COUNT;
      result=jsonb_build_object('outcome',CASE WHEN added=1 THEN 'research_queued' ELSE 'existing_memory_preserved' END);
     END IF;
    ELSE RAISE EXCEPTION 'invalid_action'; END IF;
    receipts=receipts||jsonb_build_array(jsonb_build_object('action',action_name,'result',result,'observed_at',clock_timestamp()));
   END LOOP;
   UPDATE public.omni_workflow_runs SET state='completed',steps=receipts,attempts=attempts+1,finished_at=now(),last_error=NULL,failed_action=NULL WHERE id=j.id;
   completed=completed+1;
  EXCEPTION WHEN OTHERS THEN
   -- The nested transaction rolls back action writes. Never expose SQL/provider details.
   UPDATE public.omni_workflow_runs SET attempts=attempts+1,state=CASE WHEN attempts>=2 THEN 'dead_letter' ELSE 'retry_wait' END,
    next_attempt_at=now()+make_interval(mins=>5*(2^attempts)::integer),last_error='action_failed',failed_action=action_name,steps='[]',
    attempt_history=attempt_history||jsonb_build_array(jsonb_build_object('attempt',attempts+1,'failed_action',action_name,'at',clock_timestamp(),'outcome','rolled_back')),
    finished_at=CASE WHEN attempts>=2 THEN now() ELSE NULL END WHERE id=j.id;
   failed=failed+1;
  END;
 END LOOP;
 UPDATE public.omni_workflow_day_usage SET attempts=attempts+n WHERE run_day=today;
 RETURN jsonb_build_object('state','executed','enqueued',queued,'attempted',n,'completed',completed,'failed',failed,'skipped',skipped,'attempts_today',spent+n,'daily_attempt_limit',budget_limit);
END $$;
-- Idempotent admin commands: a retry after an ambiguous network result returns the original receipt.
CREATE TABLE IF NOT EXISTS public.omni_workflow_commands (
 actor uuid NOT NULL, request_id uuid NOT NULL, operation text NOT NULL,
 body jsonb NOT NULL, receipt jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(actor,request_id)
);
ALTER TABLE public.omni_workflow_commands ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.omni_workflow_commands FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.omni_workflow_control_impl(uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.omni_workflow_control(p_actor uuid,p_op text,p_body jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE key uuid; prior public.omni_workflow_commands; result jsonb;
BEGIN
 IF p_actor IS NULL OR jsonb_typeof(p_body) IS DISTINCT FROM 'object' OR length(p_body::text)>4096 THEN RAISE EXCEPTION 'invalid_input'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role::text IN ('admin','super_admin')) THEN RAISE EXCEPTION 'workflow_admin_required'; END IF;
 IF p_op='list' THEN RETURN public.omni_workflow_control_impl(p_actor,p_op,p_body); END IF;
 key=(p_body->>'request_id')::uuid;
 IF key IS NULL THEN RAISE EXCEPTION 'request_id_required'; END IF;
 IF p_op='receipt' THEN
  SELECT * INTO prior FROM public.omni_workflow_commands WHERE actor=p_actor AND request_id=key;
  IF NOT FOUND THEN RETURN jsonb_build_object('state','not_found'); END IF;
  RETURN jsonb_build_object('state','recorded','request_id',key,'operation',prior.operation,'receipt',prior.receipt);
 END IF;
 IF NOT pg_try_advisory_xact_lock(hashtextextended('ilwir.omni.workflow.v1',0)) THEN RAISE EXCEPTION 'busy'; END IF;
 SELECT * INTO prior FROM public.omni_workflow_commands WHERE actor=p_actor AND request_id=key;
 IF FOUND THEN
  IF prior.operation<>p_op OR prior.body<>p_body THEN RAISE EXCEPTION 'idempotency_conflict'; END IF;
  RETURN prior.receipt;
 END IF;
 result=public.omni_workflow_control_impl(p_actor,p_op,p_body);
 INSERT INTO public.omni_workflow_commands(actor,request_id,operation,body,receipt) VALUES(p_actor,key,p_op,p_body,result);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.omni_workflow_control(uuid,text,jsonb),public.omni_workflow_tick(integer,boolean,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omni_workflow_control(uuid,text,jsonb),public.omni_workflow_tick(integer,boolean,boolean) TO service_role;
COMMIT;

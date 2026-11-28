-- R128: keep immutable event evidence separate from executable growth workflows.
-- Requires original producer, workflow, consumer and reward-event migrations.
-- No workflow activation, no email, no provider requests, no historical backfill.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='45s';
DO $guard$
BEGIN
 IF coalesce((SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.omni_growth_dispatch_event(uuid,uuid)')),'') <> '83edd6fe0bdd583a0c00b152094e9fcd'
 OR coalesce((SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.omni_workflow_tick(integer,boolean,boolean)')),'') <> 'ca2d489174cc586ff94938b7180efc41'
 OR to_regprocedure('public.is_store_sandbox_simulation_v1(uuid)') IS NULL THEN
  RAISE EXCEPTION 'R128_EVENT_SCOPE_PREIMAGE_CHANGED';
 END IF;
END $guard$;

-- A recorded event is a business fact, not consent, delivery or settlement.
-- Record free/reward events until an explicitly consent-aware handler exists.
-- Order-created can precede the R102 simulation marker: the persisted mode
-- is independently required to be live. Recheck at dispatch AND execution.
CREATE FUNCTION public.omni_growth_event_scope_v1(p_kind text,p_id uuid,p_type text,p_payload jsonb)
RETURNS text LANGUAGE plpgsql SET search_path='' AS $$
DECLARE source_id uuid; source_mode text; source_total integer;
BEGIN
 IF p_kind IN ('free_claim','reward_grant') THEN RETURN 'record_only_reward'; END IF;
 IF p_kind IN ('product','product_media','variant','product_package') THEN RETURN 'dispatchable'; END IF;
 IF p_kind IS NULL OR p_kind NOT IN ('order','payment','refund','entitlement') OR p_id IS NULL OR
   coalesce(p_payload->>'order_id','') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
 THEN RETURN 'unverified_source'; END IF;
 source_id := (p_payload->>'order_id')::uuid;
 IF p_kind='order' AND source_id IS DISTINCT FROM p_id THEN RETURN 'unverified_source'; END IF;
 SELECT o.payment_mode::text,o.total_cents INTO source_mode,source_total
  FROM public.orders o WHERE o.id=source_id AND o.refund_of_order_id IS NULL FOR SHARE NOWAIT;
 IF NOT FOUND THEN RETURN 'unverified_source'; END IF;
 IF source_mode IS DISTINCT FROM 'live' OR public.is_store_sandbox_simulation_v1(source_id) THEN RETURN 'record_only_non_live'; END IF;
 IF source_total IS NULL OR source_total<=0 THEN RETURN 'unverified_source'; END IF;
 RETURN 'dispatchable';
END $$;
REVOKE ALL ON FUNCTION public.omni_growth_event_scope_v1(text,uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.omni_growth_dispatch_event(p_event_id uuid,p_lease_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE d public.omni_growth_event_deliveries; e record; current_revision bigint; current_tx text; pid uuid;
 event_scope text; public_source boolean:=false; decision text:='not_applicable'; n integer:=0; added integer; outcome jsonb;
BEGIN
 SELECT * INTO d FROM public.omni_growth_event_deliveries WHERE event_id=p_event_id FOR UPDATE;
 IF NOT FOUND OR d.state<>'leased' OR d.lease_token IS DISTINCT FROM p_lease_token OR d.lease_until<=clock_timestamp() THEN
  RETURN jsonb_build_object('state','lease_lost');
 END IF;
 -- Serialize with workflow pause/edit/tick; bounded retries on contention.
 BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtextextended('ilwir.omni.workflow.v1',0)) THEN RAISE EXCEPTION 'workflow_busy'; END IF;
  SELECT * INTO STRICT e FROM public.store_omni_events_v1 WHERE event_id=d.event_id;
  IF e.schema_version<>1 OR e.event_type IS DISTINCT FROM d.event_type OR e.aggregate_kind IS DISTINCT FROM d.aggregate_kind
   OR e.aggregate_id IS DISTINCT FROM d.aggregate_id OR e.aggregate_revision IS DISTINCT FROM d.aggregate_revision
   OR e.transaction_identity IS DISTINCT FROM d.transaction_identity THEN RAISE EXCEPTION 'source_identity_changed'; END IF;
  event_scope:=public.omni_growth_event_scope_v1(e.aggregate_kind,e.aggregate_id,e.event_type,e.payload);
  IF event_scope IS DISTINCT FROM 'dispatchable' THEN
   outcome=jsonb_build_object('state','completed','event_id',d.event_id,'aggregate_revision',d.aggregate_revision,
    'workflow_runs_enqueued',0,'article_research','not_applicable','evidence',event_scope);
   UPDATE public.omni_growth_event_deliveries SET state='completed',receipt=outcome,lease_token=NULL,lease_until=NULL,finished_at=now(),last_error=NULL
    WHERE event_id=p_event_id AND state='leased' AND lease_token=p_lease_token AND lease_until>clock_timestamp();
   IF NOT FOUND THEN RAISE EXCEPTION 'lease_expired'; END IF;
   RETURN outcome;
  END IF;
  -- Acquire the producer's exact aggregate lock before reading the revision.
  -- Product row lock comes first, matching the producer's row-then-event order.
  IF e.aggregate_kind='product' THEN
   PERFORM 1 FROM public.products WHERE id=e.aggregate_id FOR SHARE NOWAIT;
  END IF;
  IF NOT pg_try_advisory_xact_lock(hashtextextended('ilwir.omni.v1:'||e.aggregate_kind||':'||e.aggregate_id::text,0)) THEN
   RAISE EXCEPTION 'source_revision_busy';
  END IF;
  SELECT aggregate_revision,transaction_identity INTO current_revision,current_tx FROM public.store_omni_events_v1
   WHERE aggregate_kind=e.aggregate_kind AND aggregate_id=e.aggregate_id ORDER BY aggregate_revision DESC LIMIT 1;
  IF d.lease_until<=clock_timestamp() THEN RAISE EXCEPTION 'lease_expired'; END IF;
  -- Same-transaction siblings (e.g. update + price, inventory change + replenishment)
  -- are legitimate independent triggers, not superseding changes. Historical
  -- order/payment/refund/entitlement transitions are also kept for diagnostics.
  IF e.aggregate_kind IN ('product','product_media','variant','product_package')
   AND current_revision IS DISTINCT FROM d.aggregate_revision AND current_tx IS DISTINCT FROM d.transaction_identity THEN
   outcome=jsonb_build_object('state','stale','current_revision',current_revision,'event_revision',d.aggregate_revision);
   UPDATE public.omni_growth_event_deliveries SET state='stale',receipt=outcome,lease_token=NULL,lease_until=NULL,finished_at=now() WHERE event_id=p_event_id;
   RETURN outcome;
  END IF;
  IF e.aggregate_kind IN ('product','product_media') THEN pid=e.aggregate_id;
  ELSIF e.aggregate_kind='variant' THEN SELECT product_id INTO pid FROM public.product_variants WHERE id=e.aggregate_id;
  ELSIF e.aggregate_kind='product_package' THEN SELECT product_id INTO pid FROM public.product_packages WHERE id=e.aggregate_id;
  END IF;
  IF pid IS NOT NULL THEN
   PERFORM 1 FROM public.products WHERE id=pid AND status='published' AND is_active IS TRUE AND catalog_visible IS TRUE
    AND archived_at IS NULL AND draft_of IS NULL AND (early_access_until IS NULL OR early_access_until<=now()) AND lower(btrim(coalesce(slug,''))) NOT IN ('qa-free-dua-card','qa-ramadan-training-plan') FOR SHARE NOWAIT;
   public_source=FOUND;
  END IF;
  IF e.aggregate_kind IN ('product','product_media') AND e.event_type IN ('product.published','product.updated','price.changed') THEN
   IF NOT public_source THEN decision='source_not_public';
   ELSIF EXISTS(SELECT 1 FROM public.articles WHERE product_id=pid) THEN decision='existing_article_preserved';
   ELSE
    INSERT INTO public.article_agent_memory(topic_key,kind,state,source_ids,last_action,last_reason)
     VALUES('product:'||pid,'product','research',jsonb_build_array(pid),'product_published','Canonical source event observed')
     ON CONFLICT(topic_key) DO NOTHING;
    GET DIAGNOSTICS added=ROW_COUNT;
    decision=CASE WHEN added=1 THEN 'research_queued' ELSE 'existing_research_preserved' END;
   END IF;
  ELSIF e.event_type='product.unpublished' THEN decision='withdrawal_requires_article_recheck';
  END IF;
  -- Workflow actions are still the existing allowlisted SQL handlers, not event-payload commands.
  INSERT INTO public.omni_workflow_runs(workflow_id,workflow_version,event_key,source_event_key,product_id,condition_kind,actions)
   SELECT w.id,w.version,'canonical:'||e.event_id,'canonical:'||e.event_id,pid,w.condition_kind,w.actions
   FROM public.omni_workflows w WHERE w.state='active' AND w.trigger_kind=e.event_type AND e.occurred_at>=w.active_since
   ON CONFLICT(workflow_id,event_key) DO NOTHING;
  GET DIAGNOSTICS n=ROW_COUNT;
  outcome=jsonb_build_object('state','completed','event_id',d.event_id,'aggregate_revision',d.aggregate_revision,
   'workflow_runs_enqueued',n,'article_research',decision,'evidence','dispatch_only_not_publication_or_provider_delivery');
  -- If processing exceeded its lease, the subtransaction rolls back all
  -- enqueued runs and editorial-memory changes; no expired worker can commit them.
  UPDATE public.omni_growth_event_deliveries SET state='completed',receipt=outcome,lease_token=NULL,lease_until=NULL,finished_at=now(),last_error=NULL
   WHERE event_id=p_event_id AND state='leased' AND lease_token=p_lease_token AND lease_until>clock_timestamp();
  IF NOT FOUND THEN RAISE EXCEPTION 'lease_expired'; END IF;
  RETURN outcome;
 EXCEPTION WHEN OTHERS THEN
  UPDATE public.omni_growth_event_deliveries SET state=CASE WHEN attempts>=3 THEN 'dead_letter' ELSE 'retry_wait' END,
   available_at=now()+make_interval(mins=>5*(2^(attempts-1))::integer),lease_token=NULL,lease_until=NULL,
   last_error='dispatch_failed',finished_at=CASE WHEN attempts>=3 THEN now() ELSE NULL END
   WHERE event_id=p_event_id;
  RETURN jsonb_build_object('state',CASE WHEN d.attempts>=3 THEN 'dead_letter' ELSE 'retry_wait' END,'reason','dispatch_failed');
 END;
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
    SELECT aggregate_kind,aggregate_id,event_type,payload INTO STRICT canonical_event FROM public.store_omni_events_v1
      WHERE 'canonical:'||event_id=coalesce(j.source_event_key,j.event_key);
    IF public.omni_growth_event_scope_v1(canonical_event.aggregate_kind,canonical_event.aggregate_id,canonical_event.event_type,canonical_event.payload) IS DISTINCT FROM 'dispatchable' THEN
     UPDATE public.omni_workflow_runs SET state='skipped',finished_at=now(),last_error='event_scope_not_dispatchable',attempts=attempts+1 WHERE id=j.id;
     skipped=skipped+1; CONTINUE;
    END IF;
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
     INTO result FROM public.orders o WHERE o.payment_mode='live' AND NOT public.is_store_sandbox_simulation_v1(o.id) AND o.refund_of_order_id IS NULL AND (o.commerce_quote IS NOT NULL OR EXISTS(SELECT 1 FROM public.order_items oi WHERE oi.order_id=o.id AND oi.variant_id IS NOT NULL)) AND o.created_at>=now()-interval '7 days' AND o.created_at<now();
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
REVOKE ALL ON FUNCTION public.omni_growth_dispatch_event(uuid,uuid),public.omni_workflow_tick(integer,boolean,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omni_growth_dispatch_event(uuid,uuid),public.omni_workflow_tick(integer,boolean,boolean) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;

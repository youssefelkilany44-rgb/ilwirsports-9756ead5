-- Pending Agent05 migration-version allocation; not yet in migration runner.
-- Depends on Agent02 public.store_omni_events_v1 and Agent04 workflow schema.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE public.omni_growth_event_deliveries (
 event_id uuid PRIMARY KEY,
 event_type text NOT NULL,
 aggregate_kind text NOT NULL,
 aggregate_id uuid NOT NULL,
 aggregate_revision bigint NOT NULL CHECK(aggregate_revision>0),
 transaction_identity text NOT NULL,
 state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','leased','retry_wait','completed','stale','dead_letter')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 3),
 available_at timestamptz NOT NULL DEFAULT now(),
 lease_token uuid, lease_until timestamptz,
 receipt jsonb, last_error text, finished_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK((state='leased')=(lease_token IS NOT NULL AND lease_until IS NOT NULL))
);
ALTER TABLE public.omni_growth_event_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.omni_growth_event_deliveries FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.omni_growth_event_deliveries TO service_role;
CREATE INDEX omni_growth_event_due ON public.omni_growth_event_deliveries(available_at,created_at,event_id)
 WHERE state IN ('queued','retry_wait','leased');

CREATE FUNCTION public.omni_growth_claim_events(p_limit integer DEFAULT 20)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE cap integer:=greatest(1,least(coalesce(p_limit,20),50)); jobs jsonb;
BEGIN
 IF NOT pg_try_advisory_xact_lock(hashtextextended('ilwir.omni.growth.claim.v1',0)) THEN
  RETURN jsonb_build_object('state','busy','claims','[]'::jsonb);
 END IF;
 -- No cursor/watermark based on occurrence time: late commits remain discoverable.
 INSERT INTO public.omni_growth_event_deliveries(event_id,event_type,aggregate_kind,aggregate_id,aggregate_revision,transaction_identity)
 SELECT e.event_id,e.event_type,e.aggregate_kind,e.aggregate_id,e.aggregate_revision,e.transaction_identity
 FROM public.store_omni_events_v1 e
 WHERE e.schema_version=1 AND e.aggregate_revision>0 AND e.transaction_identity IS NOT NULL
   AND NOT EXISTS(SELECT 1 FROM public.omni_growth_event_deliveries d WHERE d.event_id=e.event_id)
 ORDER BY e.occurred_at,e.event_id LIMIT cap ON CONFLICT(event_id) DO NOTHING;
 UPDATE public.omni_growth_event_deliveries
 SET state='dead_letter',last_error='lease_expired',lease_token=NULL,lease_until=NULL,finished_at=now()
 WHERE event_id IN (SELECT event_id FROM public.omni_growth_event_deliveries WHERE state='leased' AND lease_until<=now() AND attempts>=3 ORDER BY lease_until,event_id LIMIT cap FOR UPDATE SKIP LOCKED);
 WITH due AS (
  SELECT event_id FROM public.omni_growth_event_deliveries
  WHERE attempts<3 AND ((state IN ('queued','retry_wait') AND available_at<=now()) OR (state='leased' AND lease_until<=now()))
  ORDER BY available_at,created_at,event_id LIMIT cap FOR UPDATE SKIP LOCKED
 ), claimed AS (
  UPDATE public.omni_growth_event_deliveries d SET state='leased',attempts=attempts+1,
   lease_token=gen_random_uuid(),lease_until=now()+interval '5 minutes'
  FROM due WHERE d.event_id=due.event_id
  RETURNING d.event_id,d.lease_token,d.attempts
 ) SELECT coalesce(jsonb_agg(to_jsonb(claimed)),'[]') INTO jobs FROM claimed;
 RETURN jsonb_build_object('state','claimed','claims',jobs);
END $$;

CREATE FUNCTION public.omni_growth_dispatch_event(p_event_id uuid,p_lease_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE d public.omni_growth_event_deliveries; e record; current_revision bigint; current_tx text; pid uuid;
 public_source boolean:=false; decision text:='not_applicable'; n integer:=0; added integer; outcome jsonb;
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
REVOKE ALL ON FUNCTION public.omni_growth_claim_events(integer),public.omni_growth_dispatch_event(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omni_growth_claim_events(integer),public.omni_growth_dispatch_event(uuid,uuid) TO service_role;
COMMIT;

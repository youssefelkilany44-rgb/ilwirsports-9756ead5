-- Spec037 A04/A05/A10: private, durable product-import attempt ledger.
-- NOT APPLIED by Agent 3. Agent 5 must stage, review grants and use safe rollout.
-- No published products, stock or order rows are modified by this migration.
BEGIN;
SET LOCAL lock_timeout = '8s';
SET LOCAL statement_timeout = '45s';

CREATE TABLE IF NOT EXISTS public.store_import_jobs (
  request_id uuid PRIMARY KEY,
  actor_id uuid NOT NULL,
  source_kind text NOT NULL CHECK (source_kind IN ('url','structured_json')),
  source_url text,
  source_host text,
  source_provider text NOT NULL DEFAULT 'generic',
  extractor text,
  -- Cron MUST NOT turn a failed PREVIEW into a saved product without
  -- a separate explicit staff/MCP request authorizing private draft creation.
  draft_authorized boolean NOT NULL DEFAULT false,
  source_fingerprint text NOT NULL CHECK (source_fingerprint ~ '^[0-9a-f]{64}$'),
  state text NOT NULL DEFAULT 'queued' CHECK (state IN
    ('queued','running','preview_ready','retry_wait','failed','completed')),
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 4),
  max_attempts integer NOT NULL DEFAULT 4 CHECK (max_attempts BETWEEN 1 AND 4),
  next_retry_at timestamptz,
  last_error_code text,
  last_error_stage text,
  last_error_summary text,
  attempts jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(attempts)='array'),
  draft_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT spec037_import_url_pair CHECK (
    (source_kind='url' AND source_url IS NOT NULL
      AND source_url ~ '^https://' AND length(source_url) BETWEEN 9 AND 2048)
    OR (source_kind='structured_json' AND source_url IS NULL)
  ),
  CONSTRAINT spec037_import_error_bounds CHECK (
    length(coalesce(last_error_code,'')) <= 64
    AND length(coalesce(last_error_stage,'')) <= 64
    AND length(coalesce(last_error_summary,'')) <= 240
    AND length(coalesce(source_host,'')) <= 253
    AND length(coalesce(source_provider,'')) <= 40
    AND length(coalesce(extractor,'')) <= 40
  )
);
CREATE INDEX IF NOT EXISTS idx_spec037_import_jobs_due
  ON public.store_import_jobs (next_retry_at, created_at)
  WHERE state='retry_wait' AND draft_authorized=true;
CREATE INDEX IF NOT EXISTS idx_spec037_import_jobs_actor
  ON public.store_import_jobs (actor_id, created_at DESC);
ALTER TABLE public.store_import_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_import_jobs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.store_import_jobs TO service_role;

-- One idempotent claim per request ID, with row-level serialization. A second
-- worker cannot launch the same pending attempt; a stale running lock can
-- recover after 3 minutes. Every retry is bounded and backoff-gated.
CREATE OR REPLACE FUNCTION public.spec037_claim_import_job(
  _request_id uuid, _actor_id uuid, _source_kind text,
  _source_url text, _source_host text, _source_provider text,
  _extractor text, _source_fingerprint text, _authorize_draft boolean DEFAULT false
) RETURNS TABLE (
  claimed boolean, attempt_number integer, job_state text,
  existing_draft_id uuid, retry_after timestamptz
) LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,pg_temp AS $$
DECLARE _job public.store_import_jobs%rowtype;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'IMPORT_JOB_SERVER_ONLY';
  END IF;
  IF _request_id IS NULL OR _actor_id IS NULL OR
     _source_kind NOT IN ('url','structured_json') OR
     _source_fingerprint !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'IMPORT_JOB_BAD_REQUEST';
  END IF;
  INSERT INTO public.store_import_jobs
    (request_id,actor_id,source_kind,source_url,source_host,source_provider,extractor,source_fingerprint)
  VALUES (_request_id,_actor_id,_source_kind,_source_url,_source_host,_source_provider,_extractor,_source_fingerprint)
  ON CONFLICT (request_id) DO NOTHING;
  SELECT * INTO _job FROM public.store_import_jobs
    WHERE request_id=_request_id FOR UPDATE;
  IF _job.actor_id IS DISTINCT FROM _actor_id OR
     _job.source_kind IS DISTINCT FROM _source_kind OR
     _job.source_fingerprint IS DISTINCT FROM _source_fingerprint OR
     _job.source_url IS DISTINCT FROM _source_url THEN
    RAISE EXCEPTION 'IMPORT_JOB_REQUEST_CONFLICT';
  END IF;
  IF _authorize_draft AND NOT _job.draft_authorized THEN
    UPDATE public.store_import_jobs SET draft_authorized=true,updated_at=now()
      WHERE request_id=_request_id;
  END IF;
  IF _job.state='completed' THEN
    RETURN QUERY SELECT false,_job.attempt_count,_job.state,_job.draft_id,_job.next_retry_at;
    RETURN;
  END IF;
  IF _job.state='running' AND _job.updated_at > now()-interval '3 minutes' THEN
    RETURN QUERY SELECT false,_job.attempt_count,_job.state,_job.draft_id,_job.next_retry_at;
    RETURN;
  END IF;
  IF _job.state='retry_wait' AND _job.next_retry_at > now() THEN
    RETURN QUERY SELECT false,_job.attempt_count,_job.state,_job.draft_id,_job.next_retry_at;
    RETURN;
  END IF;
  IF _job.attempt_count >= _job.max_attempts THEN
    UPDATE public.store_import_jobs SET state='failed',next_retry_at=NULL,updated_at=now()
      WHERE request_id=_request_id;
    RETURN QUERY SELECT false,_job.attempt_count,'failed'::text,_job.draft_id,NULL::timestamptz;
    RETURN;
  END IF;
  UPDATE public.store_import_jobs
    SET state='running',attempt_count=attempt_count+1,
        extractor=_extractor,next_retry_at=NULL,
        last_error_code=NULL,last_error_stage=NULL,last_error_summary=NULL,updated_at=now()
    WHERE request_id=_request_id;
  RETURN QUERY SELECT true,_job.attempt_count+1,'running'::text,_job.draft_id,NULL::timestamptz;
END $$;

-- A preview is informational; explicit draft confirmation is separate.
-- Set the consent bit only for the same staff actor, request fingerprint,
-- and a verified preview-ready row. This does not create any product.
CREATE OR REPLACE FUNCTION public.spec037_authorize_import_job_draft(
  _request_id uuid, _actor_id uuid, _source_fingerprint text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,pg_temp AS $$
DECLARE _row public.store_import_jobs%rowtype;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'IMPORT_JOB_SERVER_ONLY';
  END IF;
  SELECT * INTO _row FROM public.store_import_jobs
    WHERE request_id=_request_id FOR UPDATE;
  IF NOT FOUND OR _row.actor_id IS DISTINCT FROM _actor_id OR
     _row.source_fingerprint IS DISTINCT FROM _source_fingerprint THEN
    RAISE EXCEPTION 'IMPORT_JOB_REQUEST_CONFLICT';
  END IF;
  IF _row.state NOT IN ('preview_ready','completed') THEN
    RAISE EXCEPTION 'IMPORT_JOB_PREVIEW_NOT_READY';
  END IF;
  UPDATE public.store_import_jobs SET draft_authorized=true,updated_at=now()
    WHERE request_id=_request_id;
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.spec037_finish_import_job(
  _request_id uuid, _actor_id uuid, _attempt_number integer,
  _outcome text, _draft_id uuid, _details jsonb,
  _error_code text, _error_stage text, _error_summary text
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,pg_temp AS $$
DECLARE _job public.store_import_jobs%rowtype;
DECLARE _next_state text;
DECLARE _retry timestamptz;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'IMPORT_JOB_SERVER_ONLY';
  END IF;
  SELECT * INTO _job FROM public.store_import_jobs
    WHERE request_id=_request_id FOR UPDATE;
  IF NOT FOUND OR _job.actor_id IS DISTINCT FROM _actor_id OR
     _job.attempt_count IS DISTINCT FROM _attempt_number OR
     _job.state NOT IN ('running','preview_ready') THEN
    RAISE EXCEPTION 'IMPORT_JOB_STALE_ATTEMPT';
  END IF;
  IF _outcome NOT IN ('preview_ready','completed','failed') OR
     jsonb_typeof(_details) IS DISTINCT FROM 'array' OR
     jsonb_array_length(_details) > 16 OR
     length(coalesce(_error_summary,'')) > 240 OR
     length(coalesce(_error_code,'')) > 64 OR
     length(coalesce(_error_stage,'')) > 64 THEN
    RAISE EXCEPTION 'IMPORT_JOB_INVALID_RECEIPT';
  END IF;
  IF _outcome='completed' AND _job.draft_authorized IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'IMPORT_JOB_DRAFT_NOT_AUTHORIZED';
  END IF;
  IF _outcome='completed' AND (
    _draft_id IS NULL OR
    NOT EXISTS (
      SELECT 1 FROM public.products p
      WHERE p.id=_draft_id
        AND p.is_active=false AND p.status='draft'
        AND p.metadata->'import_request'->>'actor_id'=_actor_id::text
    )
  ) THEN RAISE EXCEPTION 'IMPORT_JOB_DRAFT_NOT_VERIFIED'; END IF;
  IF _outcome='failed' THEN
    _next_state := CASE WHEN _job.attempt_count < _job.max_attempts
      AND _job.source_kind='url' THEN 'retry_wait' ELSE 'failed' END;
    _retry := CASE WHEN _next_state='retry_wait'
      THEN now() + (CASE _job.attempt_count
        WHEN 1 THEN interval '30 seconds'
        WHEN 2 THEN interval '2 minutes'
        ELSE interval '10 minutes' END)
      ELSE NULL END;
  ELSE
    _next_state := _outcome;
    _retry := NULL;
  END IF;
  UPDATE public.store_import_jobs
    SET state=_next_state, draft_id=COALESCE(_draft_id,draft_id),
        next_retry_at=_retry,
        last_error_code=CASE WHEN _outcome='failed' THEN _error_code ELSE NULL END,
        last_error_stage=CASE WHEN _outcome='failed' THEN _error_stage ELSE NULL END,
        last_error_summary=CASE WHEN _outcome='failed' THEN _error_summary ELSE NULL END,
        attempts=(coalesce(_job.attempts,'[]'::jsonb) || _details),
        updated_at=now()
    WHERE request_id=_request_id;
  RETURN _next_state;
END $$;
REVOKE ALL ON FUNCTION public.spec037_claim_import_job(uuid,uuid,text,text,text,text,text,text,boolean)
  FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.spec037_authorize_import_job_draft(uuid,uuid,text)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.spec037_authorize_import_job_draft(uuid,uuid,text)
  TO service_role;
REVOKE ALL ON FUNCTION public.spec037_finish_import_job(uuid,uuid,integer,text,uuid,jsonb,text,text,text)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.spec037_claim_import_job(uuid,uuid,text,text,text,text,text,text,boolean)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.spec037_finish_import_job(uuid,uuid,integer,text,uuid,jsonb,text,text,text)
  TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;

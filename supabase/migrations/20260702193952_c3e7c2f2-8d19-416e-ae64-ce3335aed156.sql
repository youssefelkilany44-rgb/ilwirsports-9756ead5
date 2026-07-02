-- 1) Prune-run history
CREATE TABLE IF NOT EXISTS public.client_error_prune_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ran_at timestamptz NOT NULL DEFAULT now(),
  deleted_count integer NOT NULL DEFAULT 0,
  triggered_by text NOT NULL DEFAULT 'cron'
);
GRANT SELECT ON public.client_error_prune_runs TO authenticated;
GRANT ALL ON public.client_error_prune_runs TO service_role;
ALTER TABLE public.client_error_prune_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "prune runs admin read"
  ON public.client_error_prune_runs FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role));
CREATE INDEX IF NOT EXISTS cepr_ran_at_idx ON public.client_error_prune_runs (ran_at DESC);

-- Update prune fn to log
CREATE OR REPLACE FUNCTION public.prune_client_error_occurrences()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE _n integer;
BEGIN
  DELETE FROM public.client_error_occurrences
   WHERE occurred_at < now() - interval '60 days';
  GET DIAGNOSTICS _n = ROW_COUNT;
  INSERT INTO public.client_error_prune_runs (deleted_count, triggered_by)
    VALUES (_n, 'cron');
  RETURN _n;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.prune_client_error_occurrences() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prune_client_error_occurrences() TO service_role;

-- 2) Guest error ingest drop counters (no request bodies stored)
CREATE TABLE IF NOT EXISTS public.client_error_ingest_drops (
  reason text NOT NULL,
  dedupe_key text NOT NULL DEFAULT '',
  drop_count integer NOT NULL DEFAULT 0,
  first_dropped_at timestamptz NOT NULL DEFAULT now(),
  last_dropped_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (reason, dedupe_key)
);
GRANT SELECT ON public.client_error_ingest_drops TO authenticated;
GRANT ALL ON public.client_error_ingest_drops TO service_role;
ALTER TABLE public.client_error_ingest_drops ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ingest drops admin read"
  ON public.client_error_ingest_drops FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role));
CREATE INDEX IF NOT EXISTS ceid_last_idx ON public.client_error_ingest_drops (last_dropped_at DESC);

CREATE OR REPLACE FUNCTION public.record_error_ingest_drop(_reason text, _dedupe_key text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.client_error_ingest_drops (reason, dedupe_key, drop_count, first_dropped_at, last_dropped_at)
  VALUES (COALESCE(_reason,'unknown'), COALESCE(left(_dedupe_key,400),''), 1, now(), now())
  ON CONFLICT (reason, dedupe_key) DO UPDATE
    SET drop_count = public.client_error_ingest_drops.drop_count + 1,
        last_dropped_at = now();
END;
$$;
REVOKE EXECUTE ON FUNCTION public.record_error_ingest_drop(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_error_ingest_drop(text, text) TO service_role;

-- 3) One-shot verification: insert tagged occurrence, delete just those rows, return proof
CREATE OR REPLACE FUNCTION public.verify_error_pipeline(_label text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _err_id uuid;
  _deleted integer;
  _lbl text := COALESCE(_label, 'verify-' || substr(gen_random_uuid()::text,1,8));
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'admin required';
  END IF;

  INSERT INTO public.client_error_occurrences (
    dedupe_key, user_id, browser_instance_hash, route, source, message,
    user_agent_summary, context, occurred_at
  ) VALUES (
    'verify::' || _lbl, auth.uid(), 'verify', '/admin/errors', 'verify-pipeline',
    'pipeline verification (auto-deleted)', 'verify',
    jsonb_build_object('verification_label', _lbl), now()
  );

  DELETE FROM public.client_error_occurrences
    WHERE context->>'verification_label' = _lbl;
  GET DIAGNOSTICS _deleted = ROW_COUNT;

  RETURN jsonb_build_object(
    'label', _lbl,
    'inserted', 1,
    'deleted', _deleted,
    'verified_at', now()
  );
END;
$$;
REVOKE EXECUTE ON FUNCTION public.verify_error_pipeline(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_error_pipeline(text) TO authenticated, service_role;

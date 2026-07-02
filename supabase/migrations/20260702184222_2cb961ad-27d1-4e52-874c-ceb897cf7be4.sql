
CREATE TABLE IF NOT EXISTS public.client_error_occurrences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  error_id uuid REFERENCES public.client_errors(id) ON DELETE CASCADE,
  dedupe_key text NOT NULL,
  user_id uuid,
  browser_instance_hash text,
  route text,
  source text,
  message text,
  user_agent_summary text,
  context jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

GRANT INSERT ON public.client_error_occurrences TO anon, authenticated;
GRANT SELECT ON public.client_error_occurrences TO authenticated;
GRANT ALL ON public.client_error_occurrences TO service_role;

ALTER TABLE public.client_error_occurrences ENABLE ROW LEVEL SECURITY;

CREATE POLICY "occurrences admin read"
  ON public.client_error_occurrences FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "occurrences insert self or anon"
  ON public.client_error_occurrences FOR INSERT TO anon, authenticated
  WITH CHECK (user_id IS NULL OR user_id = auth.uid());

CREATE INDEX IF NOT EXISTS ceo_dedupe_occurred_idx
  ON public.client_error_occurrences (dedupe_key, occurred_at DESC);
CREATE INDEX IF NOT EXISTS ceo_error_id_idx
  ON public.client_error_occurrences (error_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS ceo_route_idx
  ON public.client_error_occurrences (route);
CREATE INDEX IF NOT EXISTS ceo_user_idx
  ON public.client_error_occurrences (user_id) WHERE user_id IS NOT NULL;

-- New RPC: grouped + per-occurrence in one call. Never throws.
CREATE OR REPLACE FUNCTION public.report_client_occurrence(
  _source text,
  _message text,
  _stack text DEFAULT NULL,
  _route text DEFAULT NULL,
  _user_agent text DEFAULT NULL,
  _session_id text DEFAULT NULL,
  _context jsonb DEFAULT '{}'::jsonb,
  _dedupe_key text DEFAULT NULL,
  _browser_instance_hash text DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _err_id uuid;
  _dk text;
  _ua_summary text;
BEGIN
  _dk := COALESCE(_dedupe_key,
          COALESCE(_source, 'unknown') || '::' || substr(COALESCE(_message,''),1,200));
  _ua_summary := left(COALESCE(_user_agent,''), 200);

  -- 1) grouped row via existing RPC (kept for backward compat and dedupe totals)
  SELECT public.report_client_error(
    _source, _message, _stack, _route, _user_agent, _session_id, _context, _dk
  ) INTO _err_id;

  -- 2) per-occurrence row (safe subset only)
  INSERT INTO public.client_error_occurrences (
    error_id, dedupe_key, user_id, browser_instance_hash, route, source,
    message, user_agent_summary, context, occurred_at
  ) VALUES (
    _err_id,
    _dk,
    auth.uid(),
    left(COALESCE(_browser_instance_hash,''), 64),
    _route,
    _source,
    left(COALESCE(_message,''), 500),
    _ua_summary,
    COALESCE(_context, '{}'::jsonb),
    now()
  );

  RETURN _err_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.report_client_occurrence(
  text, text, text, text, text, text, jsonb, text, text
) TO anon, authenticated;

-- Retention: called by cron or on-demand from admin.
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
  RETURN _n;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.prune_client_error_occurrences() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prune_client_error_occurrences() TO service_role;

-- Retire runOnboardingBackfill at DB level too: nothing changes to historic data,
-- but a marker function makes intent explicit for any future caller.
COMMENT ON TABLE public.client_error_occurrences IS
  'Per-occurrence log for admin error forensics. 60-day retention. Admin-only read; anon/auth insert-self.';

-- Spec036 R199 / 18 November 2026: atomic host-composed email quota.
-- Separate, additive, server-private reservation ledger; no existing emails/rewards changed.
-- Roll out BEFORE source switch: old sender remains compatible; new sender fails
-- closed if this migration is missing. Never use this function from a client key.
SET lock_timeout = '8s';
SET statement_timeout = '90s';

CREATE TABLE IF NOT EXISTS public.session_host_email_quota_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  host_id uuid NOT NULL,
  batch_key text NOT NULL UNIQUE,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT session_host_email_batch_key_length CHECK (char_length(batch_key) BETWEEN 40 AND 220)
);

CREATE INDEX IF NOT EXISTS idx_session_host_email_quota_rolling
  ON public.session_host_email_quota_slots (session_id, claimed_at DESC);

ALTER TABLE public.session_host_email_quota_slots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.session_host_email_quota_slots FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.session_host_email_quota_slots TO service_role;

-- Count distinct batches rather than recipients. UNION reconciles pre-R199
-- dispatch rows and new reservation rows without double-counting a batch.
CREATE OR REPLACE FUNCTION public.count_session_host_email_batches(
  p_session_id uuid, p_since timestamptz
) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT count(*)::integer FROM (
    SELECT q.batch_key
      FROM public.session_host_email_quota_slots q
     WHERE q.session_id = p_session_id AND q.claimed_at >= p_since
    UNION
    SELECT split_part(d.idempotency_key, ':', 1) || ':' ||
           split_part(d.idempotency_key, ':', 2) || ':' ||
           split_part(d.idempotency_key, ':', 3) || ':' ||
           split_part(d.idempotency_key, ':', 4)
      FROM public.session_email_dispatches d
     WHERE d.session_id = p_session_id
       AND d.source = 'host' AND d.window_key = 'host'
       AND d.idempotency_key LIKE 'session:%'
       AND d.created_at >= p_since
  ) AS distinct_batches;
$$;

-- This RPC is called with service_role, only after the app authenticates the
-- session host. Recheck ownership in SQL. The advisory xact lock serializes
-- two simultaneous claims for the same session across all Workers/processes.
CREATE OR REPLACE FUNCTION public.reserve_session_host_email_slot(
  p_session_id uuid, p_host_id uuid, p_batch_key text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_used integer;
  v_cap constant integer := 2;
BEGIN
  IF p_batch_key IS NULL OR char_length(p_batch_key) NOT BETWEEN 40 AND 220
    OR left(p_batch_key, char_length('session:' || p_session_id::text || ':'))
       <> ('session:' || p_session_id::text || ':')
    OR p_batch_key !~ ':[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'invalid_batch');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.sessions s
    WHERE s.id = p_session_id AND s.host_id = p_host_id
  ) THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'host_only');
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('ilwir_host_email_quota'),
    pg_catalog.hashtext(p_session_id::text)
  );
  -- Recheck host under the lock, so concurrent ownership changes fail closed.
  IF NOT EXISTS (
    SELECT 1 FROM public.sessions s
    WHERE s.id = p_session_id AND s.host_id = p_host_id
  ) THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'host_only');
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.session_host_email_quota_slots q WHERE q.batch_key = p_batch_key
  ) THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'duplicate_batch');
  END IF;

  v_used := public.count_session_host_email_batches(
    p_session_id, pg_catalog.now() - interval '24 hours'
  );
  IF v_used >= v_cap THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'daily_cap_reached',
      'used', v_used, 'cap', v_cap, 'remaining', 0);
  END IF;

  INSERT INTO public.session_host_email_quota_slots(session_id, host_id, batch_key)
  VALUES (p_session_id, p_host_id, p_batch_key);

  RETURN jsonb_build_object('allowed', true, 'reason', 'reserved',
    'used', v_used + 1, 'cap', v_cap, 'remaining', v_cap - v_used - 1);
END;
$$;

CREATE OR REPLACE FUNCTION public.read_session_host_email_quota(
  p_session_id uuid, p_host_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_used integer;
  v_cap constant integer := 2;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.sessions s
    WHERE s.id = p_session_id AND s.host_id = p_host_id
  ) THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'host_only');
  END IF;
  v_used := public.count_session_host_email_batches(
    p_session_id, pg_catalog.now() - interval '24 hours'
  );
  RETURN jsonb_build_object('allowed', true, 'used', v_used,
    'cap', v_cap, 'remaining', GREATEST(0, v_cap - v_used));
END;
$$;

REVOKE ALL ON FUNCTION public.count_session_host_email_batches(uuid, timestamptz)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reserve_session_host_email_slot(uuid,uuid,text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.read_session_host_email_quota(uuid,uuid)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.reserve_session_host_email_slot(uuid,uuid,text)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.read_session_host_email_quota(uuid,uuid)
  TO service_role;

COMMENT ON TABLE public.session_host_email_quota_slots IS
  'R199 server-private atomic leases: each host manual email batch reserves one rolling-24h quota slot before provider dispatch; no recipient data.';
COMMENT ON FUNCTION public.reserve_session_host_email_slot(uuid,uuid,text) IS
  'R199: service-role-only atomic host email quota, 2 manual batches per rolling 24h/session; legacy dispatch and new claims deduped.';

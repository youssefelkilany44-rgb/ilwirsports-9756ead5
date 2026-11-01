-- Enforce the existing Free host limit at every sessions write boundary.
-- The membership lookup is private and intentionally does not alter the
-- public get_active_membership_tier function or its callers.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public._try_host_session_cap_lock(p_host uuid)
RETURNS boolean
LANGUAGE sql
VOLATILE
SET search_path = ''
AS $$
  SELECT pg_catalog.pg_try_advisory_xact_lock(
    pg_catalog.hashtextextended('ilwir.free_host_session_cap:' || p_host::text, 0)
  )
$$;

CREATE OR REPLACE FUNCTION public.enforce_free_host_session_cap()
RETURNS trigger
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_first uuid;
  v_second uuid;
  v_now timestamptz;
  v_tier text;
  v_count integer;
BEGIN
  -- These writes cannot add an upcoming noncancelled session. Leave edits,
  -- cancellations and moves out of the population unrestricted.
  IF NEW.status::text = 'cancelled' OR NEW.start_at IS NULL
     OR NEW.start_at < clock_timestamp() THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.host_id IS NOT DISTINCT FROM NEW.host_id
     AND OLD.status::text <> 'cancelled' AND OLD.start_at >= NEW.start_at THEN
    RETURN NULL;
  END IF;

  -- The post-lock membership and count queries require fresh snapshots.
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'HOST_CAP_READ_COMMITTED_REQUIRED' USING ERRCODE = '25000';
  END IF;

  -- A transfer can affect two hosts; order UUIDs before the nonblocking locks.
  v_first := NEW.host_id;
  IF TG_OP = 'UPDATE' AND OLD.host_id IS DISTINCT FROM NEW.host_id THEN
    IF OLD.host_id < NEW.host_id THEN
      v_first := OLD.host_id; v_second := NEW.host_id;
    ELSE
      v_second := OLD.host_id;
    END IF;
  END IF;
  IF NOT public._try_host_session_cap_lock(v_first) THEN
    RAISE EXCEPTION 'HOST_CAP_BUSY_RETRY' USING ERRCODE = '55P03';
  END IF;
  IF v_second IS NOT NULL AND NOT public._try_host_session_cap_lock(v_second) THEN
    RAISE EXCEPTION 'HOST_CAP_BUSY_RETRY' USING ERRCODE = '55P03';
  END IF;

  -- Re-read wall time after the locks; the volatile function's following SQL
  -- statements get current READ COMMITTED snapshots. No role is exempted.
  v_now := clock_timestamp();
  IF NEW.start_at < v_now THEN RETURN NULL; END IF;
  IF TG_OP = 'UPDATE' AND OLD.host_id IS NOT DISTINCT FROM NEW.host_id
     AND OLD.status::text <> 'cancelled' AND OLD.start_at >= v_now THEN
    RETURN NULL;
  END IF;

  SELECT m.tier::text INTO v_tier FROM public.memberships m
  WHERE m.user_id = NEW.host_id AND m.status::text IN ('active', 'cancelled')
    AND (m.period_end IS NULL OR m.period_end > v_now)
  ORDER BY CASE m.tier::text WHEN 'elite' THEN 4 WHEN 'pro' THEN 3 WHEN 'plus' THEN 2 ELSE 1 END DESC,
           m.period_end DESC NULLS LAST
  LIMIT 1;
  IF v_tier IN ('plus', 'pro', 'elite') THEN RETURN NULL; END IF;

  SELECT count(*) INTO v_count FROM public.sessions s
  WHERE s.host_id = NEW.host_id AND s.status::text <> 'cancelled' AND s.start_at >= v_now;
  IF v_count > 2 THEN
    RAISE EXCEPTION 'MEMBERSHIP_REQUIRED:host.unlimited:Free hosts can have 2 active sessions. Upgrade to ILWIR+ for unlimited hosting.'
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NULL;
END $$;

-- Trigger and helper are internal. Revoking EXECUTE does not prevent the
-- owner-created trigger from enforcing writes for authenticated/service roles.
REVOKE ALL ON FUNCTION public._try_host_session_cap_lock(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.enforce_free_host_session_cap() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS enforce_free_host_session_cap ON public.sessions;
-- AFTER avoids refusing a no-op ON CONFLICT DO NOTHING recurrence retry and
-- counts all rows from a multirow statement before permitting it to commit.
CREATE TRIGGER enforce_free_host_session_cap AFTER INSERT OR UPDATE ON public.sessions
  FOR EACH ROW EXECUTE FUNCTION public.enforce_free_host_session_cap();

NOTIFY pgrst, 'reload schema';
COMMIT;

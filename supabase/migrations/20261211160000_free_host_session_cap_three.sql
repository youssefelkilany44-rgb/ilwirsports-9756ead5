-- 2026-12-11 — Free host active-session cap raised from 2 to 3.

-- Owner decision, 2026-12-11 14:18 (+08). Product policy change, not a defect fix.

--

-- The cap lives in two places and they must ship together:

--   1. this trigger — authoritative, runs on every sessions INSERT/UPDATE

--   2. FREE_LIMITS.hostActiveMax in src/lib/membership-perks.ts — pre-check,

--      refusal message and the Host Limit nudge

--

-- 20261101114000_free_host_session_cap.sql is already applied and must NOT be

-- edited. This migration replaces the function it created and rebinds the

-- trigger, so the trigger change reads first.

BEGIN;

SET LOCAL lock_timeout = '5s';



CREATE OR REPLACE FUNCTION public.enforce_free_host_session_cap()

RETURNS trigger

LANGUAGE plpgsql

VOLATILE

SECURITY DEFINER

SET search_path = ''

AS $$

DECLARE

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

     AND OLD.status::text <> 'cancelled' AND OLD.start_at >= clock_timestamp() THEN

    RETURN NULL;

  END IF;



  -- The preceding BEFORE trigger acquired the per-host transaction lock.

  -- Read Committed gives the following volatile SQL statements fresh snapshots

  -- after any competing writer has committed.

  IF current_setting('transaction_isolation') <> 'read committed' THEN

    RAISE EXCEPTION 'HOST_CAP_READ_COMMITTED_REQUIRED' USING ERRCODE = '25000';

  END IF;



  -- Re-read wall time after the lock. No role is exempted.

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

  -- Count includes the row just written, so the third upcoming session is the

  -- last one allowed on Free.

  IF v_count > 3 THEN

    RAISE EXCEPTION 'MEMBERSHIP_REQUIRED:host.unlimited:Free hosts can have 3 active sessions. Upgrade to ILWIR+ for unlimited hosting.'

      USING ERRCODE = 'P0001';

  END IF;

  RETURN NULL;

END $$;



-- Re-affirm the internal surface: the trigger fires as its owner either way,

-- and no client role may call it.

REVOKE ALL ON FUNCTION public.enforce_free_host_session_cap() FROM PUBLIC, anon, authenticated, service_role;



DROP TRIGGER IF EXISTS enforce_free_host_session_cap ON public.sessions;

CREATE TRIGGER enforce_free_host_session_cap AFTER INSERT OR UPDATE ON public.sessions

  FOR EACH ROW EXECUTE FUNCTION public.enforce_free_host_session_cap();



-- Fail the migration loudly if the replaced body did not take.

DO $$

BEGIN

  IF position('3 active sessions' in pg_get_functiondef('public.enforce_free_host_session_cap()'::regprocedure)) = 0 THEN

    RAISE EXCEPTION 'free host cap migration did not apply the three-session message';

  END IF;

END $$;



NOTIFY pgrst, 'reload schema';

COMMIT;

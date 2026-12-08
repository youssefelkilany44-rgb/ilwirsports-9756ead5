-- Host +80 XP fires on EVERY session instance (owner ruling 8 Dec 2026),
-- including each recurrence of a weekly session, once 3+ distinct non-host
-- players join. Previously restricted to root sessions (parent_session_id IS
-- NULL), which under-paid recurring hosts. Still once per session instance
-- (xp_events dedupe + explicit existence check), non-cancelled only.
SET lock_timeout = '8s';
CREATE OR REPLACE FUNCTION public.xp_on_session_hosted_first_join()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $$
DECLARE
  v_host_id uuid;
  v_non_host_count integer;
BEGIN
  IF NEW.status NOT IN ('joined', 'attended') THEN
    RETURN NEW;
  END IF;

  SELECT s.host_id INTO v_host_id
  FROM public.sessions s
  WHERE s.id = NEW.session_id
    AND s.status IS DISTINCT FROM 'cancelled'::public.session_status;

  IF v_host_id IS NULL OR NEW.user_id = v_host_id THEN
    RETURN NEW;
  END IF;

  -- Once per session instance.
  IF EXISTS (
    SELECT 1 FROM public.xp_events
    WHERE user_id = v_host_id
      AND reason = 'session_hosted'
      AND ref_type = 'session'
      AND ref_id = NEW.session_id
  ) THEN
    RETURN NEW;
  END IF;

  SELECT COUNT(DISTINCT sp.user_id) INTO v_non_host_count
  FROM public.session_participants sp
  WHERE sp.session_id = NEW.session_id
    AND sp.user_id <> v_host_id
    AND sp.status IN ('joined', 'attended');

  IF v_non_host_count >= 3 THEN
    PERFORM public.award_xp(v_host_id, 80, 'session_hosted', 'session', NEW.session_id);
  END IF;

  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.xp_on_session_hosted_first_join() FROM PUBLIC, anon, authenticated;

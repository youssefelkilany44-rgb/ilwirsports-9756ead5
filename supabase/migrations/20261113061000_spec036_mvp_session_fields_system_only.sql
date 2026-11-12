-- Spec036 A97: authenticated hosts must not forge MVP winner/deadline
-- fields through generic sessions UPDATE/INSERT RLS.
-- The service-role cron and service-role opener remain fully functional.
CREATE OR REPLACE FUNCTION public.guard_session_mvp_system_columns()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF COALESCE(auth.role(), '') IN ('anon','authenticated') THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.mvp_user_id IS NOT NULL OR NEW.mvp_resolved_at IS NOT NULL
        OR NEW.mvp_voting_closes_at IS NOT NULL THEN
        RAISE EXCEPTION 'session_mvp_system_owned' USING ERRCODE='42501';
      END IF;
    ELSIF NEW.mvp_user_id IS DISTINCT FROM OLD.mvp_user_id
       OR NEW.mvp_resolved_at IS DISTINCT FROM OLD.mvp_resolved_at
       OR NEW.mvp_voting_closes_at IS DISTINCT FROM OLD.mvp_voting_closes_at THEN
      RAISE EXCEPTION 'session_mvp_system_owned' USING ERRCODE='42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS guard_session_mvp_system_columns ON public.sessions;
CREATE TRIGGER guard_session_mvp_system_columns
BEFORE INSERT OR UPDATE ON public.sessions
FOR EACH ROW EXECUTE FUNCTION public.guard_session_mvp_system_columns();
REVOKE ALL ON FUNCTION public.guard_session_mvp_system_columns() FROM PUBLIC,anon,authenticated;

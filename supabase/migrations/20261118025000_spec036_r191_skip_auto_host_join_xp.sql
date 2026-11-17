-- Spec 036 R191: a host is auto-seated in each generated recurring child.
-- This is metadata initialization, NOT the host voluntarily joining another
-- match. Prevent phantom +20 session_joined XP while keeping actual QR-backed
-- attendance and all non-host participant XP rules unchanged.
CREATE OR REPLACE FUNCTION public.xp_on_participant_change()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = 'public'
AS $function$
DECLARE
  v_auto_host_child boolean := false;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.sessions s
      WHERE s.id = NEW.session_id
        AND s.parent_session_id IS NOT NULL
        AND s.host_id = NEW.user_id
    ) INTO v_auto_host_child;

    IF (NEW.status = 'joined' OR NEW.status = 'attended')
       AND NOT v_auto_host_child THEN
      PERFORM public.award_xp(NEW.user_id, 20, 'session_joined', 'session', NEW.session_id);
    END IF;

    -- Preserve real player or host verified attendance, even on a child.
    IF NEW.status = 'attended' AND NEW.attended_at IS NOT NULL THEN
      PERFORM public.award_xp(
        NEW.user_id, 40, 'session_attended', 'session', NEW.session_id,
        jsonb_build_object('verified', true, 'provenance', 'qr_backed')
      );
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.status = 'attended'
       AND NEW.attended_at IS NOT NULL
       AND (OLD.attended_at IS NULL OR OLD.status <> 'attended') THEN
      PERFORM public.award_xp(
        NEW.user_id, 40, 'session_attended', 'session', NEW.session_id,
        jsonb_build_object('verified', true, 'provenance', 'qr_backed')
      );
    END IF;
  END IF;
  RETURN NEW;
END
$function$;

-- Trigger-only function: deny arbitrary direct calls, keep existing trigger
-- execution intact. No end-user or anonymous direct EXECUTE privilege.
REVOKE ALL ON FUNCTION public.xp_on_participant_change() FROM PUBLIC, anon, authenticated;

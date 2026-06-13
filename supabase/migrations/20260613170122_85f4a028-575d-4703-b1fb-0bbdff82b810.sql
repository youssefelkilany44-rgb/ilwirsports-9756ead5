CREATE OR REPLACE FUNCTION public.xp_on_participant_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'joined' OR NEW.status = 'attended' THEN
      PERFORM award_xp(NEW.user_id, 20, 'session_joined', 'session', NEW.session_id);
    END IF;
    IF NEW.status = 'attended' THEN
      PERFORM award_xp(NEW.user_id, 40, 'session_attended', 'session', NEW.session_id);
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.status = 'attended' AND OLD.status <> 'attended' THEN
      PERFORM award_xp(NEW.user_id, 40, 'session_attended', 'session', NEW.session_id);
    END IF;
  END IF;
  RETURN NEW;
END $$;
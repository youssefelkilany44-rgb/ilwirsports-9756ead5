-- Helper: fan out a club_competition_published notification to every club member
-- except the actor. Idempotent-friendly (callers guard the trigger condition).
CREATE OR REPLACE FUNCTION public.fanout_club_competition_published(
  _club_id uuid,
  _competition_kind text,        -- 'league' | 'tournament'
  _competition_id uuid,
  _competition_name text,
  _actor_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _club_name text;
  _link text;
BEGIN
  SELECT name INTO _club_name FROM public.clubs WHERE id = _club_id;
  IF _club_name IS NULL THEN
    RETURN;
  END IF;

  _link := CASE _competition_kind
    WHEN 'league' THEN '/leagues/' || _competition_id::text
    WHEN 'tournament' THEN '/tournaments/' || _competition_id::text
    ELSE '/'
  END;

  INSERT INTO public.notifications (user_id, type, title, body, link)
  SELECT
    cm.user_id,
    'club_competition_published',
    _club_name || ' published a new ' || _competition_kind,
    _competition_name,
    _link
  FROM public.club_members cm
  WHERE cm.club_id = _club_id
    AND cm.user_id <> COALESCE(_actor_id, '00000000-0000-0000-0000-000000000000'::uuid);
END;
$$;

REVOKE ALL ON FUNCTION public.fanout_club_competition_published(uuid, text, uuid, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fanout_club_competition_published(uuid, text, uuid, text, uuid) TO service_role;

-- Trigger fn: leagues draft -> open
CREATE OR REPLACE FUNCTION public.trg_leagues_publish_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.club_id IS NOT NULL
     AND NEW.status = 'open'
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status)
     AND (TG_OP = 'INSERT' OR OLD.status = 'draft') THEN
    PERFORM public.fanout_club_competition_published(
      NEW.club_id,
      'league',
      NEW.id,
      NEW.name,
      COALESCE(NEW.organizer_user_id, NEW.organizer_id)
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_leagues_publish_notify ON public.leagues;
CREATE TRIGGER trg_leagues_publish_notify
AFTER INSERT OR UPDATE OF status ON public.leagues
FOR EACH ROW
EXECUTE FUNCTION public.trg_leagues_publish_notify();

-- Trigger fn: tournaments draft -> open
CREATE OR REPLACE FUNCTION public.trg_tournaments_publish_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.club_id IS NOT NULL
     AND NEW.status = 'open'
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status)
     AND (TG_OP = 'INSERT' OR OLD.status = 'draft') THEN
    PERFORM public.fanout_club_competition_published(
      NEW.club_id,
      'tournament',
      NEW.id,
      NEW.name,
      NEW.created_by
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tournaments_publish_notify ON public.tournaments;
CREATE TRIGGER trg_tournaments_publish_notify
AFTER INSERT OR UPDATE OF status ON public.tournaments
FOR EACH ROW
EXECUTE FUNCTION public.trg_tournaments_publish_notify();
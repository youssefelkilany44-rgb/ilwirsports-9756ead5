
-- ============ XP engine ============
CREATE TYPE public.xp_reason AS ENUM (
  'session_joined','session_attended','session_hosted','mvp','prayer','streak_bonus','manual'
);

CREATE TABLE public.xp_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  amount integer NOT NULL CHECK (amount <> 0),
  reason public.xp_reason NOT NULL,
  ref_type text,
  ref_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX xp_events_user_idx ON public.xp_events(user_id, created_at DESC);
CREATE UNIQUE INDEX xp_events_dedupe_idx
  ON public.xp_events(user_id, reason, ref_type, ref_id)
  WHERE ref_id IS NOT NULL;

ALTER TABLE public.xp_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "xp_events read own"
  ON public.xp_events FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(),'admin'));

-- writes happen only via SECURITY DEFINER triggers / functions; no insert policy

-- ============ award helper ============
CREATE OR REPLACE FUNCTION public.award_xp(
  _user_id uuid, _amount int, _reason public.xp_reason,
  _ref_type text DEFAULT NULL, _ref_id uuid DEFAULT NULL,
  _meta jsonb DEFAULT '{}'::jsonb
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF _user_id IS NULL OR _amount = 0 THEN RETURN; END IF;
  INSERT INTO public.xp_events(user_id, amount, reason, ref_type, ref_id, metadata)
  VALUES (_user_id, _amount, _reason, _ref_type, _ref_id, COALESCE(_meta,'{}'::jsonb))
  ON CONFLICT DO NOTHING;
END $$;

-- ============ session_participants triggers ============
CREATE OR REPLACE FUNCTION public.xp_on_participant_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'joined' OR NEW.status = 'attended' THEN
      PERFORM award_xp(NEW.user_id, 40, 'session_joined', 'session', NEW.session_id);
    END IF;
    IF NEW.status = 'attended' THEN
      PERFORM award_xp(NEW.user_id, 20, 'session_attended', 'session', NEW.session_id);
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.status = 'attended' AND OLD.status <> 'attended' THEN
      PERFORM award_xp(NEW.user_id, 20, 'session_attended', 'session', NEW.session_id);
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_xp_participant
AFTER INSERT OR UPDATE ON public.session_participants
FOR EACH ROW EXECUTE FUNCTION public.xp_on_participant_change();

-- ============ sessions hosted ============
CREATE OR REPLACE FUNCTION public.xp_on_session_hosted() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM award_xp(NEW.host_id, 80, 'session_hosted', 'session', NEW.id);
  RETURN NEW;
END $$;

CREATE TRIGGER trg_xp_session_hosted
AFTER INSERT ON public.sessions
FOR EACH ROW EXECUTE FUNCTION public.xp_on_session_hosted();

-- ============ MVP awarded ============
CREATE OR REPLACE FUNCTION public.xp_on_mvp() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.mvp_user_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR OLD.mvp_user_id IS DISTINCT FROM NEW.mvp_user_id) THEN
    PERFORM award_xp(NEW.mvp_user_id, 120, 'mvp', 'match', NEW.id);
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_xp_mvp
AFTER INSERT OR UPDATE OF mvp_user_id ON public.tournament_matches
FOR EACH ROW EXECUTE FUNCTION public.xp_on_mvp();

-- ============ prayer log ============
CREATE OR REPLACE FUNCTION public.xp_on_prayer() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM award_xp(NEW.user_id, 15, 'prayer', 'prayer', NEW.id,
                   jsonb_build_object('prayer', NEW.prayer, 'date', NEW.prayer_date));
  RETURN NEW;
END $$;

CREATE TRIGGER trg_xp_prayer
AFTER INSERT ON public.prayer_logs
FOR EACH ROW EXECUTE FUNCTION public.xp_on_prayer();

-- ============ Backfill historical activity ============
INSERT INTO public.xp_events (user_id, amount, reason, ref_type, ref_id, created_at)
SELECT user_id, 40, 'session_joined', 'session', session_id, joined_at
FROM public.session_participants
WHERE status IN ('joined','attended')
ON CONFLICT DO NOTHING;

INSERT INTO public.xp_events (user_id, amount, reason, ref_type, ref_id, created_at)
SELECT user_id, 20, 'session_attended', 'session', session_id, joined_at
FROM public.session_participants
WHERE status = 'attended'
ON CONFLICT DO NOTHING;

INSERT INTO public.xp_events (user_id, amount, reason, ref_type, ref_id, created_at)
SELECT host_id, 80, 'session_hosted', 'session', id, created_at
FROM public.sessions
ON CONFLICT DO NOTHING;

INSERT INTO public.xp_events (user_id, amount, reason, ref_type, ref_id, created_at)
SELECT mvp_user_id, 120, 'mvp', 'match', id, COALESCE(completed_at, created_at)
FROM public.tournament_matches
WHERE mvp_user_id IS NOT NULL
ON CONFLICT DO NOTHING;

INSERT INTO public.xp_events (user_id, amount, reason, ref_type, ref_id, created_at)
SELECT user_id, 15, 'prayer', 'prayer', id, prayed_at
FROM public.prayer_logs
ON CONFLICT DO NOTHING;

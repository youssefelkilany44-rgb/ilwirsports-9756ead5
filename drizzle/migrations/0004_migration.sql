SET lock_timeout = '8s';

-- Badges: only the server (service role) or admins can grant achievements.
DROP POLICY IF EXISTS "user_achievements insert own" ON public.user_achievements;
CREATE POLICY "user_achievements insert admin" ON public.user_achievements
  FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

-- Participants: self-inserts may only join or waitlist, never claim attendance.
CREATE OR REPLACE FUNCTION public.guard_session_participant_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE actor uuid := auth.uid();
BEGIN
  IF auth.role() = 'service_role' OR actor IS NULL THEN
    RETURN NEW;
  END IF;
  IF public.is_session_host(NEW.session_id, actor)
     OR public.has_role(actor, 'admin'::public.app_role) THEN
    RETURN NEW;
  END IF;
  IF NEW.status NOT IN ('joined'::public.participant_status, 'waitlist'::public.participant_status)
     OR NEW.attended_at IS NOT NULL THEN
    RAISE EXCEPTION 'participant_insert_forbidden_status' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_session_participant_insert() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS guard_session_participant_insert ON public.session_participants;
CREATE TRIGGER guard_session_participant_insert
  BEFORE INSERT ON public.session_participants
  FOR EACH ROW EXECUTE FUNCTION public.guard_session_participant_insert();

-- Store payment methods: singleton public projection; scope reads to that row.
DROP POLICY IF EXISTS "Public reads payment methods" ON public.public_payment_methods;
CREATE POLICY "Public reads payment methods" ON public.public_payment_methods
  FOR SELECT TO anon, authenticated USING (id = 1);
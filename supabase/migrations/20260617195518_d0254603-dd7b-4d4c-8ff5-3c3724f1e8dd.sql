
-- 1) Columns on tournaments
ALTER TABLE public.tournaments
  ADD COLUMN IF NOT EXISTS early_bird_pct integer,
  ADD COLUMN IF NOT EXISTS early_bird_until timestamptz,
  ADD COLUMN IF NOT EXISTS teams_joined integer NOT NULL DEFAULT 0;

-- 2) Column on tournament_matches: link to a session for QR check-in reuse
ALTER TABLE public.tournament_matches
  ADD COLUMN IF NOT EXISTS session_id uuid REFERENCES public.sessions(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_tm_session ON public.tournament_matches(session_id);

-- 3) Status enum for registrations
DO $$ BEGIN
  CREATE TYPE public.tournament_registration_status AS ENUM
    ('pending_payment','confirmed','withdrawn','refunded','waitlist');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 4) tournament_registrations table
CREATE TABLE IF NOT EXISTS public.tournament_registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id uuid NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES public.tournament_teams(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,                       -- captain (no FK to auth.users by policy)
  status public.tournament_registration_status NOT NULL DEFAULT 'pending_payment',
  payment_method text,                          -- 'hitpay' | 'duitnow_receipt' | NULL (free)
  payment_ref text,
  amount_cents integer NOT NULL DEFAULT 0,
  approved_by uuid,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tournament_id, team_id)
);

CREATE INDEX IF NOT EXISTS idx_treg_tournament ON public.tournament_registrations(tournament_id);
CREATE INDEX IF NOT EXISTS idx_treg_user ON public.tournament_registrations(user_id);
CREATE INDEX IF NOT EXISTS idx_treg_status ON public.tournament_registrations(tournament_id, status);

-- 5) GRANTs (in same migration — required)
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tournament_registrations TO authenticated;
GRANT ALL ON public.tournament_registrations TO service_role;

-- 6) RLS
ALTER TABLE public.tournament_registrations ENABLE ROW LEVEL SECURITY;

-- captain can read own
CREATE POLICY "treg_select_own"
  ON public.tournament_registrations FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- organizer (tournament creator) can read all rows for their tournament
CREATE POLICY "treg_select_organizer"
  ON public.tournament_registrations FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.tournaments t
    WHERE t.id = tournament_id AND t.created_by = auth.uid()
  ));

-- admin/super_admin read all
CREATE POLICY "treg_select_admin"
  ON public.tournament_registrations FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin'));

-- captain inserts their own pending row
CREATE POLICY "treg_insert_own"
  ON public.tournament_registrations FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

-- captain updates own (withdraw / attach payment_ref) — cannot self-approve
CREATE POLICY "treg_update_own"
  ON public.tournament_registrations FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- organizer can update (approve/refund) rows for their tournament
CREATE POLICY "treg_update_organizer"
  ON public.tournament_registrations FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.tournaments t WHERE t.id = tournament_id AND t.created_by = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.tournaments t WHERE t.id = tournament_id AND t.created_by = auth.uid()));

-- admin update all
CREATE POLICY "treg_update_admin"
  ON public.tournament_registrations FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin'))
  WITH CHECK (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin'));

-- 7) touch_updated_at trigger
CREATE TRIGGER trg_treg_touch
  BEFORE UPDATE ON public.tournament_registrations
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- 8) Capacity + waitlist + teams_joined maintenance
CREATE OR REPLACE FUNCTION public.tournament_registration_capacity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_max integer;
  v_confirmed integer;
BEGIN
  -- On transition INTO 'confirmed', enforce capacity; overflow -> waitlist
  IF NEW.status = 'confirmed' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'confirmed') THEN
    SELECT max_teams INTO v_max FROM public.tournaments WHERE id = NEW.tournament_id FOR UPDATE;
    SELECT count(*) INTO v_confirmed
      FROM public.tournament_registrations
      WHERE tournament_id = NEW.tournament_id
        AND status = 'confirmed'
        AND id <> NEW.id;
    IF v_max IS NOT NULL AND v_confirmed >= v_max THEN
      NEW.status := 'waitlist';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_treg_capacity
  BEFORE INSERT OR UPDATE OF status ON public.tournament_registrations
  FOR EACH ROW EXECUTE FUNCTION public.tournament_registration_capacity();

CREATE OR REPLACE FUNCTION public.tournament_registration_count_sync()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_tid uuid;
BEGIN
  v_tid := COALESCE(NEW.tournament_id, OLD.tournament_id);
  UPDATE public.tournaments t
    SET teams_joined = (
      SELECT count(*) FROM public.tournament_registrations r
      WHERE r.tournament_id = v_tid AND r.status = 'confirmed'
    )
  WHERE t.id = v_tid;
  RETURN NULL;
END $$;

CREATE TRIGGER trg_treg_count_sync
  AFTER INSERT OR UPDATE OF status OR DELETE ON public.tournament_registrations
  FOR EACH ROW EXECUTE FUNCTION public.tournament_registration_count_sync();

REVOKE EXECUTE ON FUNCTION public.tournament_registration_capacity() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.tournament_registration_count_sync() FROM PUBLIC, anon, authenticated;

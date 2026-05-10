
-- is_staff helper
CREATE OR REPLACE FUNCTION public.is_staff(_uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _uid
      AND role IN ('admin','super_admin','moderator','store_manager','tournament_manager')
  )
$$;

-- user_suspensions table
CREATE TABLE IF NOT EXISTS public.user_suspensions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  reason text,
  suspended_by uuid,
  suspended_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  lifted_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_user_suspensions_user ON public.user_suspensions(user_id) WHERE lifted_at IS NULL;

ALTER TABLE public.user_suspensions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "suspensions read self or staff" ON public.user_suspensions
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR has_role(auth.uid(),'admin') OR has_role(auth.uid(),'super_admin') OR has_role(auth.uid(),'moderator'));

CREATE POLICY "suspensions manage admin" ON public.user_suspensions
  FOR ALL TO authenticated
  USING (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'super_admin'))
  WITH CHECK (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'super_admin'));

-- is_suspended helper
CREATE OR REPLACE FUNCTION public.is_suspended(_uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_suspensions
    WHERE user_id = _uid
      AND lifted_at IS NULL
      AND (expires_at IS NULL OR expires_at > now())
  )
$$;

-- Reports
DO $$ BEGIN
  CREATE TYPE public.report_target_type AS ENUM ('user','club','session','tournament','product','message','gallery_item');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.report_status AS ENUM ('open','reviewing','resolved','dismissed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL,
  target_type public.report_target_type NOT NULL,
  target_id uuid NOT NULL,
  reason text NOT NULL,
  details text,
  status public.report_status NOT NULL DEFAULT 'open',
  resolved_by uuid,
  resolution_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_reports_status ON public.reports(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_target ON public.reports(target_type, target_id);

ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "reports insert auth" ON public.reports
  FOR INSERT TO authenticated
  WITH CHECK (reporter_id = auth.uid());

CREATE POLICY "reports read own or staff" ON public.reports
  FOR SELECT TO authenticated
  USING (reporter_id = auth.uid() OR has_role(auth.uid(),'admin') OR has_role(auth.uid(),'super_admin') OR has_role(auth.uid(),'moderator'));

CREATE POLICY "reports update staff" ON public.reports
  FOR UPDATE TO authenticated
  USING (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'super_admin') OR has_role(auth.uid(),'moderator'));

CREATE TRIGGER trg_reports_updated
BEFORE UPDATE ON public.reports
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Sponsor columns
ALTER TABLE public.sponsors
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS banner_url text,
  ADD COLUMN IF NOT EXISTS featured boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS homepage_visible boolean NOT NULL DEFAULT true;

-- Featured flags
ALTER TABLE public.clubs ADD COLUMN IF NOT EXISTS featured boolean NOT NULL DEFAULT false;
ALTER TABLE public.sessions ADD COLUMN IF NOT EXISTS featured boolean NOT NULL DEFAULT false;
ALTER TABLE public.tournaments ADD COLUMN IF NOT EXISTS featured boolean NOT NULL DEFAULT false;

-- Broadcast notifications
CREATE OR REPLACE FUNCTION public.admin_broadcast_notification(_title text, _body text, _link text DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE _count integer;
BEGIN
  IF NOT (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'super_admin')) THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;
  INSERT INTO public.notifications(user_id, type, title, body, link)
  SELECT id, 'announcement', _title, _body, _link FROM public.profiles;
  GET DIAGNOSTICS _count = ROW_COUNT;
  RETURN _count;
END $$;

-- Suspension enforcement
CREATE POLICY "clubs insert not suspended" ON public.clubs
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (NOT public.is_suspended(auth.uid()));

CREATE POLICY "sessions insert not suspended" ON public.sessions
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (NOT public.is_suspended(auth.uid()));

CREATE POLICY "tournaments insert not suspended" ON public.tournaments
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (NOT public.is_suspended(auth.uid()));

CREATE POLICY "ann insert not suspended" ON public.club_announcements
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (NOT public.is_suspended(auth.uid()));

CREATE POLICY "chat insert not suspended" ON public.session_chat_messages
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (NOT public.is_suspended(auth.uid()));

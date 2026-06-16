-- ============================================================
-- CLUB FEE PLANS (additive — does not touch clubs/club_members)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.club_membership_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  fee_cents integer NOT NULL CHECK (fee_cents >= 0),
  currency text NOT NULL DEFAULT 'SGD',
  period text NOT NULL CHECK (period IN ('one_time','monthly','yearly')),
  active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS club_membership_plans_club_idx
  ON public.club_membership_plans(club_id, active);

GRANT SELECT ON public.club_membership_plans TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.club_membership_plans TO authenticated;
GRANT ALL ON public.club_membership_plans TO service_role;

ALTER TABLE public.club_membership_plans ENABLE ROW LEVEL SECURITY;

-- Helper: is the caller an owner/admin of this club? Reuses existing club_members shape.
CREATE OR REPLACE FUNCTION public.is_club_admin(_club_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.clubs c
    WHERE c.id = _club_id AND c.owner_id = _user_id
  )
  OR EXISTS (
    SELECT 1 FROM public.club_members cm
    WHERE cm.club_id = _club_id
      AND cm.user_id = _user_id
      AND cm.role IN ('owner','admin')
  );
$$;

CREATE POLICY "plans_read_active_or_admin"
  ON public.club_membership_plans FOR SELECT
  TO anon, authenticated
  USING (active OR public.is_club_admin(club_id, auth.uid()));

CREATE POLICY "plans_insert_admin"
  ON public.club_membership_plans FOR INSERT
  TO authenticated
  WITH CHECK (public.is_club_admin(club_id, auth.uid()));

CREATE POLICY "plans_update_admin"
  ON public.club_membership_plans FOR UPDATE
  TO authenticated
  USING (public.is_club_admin(club_id, auth.uid()))
  WITH CHECK (public.is_club_admin(club_id, auth.uid()));

CREATE POLICY "plans_delete_admin"
  ON public.club_membership_plans FOR DELETE
  TO authenticated
  USING (public.is_club_admin(club_id, auth.uid()));

CREATE OR REPLACE FUNCTION public.tg_touch_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;

DROP TRIGGER IF EXISTS trg_club_membership_plans_touch ON public.club_membership_plans;
CREATE TRIGGER trg_club_membership_plans_touch
  BEFORE UPDATE ON public.club_membership_plans
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- ============================================================
-- CLUB MEMBERSHIPS (paid membership rows; club_members stays the roster)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.club_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  plan_id uuid NOT NULL REFERENCES public.club_membership_plans(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'pending_payment'
    CHECK (status IN ('pending_payment','active','expired','cancelled')),
  started_at timestamptz,
  expires_at timestamptz,
  payment_ref text,           -- HitPay payment id OR DuitNow receipt id
  payment_method text,        -- 'hitpay' | 'duitnow_receipt'
  approved_by uuid,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS club_memberships_club_status_idx
  ON public.club_memberships(club_id, status);
CREATE INDEX IF NOT EXISTS club_memberships_user_idx
  ON public.club_memberships(user_id, status);
CREATE INDEX IF NOT EXISTS club_memberships_expires_idx
  ON public.club_memberships(expires_at) WHERE status = 'active';

GRANT SELECT, INSERT, UPDATE ON public.club_memberships TO authenticated;
GRANT ALL ON public.club_memberships TO service_role;

ALTER TABLE public.club_memberships ENABLE ROW LEVEL SECURITY;

-- Read: own row OR club admin/owner
CREATE POLICY "memberships_select_self_or_admin"
  ON public.club_memberships FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR public.is_club_admin(club_id, auth.uid())
  );

-- Insert: only as self, status must start as pending_payment
CREATE POLICY "memberships_insert_self"
  ON public.club_memberships FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND status = 'pending_payment'
  );

-- Update: club admin/owner can change anything (approvals); user can cancel own pending row
CREATE POLICY "memberships_update_admin"
  ON public.club_memberships FOR UPDATE
  TO authenticated
  USING (public.is_club_admin(club_id, auth.uid()))
  WITH CHECK (public.is_club_admin(club_id, auth.uid()));

CREATE POLICY "memberships_cancel_self_pending"
  ON public.club_memberships FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid() AND status = 'pending_payment')
  WITH CHECK (user_id = auth.uid() AND status IN ('pending_payment','cancelled'));

DROP TRIGGER IF EXISTS trg_club_memberships_touch ON public.club_memberships;
CREATE TRIGGER trg_club_memberships_touch
  BEFORE UPDATE ON public.club_memberships
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- ============================================================
-- Nightly expiry job: flip overdue active rows to expired
-- ============================================================
CREATE OR REPLACE FUNCTION public.expire_club_memberships()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  UPDATE public.club_memberships
     SET status = 'expired', updated_at = now()
   WHERE status = 'active'
     AND expires_at IS NOT NULL
     AND expires_at < now();
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

DO $$ BEGIN
  PERFORM cron.unschedule('expire-club-memberships');
EXCEPTION WHEN OTHERS THEN NULL; END $$;

SELECT cron.schedule(
  'expire-club-memberships',
  '0 3 * * *',
  $$ SELECT public.expire_club_memberships(); $$
);
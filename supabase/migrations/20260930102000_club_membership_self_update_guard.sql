-- MEM-05 (P1): memberships_cancel_self_pending (20260616212848) lets a member
-- UPDATE their own pending_payment row without any column restriction. A
-- member could therefore repoint club_id / plan_id / amount_cents before paying
-- the cheaper request. Non-service callers may no longer change the payment
-- binding. Club admins still approve and reject through
-- memberships_update_admin (status / started_at / expires_at / approved_*),
-- and members can still move their own row from pending_payment to cancelled.
-- Service-role writers (webhook, HitPay payment_ref/payment_url, activation)
-- are unaffected.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.guard_club_membership_self_update()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
BEGIN
  -- Invoker on purpose: current_user must be the caller's role (authenticated
  -- via PostgREST; postgres for migrations/cron), not the function owner.
  IF coalesce(auth.role(), current_setting('request.jwt.claim.role', true)) IS NOT DISTINCT FROM 'service_role'
     OR current_user IN ('postgres', 'supabase_admin', 'service_role') THEN
    RETURN NEW;
  END IF;
  IF ROW(NEW.club_id, NEW.plan_id, NEW.user_id, NEW.amount_cents, NEW.currency,
         NEW.payment_ref, NEW.payment_method)
     IS DISTINCT FROM
     ROW(OLD.club_id, OLD.plan_id, OLD.user_id, OLD.amount_cents, OLD.currency,
         OLD.payment_ref, OLD.payment_method) THEN
    RAISE EXCEPTION 'CLUB_MEMBERSHIP_BINDING_IMMUTABLE';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_club_membership_self_update() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS guard_club_membership_self_update ON public.club_memberships;
CREATE TRIGGER guard_club_membership_self_update
  BEFORE UPDATE ON public.club_memberships
  FOR EACH ROW EXECUTE FUNCTION public.guard_club_membership_self_update();

COMMIT;


-- Slice 2.5: Clubs data wiring + club notification triggers

-- 1) Add reliability_pct to clubs (nullable; computed lazily by future job)
ALTER TABLE public.clubs ADD COLUMN IF NOT EXISTS reliability_pct integer;

-- 2) Add current_division to club_rankings
ALTER TABLE public.club_rankings ADD COLUMN IF NOT EXISTS current_division text;

-- 3) Trigger: club join pending → notify club owner
CREATE OR REPLACE FUNCTION public.tg_club_membership_pending_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid;
  v_club_name text;
  v_applicant text;
BEGIN
  IF NEW.status = 'pending' THEN
    SELECT owner_id, name INTO v_owner, v_club_name FROM public.clubs WHERE id = NEW.club_id;
    SELECT COALESCE(display_name, 'A player') INTO v_applicant FROM public.profiles WHERE id = NEW.user_id;
    IF v_owner IS NOT NULL AND v_owner <> NEW.user_id THEN
      PERFORM public.create_notification(
        v_owner,
        'club_join_pending',
        'New membership request',
        v_applicant || ' wants to join ' || COALESCE(v_club_name, 'your club'),
        '/clubs/' || NEW.club_id::text
      );
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_club_membership_pending_notify ON public.club_memberships;
CREATE TRIGGER trg_club_membership_pending_notify
AFTER INSERT ON public.club_memberships
FOR EACH ROW EXECUTE FUNCTION public.tg_club_membership_pending_notify();

-- 4) Trigger: membership status changed → notify applicant (approved/rejected)
CREATE OR REPLACE FUNCTION public.tg_club_membership_decision_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_club_name text;
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    SELECT name INTO v_club_name FROM public.clubs WHERE id = NEW.club_id;
    IF NEW.status = 'active' THEN
      PERFORM public.create_notification(
        NEW.user_id,
        'club_approved',
        'Membership approved',
        'You are now a member of ' || COALESCE(v_club_name, 'the club'),
        '/clubs/' || NEW.club_id::text
      );
    ELSIF NEW.status = 'rejected' THEN
      PERFORM public.create_notification(
        NEW.user_id,
        'club_rejected',
        'Membership rejected',
        'Your request to join ' || COALESCE(v_club_name, 'the club') || ' was declined',
        '/clubs/' || NEW.club_id::text
      );
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_club_membership_decision_notify ON public.club_memberships;
CREATE TRIGGER trg_club_membership_decision_notify
AFTER UPDATE OF status ON public.club_memberships
FOR EACH ROW EXECUTE FUNCTION public.tg_club_membership_decision_notify();

-- 5) Trigger: organizer payout paid → notify organizer (payment_transferred)
CREATE OR REPLACE FUNCTION public.tg_organizer_payout_paid_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'paid' AND (OLD.status IS DISTINCT FROM NEW.status) THEN
    PERFORM public.create_notification(
      NEW.organizer_user_id,
      'payment_transferred',
      'Payout sent',
      'Your payout of ' || (NEW.net_cents/100.0)::text || ' has been transferred',
      '/profile/earnings'
    );
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_organizer_payout_paid_notify ON public.organizer_payouts;
CREATE TRIGGER trg_organizer_payout_paid_notify
AFTER UPDATE OF status ON public.organizer_payouts
FOR EACH ROW EXECUTE FUNCTION public.tg_organizer_payout_paid_notify();

-- 6) Trigger: club membership expiring soon → payment_due (fired on expires_at update; ad-hoc inserts via job will work too)
CREATE OR REPLACE FUNCTION public.tg_club_membership_due_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_club_name text;
BEGIN
  IF NEW.expires_at IS NOT NULL
     AND NEW.expires_at <= now() + interval '7 days'
     AND NEW.expires_at > now()
     AND (OLD.renewal_reminder_sent_at IS NULL OR OLD.renewal_reminder_sent_at < now() - interval '3 days')
  THEN
    SELECT name INTO v_club_name FROM public.clubs WHERE id = NEW.club_id;
    PERFORM public.create_notification(
      NEW.user_id,
      'club_payment_due',
      'Membership renewal due',
      'Your ' || COALESCE(v_club_name, 'club') || ' membership renews soon',
      '/clubs/' || NEW.club_id::text
    );
    NEW.renewal_reminder_sent_at := now();
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_club_membership_due_notify ON public.club_memberships;
CREATE TRIGGER trg_club_membership_due_notify
BEFORE UPDATE OF expires_at ON public.club_memberships
FOR EACH ROW EXECUTE FUNCTION public.tg_club_membership_due_notify();

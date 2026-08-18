CREATE OR REPLACE FUNCTION public.guard_participant_payment_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  actor uuid := auth.uid();
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF actor IS NULL THEN
    RAISE EXCEPTION 'payment_update_unauthenticated' USING ERRCODE = '42501';
  END IF;

  IF public.is_session_host(OLD.session_id, actor)
     OR public.has_role(actor, 'admin'::public.app_role)
     OR public.has_role(actor, 'super_admin'::public.app_role)
  THEN
    RETURN NEW;
  END IF;

  IF OLD.user_id IS DISTINCT FROM actor THEN
    RAISE EXCEPTION 'payment_update_forbidden' USING ERRCODE = '42501';
  END IF;

  -- Payers may only (re)attach their own receipt while the payment is
  -- still awaiting review. Status, amounts, approvals, refunds and OCR
  -- verdicts are host/admin/service controlled.
  IF to_jsonb(NEW) - ARRAY['method','receipt_url','receipt_path','receipt_hash','notes','updated_at']
     IS DISTINCT FROM
     to_jsonb(OLD) - ARRAY['method','receipt_url','receipt_path','receipt_hash','notes','updated_at']
  THEN
    RAISE EXCEPTION 'payment_protected_fields' USING ERRCODE = '42501';
  END IF;

  IF OLD.status NOT IN ('pending'::public.payment_status, 'pending_review'::public.payment_status)
  THEN
    RAISE EXCEPTION 'payment_locked' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.guard_participant_payment_update() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS guard_participant_payment_update ON public.participant_payments;
CREATE TRIGGER guard_participant_payment_update
BEFORE UPDATE ON public.participant_payments
FOR EACH ROW EXECUTE FUNCTION public.guard_participant_payment_update();
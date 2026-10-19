-- ============================================================================
-- Phase C (R3, 2026-10-19) — payer-triggered receipt OCR through narrow RPCs.
--
-- Defect: claim_receipt_ocr's UPDATE (receipt_ocr_status -> 'running') and the
-- OCR verdict UPDATE are refused for a payer by guard_participant_payment_update,
-- so a payer's receipt was queued and never scanned. Host-triggered scans worked.
-- The refusal was logged server-side only.
--
-- Fix: two SECURITY DEFINER RPCs, authorized for the payment's owner or the
-- session host (the same authority claim_receipt_ocr already had):
--   claim_my_receipt_ocr(payment)                   -> claim token, or NULL
--   record_receipt_ocr_result(payment, token, ...)  -> true when written
-- The guard trusts the transaction flag 'receipt_ocr' ONLY for the OCR columns:
-- receipt_ocr, receipt_flags, receipt_analyzed_at, receipt_ocr_status,
-- receipt_ocr_error, receipt_ocr_started_at, manual_review_status (only ever to
-- 'needs_review'), and updated_at (bookkeeping; it carries no authority).
-- Status, amounts, approvals, refunds, receipt and notes columns stay protected
-- under that flag. Every branch of 20261019130000 (resubmit_my_payment_receipt,
-- request_my_refund) is kept unchanged.
--
-- A stale result is ignored: a record writes only while receipt_ocr_status is
-- 'running' AND receipt_ocr_started_at equals the caller's claim token, so a
-- re-claim or a replaced receipt cannot be overwritten by an old scan.
--
-- Owner decision (2026-10-20): players can only escalate, and nothing here uses the
-- service role. A payer's verdict is never clean: a done verdict from the payer always
-- sets manual_review_status to needs_review, whatever _needs_review says, and a payer's
-- call never lowers it. Only the session host or an admin leaves a clean verdict. The
-- payer's OCR data and flags are stored as sent, so a payer's scan keeps working.
--
-- Forward-only and idempotent. NOT applied by the agent; the owner applies it
-- with lock_timeout 8 s. The guard swap is a function replace (no table lock).
-- No RLS policy is changed.
-- ============================================================================
BEGIN;
SET LOCAL lock_timeout = '8s';

CREATE OR REPLACE FUNCTION public.guard_participant_payment_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  actor uuid := auth.uid();
  op text := COALESCE(current_setting('ilwir.payer_payment_op', true), '');
  -- Columns a resubmission may rewrite: the receipt itself plus the analysis
  -- and manual-review state that belonged to the previous receipt.
  resubmit_cols text[] := ARRAY[
    'method','receipt_url','receipt_path','receipt_hash','notes','updated_at','status',
    'receipt_ocr','receipt_flags','receipt_analyzed_at','receipt_ocr_status','receipt_ocr_error',
    'receipt_ocr_started_at','manual_review_status','manual_reviewed_at','manual_reviewed_by'
  ];
  -- Columns the OCR claim and verdict may write. manual_review_status is listed
  -- here so the strict comparison skips it; it is checked separately below.
  ocr_cols text[] := ARRAY[
    'receipt_ocr','receipt_flags','receipt_analyzed_at','receipt_ocr_status','receipt_ocr_error',
    'receipt_ocr_started_at','manual_review_status','updated_at'
  ];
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

  IF OLD.user_id IS DISTINCT FROM actor OR NEW.user_id IS DISTINCT FROM actor THEN
    RAISE EXCEPTION 'payment_update_forbidden' USING ERRCODE = '42501';
  END IF;

  -- resubmit_my_payment_receipt: pending | rejected | reupload_requested -> pending.
  IF op = 'resubmit' THEN
    IF OLD.status::text NOT IN ('pending', 'rejected', 'reupload_requested') THEN
      RAISE EXCEPTION 'payment_locked' USING ERRCODE = '42501';
    END IF;
    IF NEW.status::text <> 'pending' THEN
      RAISE EXCEPTION 'payment_protected_fields' USING ERRCODE = '42501';
    END IF;
    IF to_jsonb(NEW) - resubmit_cols IS DISTINCT FROM to_jsonb(OLD) - resubmit_cols THEN
      RAISE EXCEPTION 'payment_protected_fields' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  -- request_my_refund: approved -> refund_requested, reason only.
  IF op = 'refund_request' THEN
    IF OLD.status::text <> 'approved' OR NEW.status::text <> 'refund_requested' THEN
      RAISE EXCEPTION 'payment_locked' USING ERRCODE = '42501';
    END IF;
    IF to_jsonb(NEW) - ARRAY['status','refund_reason','updated_at']
       IS DISTINCT FROM to_jsonb(OLD) - ARRAY['status','refund_reason','updated_at'] THEN
      RAISE EXCEPTION 'payment_protected_fields' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  -- claim_my_receipt_ocr / record_receipt_ocr_result: OCR columns only, whatever
  -- the status. The flag never grants status, amount, approval or refund change.
  IF op = 'receipt_ocr' THEN
    IF to_jsonb(NEW) - ocr_cols IS DISTINCT FROM to_jsonb(OLD) - ocr_cols THEN
      RAISE EXCEPTION 'payment_protected_fields' USING ERRCODE = '42501';
    END IF;
    IF NEW.manual_review_status IS DISTINCT FROM OLD.manual_review_status
       AND NEW.manual_review_status <> 'needs_review' THEN
      RAISE EXCEPTION 'payment_protected_fields' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  -- Direct payer update (unchanged rule): replace the receipt while pending.
  IF to_jsonb(NEW) - ARRAY['method','receipt_url','receipt_path','receipt_hash','notes','updated_at']
     IS DISTINCT FROM
     to_jsonb(OLD) - ARRAY['method','receipt_url','receipt_path','receipt_hash','notes','updated_at']
  THEN
    RAISE EXCEPTION 'payment_protected_fields' USING ERRCODE = '42501';
  END IF;

  -- The column is payment_review_status; compare as text (the previous body
  -- cast to payment_status, a different enum).
  IF OLD.status::text <> 'pending' THEN
    RAISE EXCEPTION 'payment_locked' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.guard_participant_payment_update() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- claim_my_receipt_ocr — atomically claim a receipt for analysis. Returns the
-- claim token (receipt_ocr_started_at as stored) when this caller moved the row
-- to 'running', or NULL when someone else holds a fresh claim, or the caller is
-- neither the payer nor the host. A claim older than two minutes is reclaimed.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_my_receipt_ocr(_payment_id uuid)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  _uid uuid := auth.uid();
  _allowed boolean;
  _claimed timestamptz;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.participant_payments pp
    JOIN public.sessions s ON s.id = pp.session_id
    WHERE pp.id = _payment_id
      AND (pp.user_id = _uid OR s.host_id = _uid)
  ) INTO _allowed;
  IF NOT _allowed THEN RETURN NULL; END IF;

  PERFORM set_config('ilwir.payer_payment_op', 'receipt_ocr', true);
  UPDATE public.participant_payments
     SET receipt_ocr_status = 'running',
         receipt_ocr_started_at = now(),
         receipt_ocr_error = NULL
   WHERE id = _payment_id
     AND (
       receipt_ocr_status <> 'running'
       OR receipt_ocr_started_at < now() - interval '2 minutes'
     )
  RETURNING receipt_ocr_started_at INTO _claimed;
  PERFORM set_config('ilwir.payer_payment_op', '', true);
  RETURN _claimed;
END
$$;

REVOKE ALL ON FUNCTION public.claim_my_receipt_ocr(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_my_receipt_ocr(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- record_receipt_ocr_result — write the scan outcome for the claim the caller
-- holds. 'done' stores the verdict. A host or admin verdict flags needs_review when
-- _needs_review is set; a payer's done verdict always flags needs_review (owner
-- decision, 2026-10-20). 'failed' stores the error and keeps the previous analysis,
-- as the previous direct writes did. Returns false, writing nothing, when the claim
-- is stale.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_receipt_ocr_result(
  _payment_id uuid,
  _claimed_at timestamptz,
  _status text,
  _ocr jsonb DEFAULT NULL,
  _flags jsonb DEFAULT NULL,
  _error text DEFAULT NULL,
  _needs_review boolean DEFAULT false
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  _uid uuid := auth.uid();
  _allowed boolean;
  _session_id uuid;
  _staff boolean;
  _flag boolean;
  _updated integer;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;
  IF _status NOT IN ('done', 'failed') THEN
    RAISE EXCEPTION 'INVALID_OCR_STATUS' USING ERRCODE = '22023';
  END IF;
  IF _claimed_at IS NULL THEN
    RAISE EXCEPTION 'CLAIM_REQUIRED' USING ERRCODE = '22023';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.participant_payments pp
    JOIN public.sessions s ON s.id = pp.session_id
    WHERE pp.id = _payment_id
      AND (pp.user_id = _uid OR s.host_id = _uid)
  ) INTO _allowed;
  IF NOT _allowed THEN
    RAISE EXCEPTION 'NOT_YOUR_PAYMENT' USING ERRCODE = '42501';
  END IF;

  -- Who is calling decides the flag. A host or an admin keeps the caller's _needs_review.
  -- Anyone else is the payer, and a payer's done verdict always needs a host look (owner
  -- decision, 2026-10-20). The CASE below sets needs_review or leaves the column as it is,
  -- so a payer's call never lowers manual_review_status.
  SELECT pp.session_id INTO _session_id
    FROM public.participant_payments pp
   WHERE pp.id = _payment_id;
  _staff := public.is_session_host(_session_id, _uid)
         OR public.has_role(_uid, 'admin'::public.app_role)
         OR public.has_role(_uid, 'super_admin'::public.app_role);
  _flag := CASE WHEN _staff THEN (_status = 'done' AND _needs_review) ELSE (_status = 'done') END;

  PERFORM set_config('ilwir.payer_payment_op', 'receipt_ocr', true);
  UPDATE public.participant_payments SET
    receipt_ocr         = CASE WHEN _status = 'done' THEN _ocr ELSE receipt_ocr END,
    receipt_flags       = CASE WHEN _status = 'done' THEN _flags ELSE receipt_flags END,
    receipt_analyzed_at = CASE WHEN _status = 'done' THEN now() ELSE receipt_analyzed_at END,
    manual_review_status = CASE WHEN _flag THEN 'needs_review' ELSE manual_review_status END,
    receipt_ocr_status  = _status,
    receipt_ocr_error   = CASE WHEN _status = 'failed' THEN left(_error, 280) ELSE NULL END
  WHERE id = _payment_id
    AND receipt_ocr_status = 'running'
    AND receipt_ocr_started_at = _claimed_at;
  GET DIAGNOSTICS _updated = ROW_COUNT;
  PERFORM set_config('ilwir.payer_payment_op', '', true);
  RETURN _updated > 0;
END
$$;

REVOKE ALL ON FUNCTION public.record_receipt_ocr_result(uuid, timestamptz, text, jsonb, jsonb, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_receipt_ocr_result(uuid, timestamptz, text, jsonb, jsonb, text, boolean) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;

-- POST-APPLY VERIFICATION (each SHOULD hold):
--   payer, receipt queued            -> claim_my_receipt_ocr -> token; row running
--   second claim while running        -> NULL
--   payer, done verdict with token    -> receipt_ocr set; status and approval unchanged
--   payer, done verdict, clean flags  -> manual_review_status needs_review (owner decision)
--   host, done verdict, clean flags   -> manual_review_status unchanged
--   payer, failed with token          -> receipt_ocr_status failed, error stored
--   stale token                       -> record returns false; row unchanged
--   stranger                          -> claim NULL; record NOT_YOUR_PAYMENT
--   payer direct UPDATE status=approved with no flag  -> payment_protected_fields
--   anon EXECUTE either RPC           -> permission denied

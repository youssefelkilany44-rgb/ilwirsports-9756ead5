-- ============================================================================
-- Phase C (owner decision 2026-10-19, option b) — narrow payer payment RPCs.
--
-- Defect (live since 20260818093330): guard_participant_payment_update lets a
-- payer change only method/receipt_*/notes/updated_at while pending. So:
--   * a player could not re-upload after the host chose "Re-upload required"
--     or "Rejected" (the UI offers exactly that) — submitReceipt also resets
--     status, OCR and manual-review columns;
--   * every refund request failed (payer cannot change status);
--   * the guard's last check compared the payment_review_status column with
--     payment_status literals ('pending', 'pending_review') — two different
--     enum types — so it could not evaluate for any payer who reached it.
--
-- Fix: two SECURITY DEFINER RPCs that pin user_id to auth.uid() and set a
-- transaction-local flag; the guard trusts the flag ONLY for the exact
-- transition shape each RPC performs, and re-validates that shape itself. The
-- flag alone grants nothing beyond what the RPC already allows. Amounts,
-- approvals, rejections and refund settlement stay host/admin/service only.
-- No RLS policy is changed.
--
-- Forward-only, idempotent. Apply with lock_timeout 8 s; the guard replace is a
-- function swap (no table lock); the trigger is left in place.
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
-- resubmit_my_payment_receipt — first submission, re-upload, or switch to
-- pay-at-venue, for the caller's own payment on one session.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.resubmit_my_payment_receipt(
  _session_id uuid,
  _method public.payment_method,
  _receipt_url text DEFAULT NULL,
  _receipt_path text DEFAULT NULL,
  _receipt_hash text DEFAULT NULL,
  _notes text DEFAULT NULL
)
RETURNS public.participant_payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  _uid uuid := auth.uid();
  _verify boolean;
  _row public.participant_payments;
  _upload boolean := (_method = 'upload'::public.payment_method);
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;
  IF _upload AND (NULLIF(btrim(_receipt_url), '') IS NULL OR NULLIF(btrim(_receipt_path), '') IS NULL) THEN
    RAISE EXCEPTION 'RECEIPT_REQUIRED' USING ERRCODE = '22023';
  END IF;
  IF length(_receipt_url) > 1000 OR length(_receipt_path) > 500 OR length(_notes) > 500
     OR (_receipt_hash IS NOT NULL AND _receipt_hash !~* '^[a-f0-9]{64}$') THEN
    RAISE EXCEPTION 'INVALID_RECEIPT' USING ERRCODE = '22023';
  END IF;

  -- Verification is read from the session, never trusted from the client.
  SELECT COALESCE(s.payment_verification_enabled, false) INTO _verify
    FROM public.sessions s WHERE s.id = _session_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SESSION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  -- First submission: INSERT is not guarded by the update trigger. ON CONFLICT
  -- makes a double-tap race fall through to the update path below.
  INSERT INTO public.participant_payments AS p (
    session_id, user_id, method, status, receipt_url, receipt_path, receipt_hash, notes, receipt_ocr_status
  ) VALUES (
    _session_id, _uid, _method, 'pending',
    CASE WHEN _upload THEN _receipt_url END,
    CASE WHEN _upload THEN _receipt_path END,
    CASE WHEN _upload THEN _receipt_hash END,
    _notes,
    CASE WHEN _upload AND _verify THEN 'queued' ELSE 'idle' END
  )
  ON CONFLICT (session_id, user_id) DO NOTHING
  RETURNING * INTO _row;
  IF FOUND THEN
    RETURN _row;
  END IF;

  SELECT * INTO _row FROM public.participant_payments
   WHERE session_id = _session_id AND user_id = _uid
   FOR UPDATE;
  IF _row.status::text IN ('approved', 'refund_requested', 'refunded') THEN
    RAISE EXCEPTION 'PAYMENT_SETTLED' USING ERRCODE = '22023';
  END IF;

  PERFORM set_config('ilwir.payer_payment_op', 'resubmit', true);
  UPDATE public.participant_payments SET
    method                 = _method,
    status                 = 'pending',
    receipt_url            = CASE WHEN _upload THEN _receipt_url END,
    receipt_path           = CASE WHEN _upload THEN _receipt_path END,
    receipt_hash           = CASE WHEN _upload THEN _receipt_hash END,
    notes                  = _notes,
    receipt_ocr            = NULL,
    receipt_flags          = NULL,
    receipt_analyzed_at    = NULL,
    receipt_ocr_status     = CASE WHEN _upload AND _verify THEN 'queued' ELSE 'idle' END,
    receipt_ocr_error      = NULL,
    receipt_ocr_started_at = NULL,
    manual_review_status   = 'none',
    manual_reviewed_at     = NULL,
    manual_reviewed_by     = NULL,
    updated_at             = now()
  WHERE id = _row.id
  RETURNING * INTO _row;
  PERFORM set_config('ilwir.payer_payment_op', '', true);
  RETURN _row;
END;
$$;

REVOKE ALL ON FUNCTION public.resubmit_my_payment_receipt(uuid, public.payment_method, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resubmit_my_payment_receipt(uuid, public.payment_method, text, text, text, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- request_my_refund — the caller asks for a refund on their own approved
-- payment. Settlement (refunded, amount) stays with the host.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.request_my_refund(_payment_id uuid, _reason text)
RETURNS public.participant_payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  _uid uuid := auth.uid();
  _why text := btrim(COALESCE(_reason, ''));
  _row public.participant_payments;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;
  IF length(_why) < 3 OR length(_why) > 500 THEN
    RAISE EXCEPTION 'INVALID_REASON' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO _row FROM public.participant_payments WHERE id = _payment_id FOR UPDATE;
  IF NOT FOUND OR _row.user_id IS DISTINCT FROM _uid THEN
    RAISE EXCEPTION 'NOT_YOUR_PAYMENT' USING ERRCODE = '42501';
  END IF;
  -- A retry after success is a no-op: no second status write, no second ledger row.
  IF _row.status::text = 'refund_requested' THEN
    RETURN _row;
  END IF;
  IF _row.status::text <> 'approved' THEN
    RAISE EXCEPTION 'REFUND_NOT_ALLOWED' USING ERRCODE = '22023';
  END IF;

  PERFORM set_config('ilwir.payer_payment_op', 'refund_request', true);
  UPDATE public.participant_payments
     SET status = 'refund_requested', refund_reason = _why, updated_at = now()
   WHERE id = _payment_id
  RETURNING * INTO _row;
  PERFORM set_config('ilwir.payer_payment_op', '', true);

  INSERT INTO public.payment_refund_events (payment_id, action, actor_id, note)
  VALUES (_payment_id, 'refund_requested', _uid, _why);

  RETURN _row;
END;
$$;

REVOKE ALL ON FUNCTION public.request_my_refund(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_my_refund(uuid, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;

-- POST-APPLY VERIFICATION (each SHOULD hold):
--   player, status reupload_requested -> resubmit_my_payment_receipt -> status pending, receipt replaced
--   player, status approved           -> resubmit_my_payment_receipt -> PAYMENT_SETTLED, row unchanged
--   player, approved                  -> request_my_refund           -> refund_requested + 1 refund event
--   replay request_my_refund                                        -> no second refund event
--   other user                        -> request_my_refund           -> NOT_YOUR_PAYMENT
--   player direct UPDATE status=approved                            -> payment_protected_fields
--   anon EXECUTE either RPC                                         -> permission denied

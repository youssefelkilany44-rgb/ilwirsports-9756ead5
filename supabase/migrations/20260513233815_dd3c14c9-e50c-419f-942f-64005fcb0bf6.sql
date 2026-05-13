-- OCR job status with atomic concurrency guard for receipt analysis.
ALTER TABLE public.participant_payments
  ADD COLUMN IF NOT EXISTS receipt_ocr_status text NOT NULL DEFAULT 'idle',
  ADD COLUMN IF NOT EXISTS receipt_ocr_error text,
  ADD COLUMN IF NOT EXISTS receipt_ocr_started_at timestamptz;

ALTER TABLE public.participant_payments
  DROP CONSTRAINT IF EXISTS participant_payments_receipt_ocr_status_check;
ALTER TABLE public.participant_payments
  ADD CONSTRAINT participant_payments_receipt_ocr_status_check
  CHECK (receipt_ocr_status IN ('idle','queued','running','done','failed'));

-- Atomically claim a receipt for OCR. Returns true only if this caller
-- successfully transitioned the row from a non-running state to 'running'.
-- Stale 'running' rows older than 2 minutes can be reclaimed (timeout safety).
-- Host or owning participant can claim; everyone else gets false.
CREATE OR REPLACE FUNCTION public.claim_receipt_ocr(_payment_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _allowed boolean;
  _updated int;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.participant_payments pp
    JOIN public.sessions s ON s.id = pp.session_id
    WHERE pp.id = _payment_id
      AND (pp.user_id = _uid OR s.host_id = _uid)
  ) INTO _allowed;
  IF NOT _allowed THEN RETURN false; END IF;

  UPDATE public.participant_payments
     SET receipt_ocr_status = 'running',
         receipt_ocr_started_at = now(),
         receipt_ocr_error = NULL
   WHERE id = _payment_id
     AND (
       receipt_ocr_status <> 'running'
       OR receipt_ocr_started_at < now() - interval '2 minutes'
     );
  GET DIAGNOSTICS _updated = ROW_COUNT;
  RETURN _updated > 0;
END
$$;

REVOKE ALL ON FUNCTION public.claim_receipt_ocr(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_receipt_ocr(uuid) TO authenticated;
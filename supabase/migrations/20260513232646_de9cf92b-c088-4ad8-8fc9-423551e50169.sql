ALTER TABLE public.participant_payments
  ADD COLUMN IF NOT EXISTS receipt_ocr jsonb,
  ADD COLUMN IF NOT EXISTS receipt_flags jsonb,
  ADD COLUMN IF NOT EXISTS receipt_analyzed_at timestamptz;

CREATE INDEX IF NOT EXISTS pp_session_analyzed_idx
  ON public.participant_payments (session_id)
  WHERE receipt_analyzed_at IS NOT NULL;
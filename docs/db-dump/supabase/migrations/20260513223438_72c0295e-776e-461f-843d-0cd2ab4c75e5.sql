ALTER TABLE public.participant_payments
  ADD COLUMN IF NOT EXISTS receipt_hash text;

CREATE INDEX IF NOT EXISTS participant_payments_session_hash_idx
  ON public.participant_payments (session_id, receipt_hash)
  WHERE receipt_hash IS NOT NULL;

ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS payment_qr_verified boolean NOT NULL DEFAULT false;
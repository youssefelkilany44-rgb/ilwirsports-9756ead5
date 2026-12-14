-- Customer-facing rejection reason.
--
-- A host rejecting a manual payment writes an internal note into
-- payment_audit_logs.reason (host/admin readable only, by RLS) and
-- admin_audit_log.metadata.note. Nothing customer-readable carried the reason:
-- /orders showed "Payment failed" and pointed at support. These two columns are
-- the customer-safe half — a fixed reason code, plus an optional short line the
-- host writes knowing the customer will read it.
--
-- The internal note is untouched. Nothing here is written on approve.

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS rejection_reason_code text,
  ADD COLUMN IF NOT EXISTS rejection_customer_note text;

ALTER TABLE public.payments
  DROP CONSTRAINT IF EXISTS payments_rejection_reason_code_check;

ALTER TABLE public.payments
  ADD CONSTRAINT payments_rejection_reason_code_check
  CHECK (
    rejection_reason_code IS NULL
    OR rejection_reason_code IN (
      'receipt_unreadable',
      'amount_mismatch',
      'invalid_receipt',
      'other'
    )
  );

ALTER TABLE public.payments
  DROP CONSTRAINT IF EXISTS payments_rejection_customer_note_check;

ALTER TABLE public.payments
  ADD CONSTRAINT payments_rejection_customer_note_check
  CHECK (
    rejection_customer_note IS NULL
    OR char_length(btrim(rejection_customer_note)) BETWEEN 1 AND 280
  );

COMMENT ON COLUMN public.payments.rejection_reason_code IS
  'Customer-safe reason for a rejected manual payment. Fixed set; rendered as a plain sentence on /orders.';

COMMENT ON COLUMN public.payments.rejection_customer_note IS
  'Optional short line the host writes for the customer. Never the internal note.';

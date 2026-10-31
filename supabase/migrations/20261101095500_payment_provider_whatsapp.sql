-- Commit this migration before invoking the WhatsApp claim function.
SET lock_timeout = '8s';
ALTER TYPE public.payment_provider ADD VALUE IF NOT EXISTS 'whatsapp';

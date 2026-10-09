-- Spec 019 T401 (FR-019-13): bind memberships and club fees to the HitPay
-- environment they were created in.
--
-- orders.payment_mode has existed since 20260828120000. Memberships and club
-- fees never recorded it, so every later HitPay call (verify, cancel, webhook)
-- read the ambient HITPAY_MODE. On the sandbox->live flip that sends a live
-- key to cancel a sandbox subscription (404 -> wrongly "cancelled") and lets
-- a delivery signed in one environment settle a record from the other.
--
-- Nullable on purpose: the app fails closed on NULL (mode_unknown) and never
-- guesses. Backfill is 'sandbox' because live has never been enabled.
-- Forward-only, idempotent, no grants (the column inherits the table ACLs;
-- nothing is granted to anon).

SET lock_timeout = '8s';

ALTER TABLE public.membership_billing_intents
  ADD COLUMN IF NOT EXISTS payment_mode text NULL;
ALTER TABLE public.memberships
  ADD COLUMN IF NOT EXISTS payment_mode text NULL;
ALTER TABLE public.club_memberships
  ADD COLUMN IF NOT EXISTS payment_mode text NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                 WHERE conname = 'membership_billing_intents_payment_mode_check') THEN
    ALTER TABLE public.membership_billing_intents
      ADD CONSTRAINT membership_billing_intents_payment_mode_check
      CHECK (payment_mode IN ('sandbox','live'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                 WHERE conname = 'memberships_payment_mode_check') THEN
    ALTER TABLE public.memberships
      ADD CONSTRAINT memberships_payment_mode_check
      CHECK (payment_mode IN ('sandbox','live'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                 WHERE conname = 'club_memberships_payment_mode_check') THEN
    ALTER TABLE public.club_memberships
      ADD CONSTRAINT club_memberships_payment_mode_check
      CHECK (payment_mode IN ('sandbox','live'));
  END IF;
END $$;

-- Live has never been enabled, so every existing row was created against
-- sandbox. The app still fails closed on a NULL written after this migration.
UPDATE public.membership_billing_intents
   SET payment_mode = 'sandbox'
 WHERE payment_mode IS NULL;
UPDATE public.memberships
   SET payment_mode = 'sandbox'
 WHERE payment_mode IS NULL;
UPDATE public.club_memberships
   SET payment_mode = 'sandbox'
 WHERE payment_mode IS NULL;

NOTIFY pgrst, 'reload schema';

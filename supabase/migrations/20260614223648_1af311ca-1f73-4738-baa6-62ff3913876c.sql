ALTER TABLE public.memberships
  ADD COLUMN IF NOT EXISTS recurring_billing_id text;

CREATE INDEX IF NOT EXISTS memberships_recurring_billing_id_idx
  ON public.memberships (recurring_billing_id)
  WHERE recurring_billing_id IS NOT NULL;

ALTER TABLE public.membership_billing_intents
  ADD COLUMN IF NOT EXISTS recurring_billing_id text;

CREATE INDEX IF NOT EXISTS membership_billing_intents_recurring_idx
  ON public.membership_billing_intents (recurring_billing_id)
  WHERE recurring_billing_id IS NOT NULL;

COMMENT ON COLUMN public.memberships.recurring_billing_id IS
  'HitPay recurring_billing.id — used to cancel auto-renew or correlate renewal charges.';
COMMENT ON COLUMN public.membership_billing_intents.recurring_billing_id IS
  'HitPay recurring_billing.id returned when the subscription is created.';
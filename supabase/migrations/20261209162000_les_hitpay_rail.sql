-- LES HitPay rail (LES-only): payment-attempt ledger + rail enable.
-- LES attempts live in their own table so the shared orders schema and the
-- frozen ILWIR payment flow stay untouched.
CREATE TABLE IF NOT EXISTS public.les_payment_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL,
  provider_ref text,
  mode text NOT NULL,
  status text NOT NULL DEFAULT 'creating',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.les_payment_attempts ENABLE ROW LEVEL SECURITY;
-- No policies: service-role only (server functions), never anon/auth access.

-- Yusuf's go-ahead (relayed 2026-12-09): make HitPay active for LES.
-- Flip the rail on LES catalogue rows only; ILWIR rows untouched.
UPDATE public.products
SET payment_rails = jsonb_set(COALESCE(payment_rails, '{}'::jsonb), '{hitpay}', 'true'::jsonb)
WHERE store_slug = 'littleegyptshop';

-- Shipping regions + Malaysia RM10 (owner decision 2026-08-19).
--
-- The storefront now resolves the checkout country to a region
-- (MY/SG/BN/TH/ID/INTL) and reads the matching public rate, so shipping is
-- shown once an address/country is present. Malaysia is the focus market at
-- RM10; cross-border flats are conservative starter estimates the owner can
-- tune in Admin -> Shipping (reference data, not code).
--
-- Forward-only + idempotent. Region is UNIQUE, so ON CONFLICT upserts safely.

INSERT INTO public.shipping_rates (region, rate_cents, free_above_cents, currency, label)
VALUES
  ('MY',   1000, 25000, 'MYR', 'Malaysia'),
  ('SG',   2200, NULL,  'MYR', 'Singapore'),
  ('BN',   2800, NULL,  'MYR', 'Brunei'),
  ('TH',   3500, NULL,  'MYR', 'Thailand'),
  ('ID',   3800, NULL,  'MYR', 'Indonesia'),
  ('INTL', 5000, NULL,  'MYR', 'International')
ON CONFLICT (region) DO UPDATE SET
  rate_cents      = EXCLUDED.rate_cents,
  free_above_cents = EXCLUDED.free_above_cents,
  label           = COALESCE(public.shipping_rates.label, EXCLUDED.label);

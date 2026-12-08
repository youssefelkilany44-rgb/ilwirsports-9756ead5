-- Little Egypt Shop shipping rates (owner decision 2026-12-09).
--
-- LES shipping works like ILWIR physical products, with its own admin
-- section the owner can edit independently. A separate table keeps the ILWIR
-- shipping_rates region UNIQUE constraint intact: the authoritative checkout
-- quote, cart preview, and the mcp_confirm_shipping_rate RPC all read/upsert
-- by region alone, so duplicate regions in that table would break them.
--
-- Starter rates mirror the ILWIR starter set (reference data, editable in
-- Admin -> Shipping -> Little Egypt Shop).
--
-- Forward-only + idempotent. Region is UNIQUE, so ON CONFLICT upserts safely.

CREATE TABLE IF NOT EXISTS public.les_shipping_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  region text NOT NULL UNIQUE,
  rate_cents integer NOT NULL DEFAULT 0,
  free_above_cents integer,
  currency text NOT NULL DEFAULT 'MYR',
  label text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.les_shipping_rates ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "les shipping read" ON public.les_shipping_rates FOR SELECT TO authenticated USING (true);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "les shipping admin write" ON public.les_shipping_rates FOR ALL TO authenticated
    USING (has_role(auth.uid(), 'admin'::app_role))
    WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

INSERT INTO public.les_shipping_rates (region, rate_cents, free_above_cents, currency, label)
VALUES
  ('MY',   1000, 25000, 'MYR', 'Malaysia'),
  ('SG',   2200, NULL,  'MYR', 'Singapore'),
  ('BN',   2800, NULL,  'MYR', 'Brunei'),
  ('TH',   3500, NULL,  'MYR', 'Thailand'),
  ('ID',   3800, NULL,  'MYR', 'Indonesia'),
  ('INTL', 5000, NULL,  'MYR', 'International')
ON CONFLICT (region) DO UPDATE SET
  rate_cents       = EXCLUDED.rate_cents,
  free_above_cents = EXCLUDED.free_above_cents,
  label            = COALESCE(public.les_shipping_rates.label, EXCLUDED.label);

-- Little Egypt Shop editable settings (announcement, pickup terms, WhatsApp
-- override, etc.). Read is public so the storefront can render these once
-- wired; writes are admin-only. Values are free-form JSON keyed by name.
CREATE TABLE IF NOT EXISTS public.les_store_settings (
  key text PRIMARY KEY,
  value jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);

ALTER TABLE public.les_store_settings ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "les settings read" ON public.les_store_settings FOR SELECT TO anon, authenticated USING (true);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "les settings admin write" ON public.les_store_settings FOR ALL TO authenticated
    USING (has_role(auth.uid(), 'admin'::app_role))
    WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

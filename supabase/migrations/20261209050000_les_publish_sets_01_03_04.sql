-- Little Egypt Shop: publish Sets 01, 03, 04 with owner-set prices
-- (Yusuf, voice note 2026-12-09 ~07:26 +08, relayed via Main).
-- Prices are minor units (sen): RM 500.00 / 700.00 / 900.00, editable later.
-- NOTE: the first price (Set 01) was garbled in the voice-note transcript;
-- 50000 sen is the best reading and is easy to edit in Admin.
-- Also opens anon SELECT on les_shipping_rates so the public PDP can show
-- the shop's current delivery terms (pickup/delivery terms still unset).
BEGIN;

UPDATE public.products
SET status = 'published',
    is_active = true,
    catalog_visible = true,
    price_cents = 50000,
    metadata = jsonb_set(metadata, '{les,placeholder}', 'false'::jsonb, true)
WHERE slug = 'les-set-01' AND store_slug = 'littleegyptshop';

UPDATE public.products
SET status = 'published',
    is_active = true,
    catalog_visible = true,
    price_cents = 70000,
    metadata = jsonb_set(metadata, '{les,placeholder}', 'false'::jsonb, true)
WHERE slug = 'les-set-03' AND store_slug = 'littleegyptshop';

UPDATE public.products
SET status = 'published',
    is_active = true,
    catalog_visible = true,
    price_cents = 90000,
    metadata = jsonb_set(metadata, '{les,placeholder}', 'false'::jsonb, true)
WHERE slug = 'les-set-04' AND store_slug = 'littleegyptshop';

DO $$ BEGIN
  CREATE POLICY "les shipping public read" ON public.les_shipping_rates
    FOR SELECT TO anon USING (true);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;

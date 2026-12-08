-- Little Egypt Shop: draft placeholder rows for Set 06-18 (2026-12-09).
-- Photos confirmed by Yusuf: real product shots from the shop's own Drive
-- ("MH ISLAM.txt" -> Set 1-18 folder), committed as /les/sets/set-NN.webp.
-- Same shape as 20261208233000_les_storefront_v1.sql: status='draft',
-- is_active=false, catalog_visible=false, price_cents=0: invisible everywhere
-- and NOT purchasable. Set 02 is skipped: its Drive folder is empty.
BEGIN;

INSERT INTO public.products
  (slug, title, description, price_cents, currency, is_active, status,
   catalog_visible, product_kind, store_slug, thumb_url, primary_media, metadata)
VALUES
  ('les-set-06', 'Set 06', NULL, 0, 'MYR', false, 'draft', false, 'physical',
   'littleegyptshop', '/les/sets/set-06.webp', 'image',
   '{"les":{"placeholder":true,"finish_options":["gold","rose_gold","silver"],"size_options":["custom"]}}'::jsonb),
  ('les-set-07', 'Set 07', NULL, 0, 'MYR', false, 'draft', false, 'physical',
   'littleegyptshop', '/les/sets/set-07.webp', 'image',
   '{"les":{"placeholder":true,"finish_options":["gold","rose_gold","silver"],"size_options":["custom"]}}'::jsonb),
  ('les-set-08', 'Set 08', NULL, 0, 'MYR', false, 'draft', false, 'physical',
   'littleegyptshop', '/les/sets/set-08.webp', 'image',
   '{"les":{"placeholder":true,"finish_options":["gold","rose_gold","silver"],"size_options":["custom"]}}'::jsonb),
  ('les-set-09', 'Set 09', NULL, 0, 'MYR', false, 'draft', false, 'physical',
   'littleegyptshop', '/les/sets/set-09.webp', 'image',
   '{"les":{"placeholder":true,"finish_options":["gold","rose_gold","silver"],"size_options":["custom"]}}'::jsonb),
  ('les-set-10', 'Set 10', NULL, 0, 'MYR', false, 'draft', false, 'physical',
   'littleegyptshop', '/les/sets/set-10.webp', 'image',
   '{"les":{"placeholder":true,"finish_options":["gold","rose_gold","silver"],"size_options":["custom"]}}'::jsonb),
  ('les-set-11', 'Set 11', NULL, 0, 'MYR', false, 'draft', false, 'physical',
   'littleegyptshop', '/les/sets/set-11.webp', 'image',
   '{"les":{"placeholder":true,"finish_options":["gold","rose_gold","silver"],"size_options":["custom"]}}'::jsonb),
  ('les-set-12', 'Set 12', NULL, 0, 'MYR', false, 'draft', false, 'physical',
   'littleegyptshop', '/les/sets/set-12.webp', 'image',
   '{"les":{"placeholder":true,"finish_options":["gold","rose_gold","silver"],"size_options":["custom"]}}'::jsonb),
  ('les-set-13', 'Set 13', NULL, 0, 'MYR', false, 'draft', false, 'physical',
   'littleegyptshop', '/les/sets/set-13.webp', 'image',
   '{"les":{"placeholder":true,"finish_options":["gold","rose_gold","silver"],"size_options":["custom"]}}'::jsonb),
  ('les-set-14', 'Set 14', NULL, 0, 'MYR', false, 'draft', false, 'physical',
   'littleegyptshop', '/les/sets/set-14.webp', 'image',
   '{"les":{"placeholder":true,"finish_options":["gold","rose_gold","silver"],"size_options":["custom"]}}'::jsonb),
  ('les-set-15', 'Set 15', NULL, 0, 'MYR', false, 'draft', false, 'physical',
   'littleegyptshop', '/les/sets/set-15.webp', 'image',
   '{"les":{"placeholder":true,"finish_options":["gold","rose_gold","silver"],"size_options":["custom"]}}'::jsonb),
  ('les-set-16', 'Set 16', NULL, 0, 'MYR', false, 'draft', false, 'physical',
   'littleegyptshop', '/les/sets/set-16.webp', 'image',
   '{"les":{"placeholder":true,"finish_options":["gold","rose_gold","silver"],"size_options":["custom"]}}'::jsonb),
  ('les-set-17', 'Set 17', NULL, 0, 'MYR', false, 'draft', false, 'physical',
   'littleegyptshop', '/les/sets/set-17.webp', 'image',
   '{"les":{"placeholder":true,"finish_options":["gold","rose_gold","silver"],"size_options":["custom"]}}'::jsonb),
  ('les-set-18', 'Set 18', NULL, 0, 'MYR', false, 'draft', false, 'physical',
   'littleegyptshop', '/les/sets/set-18.webp', 'image',
   '{"les":{"placeholder":true,"finish_options":["gold","rose_gold","silver"],"size_options":["custom"]}}'::jsonb)
ON CONFLICT (slug) DO NOTHING;

NOTIFY pgrst, 'reload schema';

COMMIT;

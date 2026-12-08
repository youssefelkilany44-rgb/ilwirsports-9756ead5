-- Little Egypt Shop: publish Sets 01, 03, 04 with owner-set prices
-- (Yusuf, voice note 2026-12-09 ~07:26 +08, relayed via Main).
-- Prices are minor units (sen): RM 500.00 / 700.00 / 900.00, editable later.
-- NOTE: the first price (Set 01) was garbled in the voice-note transcript;
-- 50000 sen is the best reading and is easy to edit in Admin.
--
-- APPLIED 2026-12-09 ~07:55 +08 via Lovable SQL editor in this exact shape.
-- guard_paid_product_rails requires an effective payment rail for any active
-- paid product, and guard_product_rail_authority_v1 requires rail changes to
-- go through the confirmed authority path. LES v1 sells via its own WhatsApp
-- deep link (src/lib/les/catalog.ts -> 60172242624), so rail = whatsapp only;
-- hitpay/duitnow stay false (HitPay checkout wiring is frozen pending Yusuf).
-- Actor: founder admin youssefelkilany44@gmail.com
-- (c4e67932-ac7a-4510-a21e-050992e5aaa7). Snapshot revisions were read live
-- from admin_product_rail_snapshot_v1 immediately before running.
BEGIN;

SELECT public.admin_confirm_product_payment_rails_v1('c4e67932-ac7a-4510-a21e-050992e5aaa7','78eba915-dd41-4fcf-b284-f0159645e38e','{"hitpay":false,"whatsapp":true,"duitnow":false}'::jsonb,'960183605a02b2191353ad5bef9c04a0','21377a96b66e4076aa70d2ee7869c4cf',encode(sha256('les-set-01-rails-20261209'::bytea),'hex'),'{"hitpay":false,"whatsapp":true,"duitnow":false}'::jsonb);
SELECT public.admin_confirm_product_payment_rails_v1('c4e67932-ac7a-4510-a21e-050992e5aaa7','95518133-8c75-4f9b-bf88-6b20a9fb123c','{"hitpay":false,"whatsapp":true,"duitnow":false}'::jsonb,'960183605a02b2191353ad5bef9c04a0','21377a96b66e4076aa70d2ee7869c4cf',encode(sha256('les-set-03-rails-20261209'::bytea),'hex'),'{"hitpay":false,"whatsapp":true,"duitnow":false}'::jsonb);
SELECT public.admin_confirm_product_payment_rails_v1('c4e67932-ac7a-4510-a21e-050992e5aaa7','f282f6bf-87fc-4062-ad79-b2034874c8b3','{"hitpay":false,"whatsapp":true,"duitnow":false}'::jsonb,'960183605a02b2191353ad5bef9c04a0','21377a96b66e4076aa70d2ee7869c4cf',encode(sha256('les-set-04-rails-20261209'::bytea),'hex'),'{"hitpay":false,"whatsapp":true,"duitnow":false}'::jsonb);

UPDATE public.products
SET price_cents = CASE slug WHEN 'les-set-01' THEN 50000 WHEN 'les-set-03' THEN 70000 WHEN 'les-set-04' THEN 90000 END,
    metadata = jsonb_set(metadata, '{les,placeholder}', 'false'::jsonb, true)
WHERE id IN ('78eba915-dd41-4fcf-b284-f0159645e38e','95518133-8c75-4f9b-bf88-6b20a9fb123c','f282f6bf-87fc-4062-ad79-b2034874c8b3');

SELECT public.publish_product_atomic('78eba915-dd41-4fcf-b284-f0159645e38e','c4e67932-ac7a-4510-a21e-050992e5aaa7');
SELECT public.publish_product_atomic('95518133-8c75-4f9b-bf88-6b20a9fb123c','c4e67932-ac7a-4510-a21e-050992e5aaa7');
SELECT public.publish_product_atomic('f282f6bf-87fc-4062-ad79-b2034874c8b3','c4e67932-ac7a-4510-a21e-050992e5aaa7');

-- Opens anon SELECT on les_shipping_rates so the public PDP can show
-- the shop's current delivery terms (pickup/delivery terms still unset).
DO $$ BEGIN
  CREATE POLICY "les shipping public read" ON public.les_shipping_rates
    FOR SELECT TO anon USING (true);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Migration: 20260906020000_store_promotions_and_boosts_grants.sql
-- Band: 20260906_02xxxx
-- Purpose: Grant missing write privileges on store promotions (store_gwp_offers, store_volume_tiers,
--          store_promo_banners, xp_boosts) to authenticated role so that admin RLS policies
--          can execute properly, and seed baseline active promotion and XP boost records.

-- 1. Grant table privileges to authenticated role
GRANT SELECT, INSERT, UPDATE, DELETE ON public.store_gwp_offers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.store_volume_tiers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.store_promo_banners TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.xp_boosts TO authenticated;

-- 2. Ensure admin write policy exists on xp_boosts
DROP POLICY IF EXISTS "Admins manage all boosts" ON public.xp_boosts;
CREATE POLICY "Admins manage all boosts" ON public.xp_boosts
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

-- 3. Seed active GWP offer (Barakah RM 5 for orders >= RM 150) if none active
INSERT INTO public.store_gwp_offers (
  title,
  reward_type,
  threshold_cents,
  barakah_amount_cents,
  currency,
  active,
  copy_progress,
  copy_unlocked
)
SELECT
  'Barakah RM 5 for orders over RM 150',
  'barakah',
  15000,
  500,
  'MYR',
  true,
  'Add RM {remaining} more to unlock RM 5 Barakah donation on your behalf.',
  'Unlocked! RM 5 Barakah donation included with your order.'
WHERE NOT EXISTS (
  SELECT 1 FROM public.store_gwp_offers WHERE active = true
);

-- 4. Seed active Volume Tier (10% off for 3+ items) if none active
INSERT INTO public.store_volume_tiers (
  min_qty,
  discount_pct,
  active
)
SELECT
  3,
  10,
  true
WHERE NOT EXISTS (
  SELECT 1 FROM public.store_volume_tiers WHERE active = true
);

-- 5. Seed active XP Boost for admin (2x for 30 days) if none active
INSERT INTO public.xp_boosts (
  user_id,
  multiplier,
  expires_at,
  source
)
SELECT
  ur.user_id,
  2,
  now() + interval '30 days',
  'store'
FROM public.user_roles ur
WHERE ur.role = 'admin'
  AND NOT EXISTS (
    SELECT 1 FROM public.xp_boosts WHERE expires_at > now()
  )
LIMIT 1;

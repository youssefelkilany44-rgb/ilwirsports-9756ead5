-- ============ MEM-1 ENGINE: membership tiers + memberships ============

DO $$ BEGIN
  CREATE TYPE public.membership_tier AS ENUM ('free','plus','pro','elite');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.membership_status AS ENUM ('active','past_due','cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.membership_provider AS ENUM ('hitpay','manual');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ---------- membership_tiers ----------
CREATE TABLE IF NOT EXISTS public.membership_tiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tier public.membership_tier NOT NULL UNIQUE,
  price_monthly_cents integer NOT NULL DEFAULT 0,
  price_yearly_cents integer NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'MYR',
  features jsonb NOT NULL DEFAULT '{}'::jsonb,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.membership_tiers TO anon, authenticated;
GRANT ALL ON public.membership_tiers TO service_role;

ALTER TABLE public.membership_tiers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tiers public read" ON public.membership_tiers;
CREATE POLICY "tiers public read" ON public.membership_tiers FOR SELECT USING (true);

DROP POLICY IF EXISTS "tiers admin write" ON public.membership_tiers;
CREATE POLICY "tiers admin write" ON public.membership_tiers
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- ---------- memberships ----------
CREATE TABLE IF NOT EXISTS public.memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tier public.membership_tier NOT NULL,
  status public.membership_status NOT NULL DEFAULT 'active',
  period_start timestamptz NOT NULL DEFAULT now(),
  period_end timestamptz,
  provider public.membership_provider NOT NULL DEFAULT 'manual',
  provider_ref text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, tier)
);

CREATE INDEX IF NOT EXISTS memberships_user_active_idx
  ON public.memberships (user_id, status, period_end DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.memberships TO authenticated;
GRANT ALL ON public.memberships TO service_role;

ALTER TABLE public.memberships ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "memberships own read" ON public.memberships;
CREATE POLICY "memberships own read" ON public.memberships
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "memberships admin write" ON public.memberships;
CREATE POLICY "memberships admin write" ON public.memberships
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;

DROP TRIGGER IF EXISTS membership_tiers_touch ON public.membership_tiers;
CREATE TRIGGER membership_tiers_touch BEFORE UPDATE ON public.membership_tiers
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS memberships_touch ON public.memberships;
CREATE TRIGGER memberships_touch BEFORE UPDATE ON public.memberships
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- ---------- Seed tiers ----------
INSERT INTO public.membership_tiers (tier, price_monthly_cents, price_yearly_cents, currency, active)
VALUES
  ('free', 0, 0, 'MYR', true),
  ('plus', 1200, 12000, 'MYR', true),
  ('pro',  2900, 29000, 'MYR', true),
  ('elite',5900, 59000, 'MYR', true)
ON CONFLICT (tier) DO UPDATE
  SET price_monthly_cents = EXCLUDED.price_monthly_cents,
      price_yearly_cents  = EXCLUDED.price_yearly_cents,
      currency            = EXCLUDED.currency,
      active              = EXCLUDED.active,
      updated_at          = now();

-- ---------- Feature flag ----------
INSERT INTO public.feature_flags (key, enabled, title, message)
SELECT 'memberships', false, 'Memberships', 'Membership engine + /membership visibility'
WHERE NOT EXISTS (SELECT 1 FROM public.feature_flags WHERE key = 'memberships');

-- ---------- Helper ----------
CREATE OR REPLACE FUNCTION public.get_active_membership_tier(_user_id uuid)
RETURNS public.membership_tier
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT tier FROM public.memberships
  WHERE user_id = _user_id
    AND status = 'active'
    AND (period_end IS NULL OR period_end > now())
  ORDER BY CASE tier WHEN 'elite' THEN 4 WHEN 'pro' THEN 3 WHEN 'plus' THEN 2 ELSE 1 END DESC
  LIMIT 1
$$;

GRANT EXECUTE ON FUNCTION public.get_active_membership_tier(uuid) TO anon, authenticated, service_role;

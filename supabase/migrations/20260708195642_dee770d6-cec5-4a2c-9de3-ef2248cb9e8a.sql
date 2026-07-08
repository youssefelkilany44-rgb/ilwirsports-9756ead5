
-- 1) product_kind on products
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='products' AND column_name='product_kind'
  ) THEN
    ALTER TABLE public.products
      ADD COLUMN product_kind text NOT NULL DEFAULT 'physical'
      CHECK (product_kind IN ('physical','power_up'));
    CREATE INDEX IF NOT EXISTS products_product_kind_idx
      ON public.products(product_kind);
  END IF;
END $$;

-- 2) xp_boosts table
CREATE TABLE IF NOT EXISTS public.xp_boosts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  multiplier numeric NOT NULL CHECK (multiplier >= 1 AND multiplier <= 10),
  expires_at timestamptz NOT NULL,
  source text NOT NULL DEFAULT 'store' CHECK (source IN ('store','membership')),
  order_id uuid NULL REFERENCES public.orders(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS xp_boosts_user_active_idx
  ON public.xp_boosts(user_id, expires_at DESC);
CREATE INDEX IF NOT EXISTS xp_boosts_order_idx
  ON public.xp_boosts(order_id);

GRANT SELECT ON public.xp_boosts TO authenticated;
GRANT ALL ON public.xp_boosts TO service_role;

ALTER TABLE public.xp_boosts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own boosts" ON public.xp_boosts;
CREATE POLICY "Users read own boosts" ON public.xp_boosts
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admins read all boosts" ON public.xp_boosts;
CREATE POLICY "Admins read all boosts" ON public.xp_boosts
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- No INSERT/UPDATE/DELETE policies for authenticated: only service_role writes.

-- updated_at trigger
CREATE OR REPLACE FUNCTION public.xp_boosts_touch_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS xp_boosts_touch_updated_at ON public.xp_boosts;
CREATE TRIGGER xp_boosts_touch_updated_at
BEFORE UPDATE ON public.xp_boosts
FOR EACH ROW EXECUTE FUNCTION public.xp_boosts_touch_updated_at();

-- 3) Activation function + trigger on orders
CREATE OR REPLACE FUNCTION public.activate_xp_boosts_for_order(_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_row RECORD;
  v_mult numeric;
  v_hours numeric;
  v_existing_expiry timestamptz;
  v_new_expiry timestamptz;
BEGIN
  -- Idempotency: skip if already activated for this order.
  IF EXISTS (SELECT 1 FROM public.xp_boosts WHERE order_id = _order_id) THEN
    RETURN;
  END IF;

  SELECT user_id INTO v_user_id FROM public.orders WHERE id = _order_id;
  IF v_user_id IS NULL THEN
    RETURN;
  END IF;

  FOR v_row IN
    SELECT
      oi.quantity,
      p.metadata,
      COALESCE(p.product_kind, 'physical') AS product_kind
    FROM public.order_items oi
    JOIN public.product_variants pv ON pv.id = oi.variant_id
    JOIN public.products p ON p.id = pv.product_id
    WHERE oi.order_id = _order_id
      AND COALESCE(p.product_kind, 'physical') = 'power_up'
  LOOP
    v_mult := NULLIF(v_row.metadata->'power_up'->>'multiplier', '')::numeric;
    v_hours := NULLIF(v_row.metadata->'power_up'->>'duration_hours', '')::numeric;
    IF v_mult IS NULL OR v_mult < 1 OR v_hours IS NULL OR v_hours <= 0 THEN
      CONTINUE;
    END IF;

    -- One boost row per (user, multiplier). Stacking extends expiry per unit
    -- purchased; never multiplies the multiplier.
    SELECT expires_at INTO v_existing_expiry
    FROM public.xp_boosts
    WHERE user_id = v_user_id
      AND multiplier = v_mult
      AND expires_at > now()
    ORDER BY expires_at DESC
    LIMIT 1;

    v_new_expiry := COALESCE(v_existing_expiry, now())
                    + make_interval(secs => v_row.quantity * v_hours * 3600);

    IF v_existing_expiry IS NOT NULL THEN
      UPDATE public.xp_boosts
      SET expires_at = v_new_expiry, order_id = _order_id
      WHERE user_id = v_user_id
        AND multiplier = v_mult
        AND expires_at = v_existing_expiry;
    ELSE
      INSERT INTO public.xp_boosts (user_id, multiplier, expires_at, source, order_id)
      VALUES (v_user_id, v_mult, v_new_expiry, 'store', _order_id);
    END IF;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.activate_xp_boosts_for_order(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.activate_xp_boosts_for_order(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.orders_activate_xp_boosts()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'paid' AND (OLD.status IS DISTINCT FROM 'paid') THEN
    PERFORM public.activate_xp_boosts_for_order(NEW.id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS orders_activate_xp_boosts ON public.orders;
CREATE TRIGGER orders_activate_xp_boosts
AFTER UPDATE OF status ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.orders_activate_xp_boosts();

-- 4) XP application trigger: companion boost_bonus row
CREATE OR REPLACE FUNCTION public.xp_events_apply_boost()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_mult numeric;
  v_bonus integer;
BEGIN
  -- Recursion guard: never trigger on our own companion inserts, and never
  -- double-boost golden-session bonuses.
  IF NEW.reason::text = 'boost_bonus' OR NEW.reason::text = 'golden_session' THEN
    RETURN NEW;
  END IF;

  IF NEW.amount IS NULL OR NEW.amount <= 0 THEN
    RETURN NEW;
  END IF;

  SELECT multiplier INTO v_mult
  FROM public.xp_boosts
  WHERE user_id = NEW.user_id AND expires_at > now()
  ORDER BY multiplier DESC
  LIMIT 1;

  IF v_mult IS NULL OR v_mult <= 1 THEN
    RETURN NEW;
  END IF;

  v_bonus := floor(NEW.amount * (v_mult - 1))::int;
  IF v_bonus <= 0 THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.xp_events (user_id, amount, reason, ref_type, ref_id, metadata, category)
  VALUES (
    NEW.user_id,
    v_bonus,
    'boost_bonus'::text::xp_reason,
    'xp_event',
    NEW.id,
    jsonb_build_object('multiplier', v_mult, 'source_reason', NEW.reason::text),
    NEW.category
  );
  RETURN NEW;
EXCEPTION WHEN undefined_object OR invalid_text_representation THEN
  -- If 'boost_bonus' isn't a valid xp_reason enum value yet, add it and retry.
  BEGIN
    EXECUTE 'ALTER TYPE public.xp_reason ADD VALUE IF NOT EXISTS ''boost_bonus''';
  EXCEPTION WHEN OTHERS THEN
    -- swallow; do not block the original insert
    NULL;
  END;
  RETURN NEW;
END;
$$;

-- Ensure the enum value exists before the trigger fires
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'xp_reason') THEN
    BEGIN
      ALTER TYPE public.xp_reason ADD VALUE IF NOT EXISTS 'boost_bonus';
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;

DROP TRIGGER IF EXISTS xp_events_apply_boost ON public.xp_events;
CREATE TRIGGER xp_events_apply_boost
AFTER INSERT ON public.xp_events
FOR EACH ROW EXECUTE FUNCTION public.xp_events_apply_boost();

COMMENT ON TABLE public.xp_boosts IS
  'Active XP multiplier boosts. Written by server/admin only. Activated on paid orders via public.activate_xp_boosts_for_order.';
COMMENT ON COLUMN public.products.product_kind IS
  'Catalog kind: "physical" ships; "power_up" is a digital XP boost (no shipping).';


-- STORE PASS F: Wishlist alerts (additive)

-- 1) Extend wishlists with guest + prefs + unsubscribe token
ALTER TABLE public.wishlists
  ALTER COLUMN user_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS guest_email TEXT NULL,
  ADD COLUMN IF NOT EXISTS alert_prefs JSONB NOT NULL DEFAULT '{"back_in_stock":true,"price_drop":true,"low_stock":true}'::jsonb,
  ADD COLUMN IF NOT EXISTS unsubscribe_token TEXT NULL,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- Ownership: exactly one of user_id / guest_email
ALTER TABLE public.wishlists
  DROP CONSTRAINT IF EXISTS wishlists_owner_chk;
ALTER TABLE public.wishlists
  ADD CONSTRAINT wishlists_owner_chk
  CHECK ((user_id IS NOT NULL AND guest_email IS NULL) OR (user_id IS NULL AND guest_email IS NOT NULL));

-- Guest uniqueness (case-insensitive email + product)
CREATE UNIQUE INDEX IF NOT EXISTS wishlists_guest_email_product_idx
  ON public.wishlists (lower(guest_email), product_id)
  WHERE user_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS wishlists_unsubscribe_token_idx
  ON public.wishlists (unsubscribe_token)
  WHERE unsubscribe_token IS NOT NULL;

CREATE INDEX IF NOT EXISTS wishlists_product_idx ON public.wishlists (product_id);

-- Backfill unsubscribe tokens
UPDATE public.wishlists
   SET unsubscribe_token = encode(gen_random_bytes(24), 'hex')
 WHERE unsubscribe_token IS NULL;

-- Autoset token on insert
CREATE OR REPLACE FUNCTION public.wishlists_set_token()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.unsubscribe_token IS NULL THEN
    NEW.unsubscribe_token := encode(gen_random_bytes(24), 'hex');
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_wishlists_set_token ON public.wishlists;
CREATE TRIGGER trg_wishlists_set_token
  BEFORE INSERT OR UPDATE ON public.wishlists
  FOR EACH ROW EXECUTE FUNCTION public.wishlists_set_token();

-- Grants: allow anon to INSERT guest rows
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wishlists TO authenticated;
GRANT INSERT, SELECT, UPDATE ON public.wishlists TO anon;
GRANT ALL ON public.wishlists TO service_role;

-- Anon policies: guests may insert only guest rows and read/update by unsubscribe_token
DROP POLICY IF EXISTS "Anon can insert guest wishlist" ON public.wishlists;
CREATE POLICY "Anon can insert guest wishlist" ON public.wishlists
  FOR INSERT TO anon
  WITH CHECK (user_id IS NULL AND guest_email IS NOT NULL);

-- Anon cannot list arbitrary rows; SELECT with unsubscribe_token is via server fn using service role.
-- (no anon SELECT policy)

-- 2) Alert log for idempotency
CREATE TABLE IF NOT EXISTS public.wishlist_alert_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wishlist_id UUID NOT NULL REFERENCES public.wishlists(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  variant_id UUID NULL REFERENCES public.product_variants(id) ON DELETE SET NULL,
  alert_type TEXT NOT NULL CHECK (alert_type IN ('back_in_stock','price_drop','low_stock')),
  event_key TEXT NOT NULL,
  recipient_email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'sent',
  error TEXT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (wishlist_id, event_key)
);

GRANT SELECT ON public.wishlist_alert_log TO authenticated;
GRANT ALL ON public.wishlist_alert_log TO service_role;

ALTER TABLE public.wishlist_alert_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins read alert log" ON public.wishlist_alert_log
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role));

-- 3) Alert event queue populated by DB triggers on real state changes
CREATE TABLE IF NOT EXISTS public.wishlist_alert_events (
  id BIGSERIAL PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('back_in_stock','price_drop','low_stock')),
  product_id UUID NOT NULL,
  variant_id UUID NULL,
  old_value INTEGER NULL,
  new_value INTEGER NULL,
  event_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS wishlist_alert_events_unprocessed_idx
  ON public.wishlist_alert_events (created_at)
  WHERE processed_at IS NULL;

GRANT SELECT ON public.wishlist_alert_events TO authenticated;
GRANT ALL ON public.wishlist_alert_events TO service_role;

ALTER TABLE public.wishlist_alert_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins read alert events" ON public.wishlist_alert_events
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role));

-- Notify helper: try net.http_post to the wishlist-alerts hook. Silent on failure.
CREATE OR REPLACE FUNCTION public._wishlist_alerts_notify()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  secret TEXT;
BEGIN
  BEGIN
    secret := public.get_cron_secret();
  EXCEPTION WHEN OTHERS THEN
    secret := NULL;
  END;
  BEGIN
    PERFORM net.http_post(
      url := 'https://ilwirsports.app/api/public/hooks/wishlist-alerts',
      headers := jsonb_build_object(
        'Content-Type','application/json',
        'Authorization', 'Bearer ' || COALESCE(secret,'')
      ),
      body := '{}'::jsonb
    );
  EXCEPTION WHEN OTHERS THEN
    -- pg_net not available or network error: cron will still drain the queue.
    NULL;
  END;
END $$;

-- Trigger on product_variants: stock transitions + variant price drop
CREATE OR REPLACE FUNCTION public.wishlist_variant_alerts_trg()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  ekey TEXT;
BEGIN
  -- BACK IN STOCK: 0 -> >0
  IF COALESCE(OLD.stock,0) <= 0 AND NEW.stock > 0 THEN
    ekey := 'back_in_stock:' || NEW.id::text || ':' || extract(epoch FROM now())::bigint::text;
    INSERT INTO public.wishlist_alert_events(kind, product_id, variant_id, old_value, new_value, event_key)
    VALUES ('back_in_stock', NEW.product_id, NEW.id, OLD.stock, NEW.stock, ekey)
    ON CONFLICT (event_key) DO NOTHING;
    PERFORM public._wishlist_alerts_notify();
  END IF;

  -- LOW STOCK: crossed below 10 (excluding 0 which is back-in-stock/sold-out)
  IF COALESCE(OLD.stock,0) >= 10 AND NEW.stock < 10 AND NEW.stock > 0 THEN
    ekey := 'low_stock:' || NEW.id::text || ':' || NEW.stock::text;
    INSERT INTO public.wishlist_alert_events(kind, product_id, variant_id, old_value, new_value, event_key)
    VALUES ('low_stock', NEW.product_id, NEW.id, OLD.stock, NEW.stock, ekey)
    ON CONFLICT (event_key) DO NOTHING;
    PERFORM public._wishlist_alerts_notify();
  END IF;

  -- PRICE DROP (variant-level)
  IF NEW.price_cents IS NOT NULL AND OLD.price_cents IS NOT NULL AND NEW.price_cents < OLD.price_cents THEN
    ekey := 'price_drop:v:' || NEW.id::text || ':' || NEW.price_cents::text;
    INSERT INTO public.wishlist_alert_events(kind, product_id, variant_id, old_value, new_value, event_key)
    VALUES ('price_drop', NEW.product_id, NEW.id, OLD.price_cents, NEW.price_cents, ekey)
    ON CONFLICT (event_key) DO NOTHING;
    PERFORM public._wishlist_alerts_notify();
  END IF;

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_wishlist_variant_alerts ON public.product_variants;
CREATE TRIGGER trg_wishlist_variant_alerts
  AFTER UPDATE OF stock, price_cents ON public.product_variants
  FOR EACH ROW EXECUTE FUNCTION public.wishlist_variant_alerts_trg();

-- Trigger on products.price_cents
CREATE OR REPLACE FUNCTION public.wishlist_product_price_alerts_trg()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  ekey TEXT;
BEGIN
  IF NEW.price_cents IS NOT NULL AND OLD.price_cents IS NOT NULL AND NEW.price_cents < OLD.price_cents THEN
    ekey := 'price_drop:p:' || NEW.id::text || ':' || NEW.price_cents::text;
    INSERT INTO public.wishlist_alert_events(kind, product_id, variant_id, old_value, new_value, event_key)
    VALUES ('price_drop', NEW.id, NULL, OLD.price_cents, NEW.price_cents, ekey)
    ON CONFLICT (event_key) DO NOTHING;
    PERFORM public._wishlist_alerts_notify();
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_wishlist_product_price_alerts ON public.products;
CREATE TRIGGER trg_wishlist_product_price_alerts
  AFTER UPDATE OF price_cents ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.wishlist_product_price_alerts_trg();

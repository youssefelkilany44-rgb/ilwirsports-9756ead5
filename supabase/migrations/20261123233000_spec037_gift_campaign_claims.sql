-- Spec037 A09: additive gift policy and atomic campaign claim cap.
-- Review with Agent1 before applying. No production writes from Agent3.
BEGIN;
SET LOCAL lock_timeout = '8s';
SET LOCAL statement_timeout = '45s';

ALTER TABLE public.store_gwp_offers
  ADD COLUMN IF NOT EXISTS trigger_product_ids uuid[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS trigger_collection_ids uuid[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS min_quantity integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS gift_quantity integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS selection_mode text NOT NULL DEFAULT 'automatic',
  ADD COLUMN IF NOT EXISTS starts_at timestamptz,
  ADD COLUMN IF NOT EXISTS ends_at timestamptz,
  ADD COLUMN IF NOT EXISTS membership_tiers text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS per_customer_limit integer,
  ADD COLUMN IF NOT EXISTS campaign_limit integer;

ALTER TABLE public.store_gwp_offers
  ADD CONSTRAINT spec037_gwp_quantity_bounds CHECK (
    min_quantity BETWEEN 1 AND 100 AND gift_quantity BETWEEN 1 AND 5
    AND selection_mode IN ('automatic', 'customer')
    AND (starts_at IS NULL OR ends_at IS NULL OR ends_at > starts_at)
    AND (per_customer_limit IS NULL OR per_customer_limit BETWEEN 1 AND 100)
    AND (campaign_limit IS NULL OR campaign_limit BETWEEN 1 AND 1000000)
  );

CREATE TABLE IF NOT EXISTS public.store_gwp_claims (
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  offer_id uuid NOT NULL REFERENCES public.store_gwp_offers(id) ON DELETE RESTRICT,
  user_id uuid,
  gift_variant_id uuid NOT NULL REFERENCES public.product_variants(id),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 5),
  state text NOT NULL DEFAULT 'reserved' CHECK (state IN ('reserved','committed','released')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (order_id, offer_id)
);
CREATE INDEX IF NOT EXISTS idx_spec037_gwp_claim_cap
  ON public.store_gwp_claims (offer_id, state, user_id);
ALTER TABLE public.store_gwp_claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_gwp_claims FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.store_gwp_claims TO service_role;

-- All gift claims must be inserted within the same transaction as
-- quote finalization / stock reservation. Locking the offer row serializes
-- competing shoppers for the last campaign-wide or per-customer claim.
CREATE OR REPLACE FUNCTION public.spec037_claim_gift_at_quote()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  _line jsonb;
  _offer public.store_gwp_offers%rowtype;
  _gift_count integer;
  _variant_product uuid;
  _gift_kind text;
  _gift_active boolean;
  _gift_status text;
  _gift_stock integer;
  _gift_reserved integer;
  _qualifying_qty bigint;
  _qualifying_spend bigint;
  _sold bigint;
  _line_count integer := 0;
BEGIN
  IF old.commerce_quote IS NOT NULL OR new.commerce_quote IS NULL THEN
    RETURN new;
  END IF;
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'GIFT_CLAIM_SERVER_ONLY';
  END IF;
  IF jsonb_typeof(new.commerce_quote->'lines') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'GIFT_CLAIM_QUOTE_INVALID';
  END IF;
  FOR _line IN SELECT value FROM jsonb_array_elements(new.commerce_quote->'lines')
  LOOP
    IF _line->>'gift_offer_id' IS NULL THEN CONTINUE; END IF;
    _line_count := _line_count + 1;
    IF _line_count > 1 THEN RAISE EXCEPTION 'GIFT_CLAIM_MULTIPLE'; END IF;
    SELECT * INTO _offer FROM public.store_gwp_offers
      WHERE id = (_line->>'gift_offer_id')::uuid FOR UPDATE;
    IF NOT FOUND OR NOT _offer.active OR _offer.reward_type <> 'product'
      OR _offer.starts_at > now() OR _offer.ends_at <= now()
      OR _offer.currency <> new.currency THEN
      RAISE EXCEPTION 'GIFT_CLAIM_OFFER_UNAVAILABLE';
    END IF;
    IF _offer.updated_at IS NULL OR
       (_line->>'gift_offer_revision')::timestamptz IS DISTINCT FROM _offer.updated_at
    THEN RAISE EXCEPTION 'GIFT_CLAIM_STALE_CAMPAIGN'; END IF;
    _gift_count := (_line->>'quantity')::integer;
    IF _gift_count IS NULL OR _gift_count <> _offer.gift_quantity
      OR (_line->>'unit_price_cents')::integer IS DISTINCT FROM 0
      OR _offer.gift_product_id IS NULL THEN
      RAISE EXCEPTION 'GIFT_CLAIM_QUANTITY_OR_PRICE';
    END IF;
    SELECT v.product_id, p.product_kind, p.is_active, p.status
      INTO _variant_product, _gift_kind, _gift_active, _gift_status
      FROM public.product_variants v JOIN public.products p ON p.id = v.product_id
      WHERE v.id = (_line->>'variant_id')::uuid;
    IF NOT FOUND OR _variant_product IS DISTINCT FROM _offer.gift_product_id
      OR _gift_active IS DISTINCT FROM true OR _gift_status IS DISTINCT FROM 'published'
      OR (array_length(_offer.gift_variant_rotation,1) > 0 AND
          NOT ((_line->>'variant_id')::uuid = ANY(_offer.gift_variant_rotation)))
      OR (array_length(_offer.gift_variant_rotation,1) IS NULL AND
          _offer.gift_variant_id IS NOT NULL AND
          (_line->>'variant_id')::uuid <> _offer.gift_variant_id) THEN
      RAISE EXCEPTION 'GIFT_CLAIM_VARIANT_NOT_PERMITTED';
    END IF;
    -- The finalizer's reserve_commerce_quote_stock() only reserves lines
    -- whose inventory_policy is 'stock'. A free physical gift must NEVER
    -- carry the normal paid-preorder bypass; enforce this under the row lock.
    -- Guard against direct service-role UPDATE of a quote without first
    -- executing the canonical reservation step; the finalizer writes the
    -- reservation timestamp to orders BEFORE setting commerce_quote.
    IF _gift_kind IS NULL OR (_gift_kind = 'physical' AND
       (_line->>'inventory_policy' IS DISTINCT FROM 'stock' OR
        COALESCE((_line->>'preorder')::boolean, false) OR
        old.reservation_expires_at IS NULL OR old.reservation_released OR
        old.reservation_expires_at <= now())) THEN
      RAISE EXCEPTION 'GIFT_CLAIM_STOCK_POLICY_INVALID';
    END IF;
    -- Recompute gift qualification from the same server-snapshotted quote.
    -- Distinguish actual merchandise line(s) from the zero-price gift, and
    -- join live variant->product ownership so a forged product ID cannot count.
    IF _gift_kind = 'physical' THEN
      -- The quote finalizer incremented physical stock reservations BEFORE
      -- writing the immutable order quote. Check the same local SKU row.
      SELECT stock, reserved INTO _gift_stock, _gift_reserved
        FROM public.product_variants
        WHERE id = (_line->>'variant_id')::uuid FOR UPDATE;
      IF NOT FOUND OR _gift_stock < _gift_count OR _gift_reserved < _gift_count THEN
        RAISE EXCEPTION 'GIFT_CLAIM_STOCK_NOT_RESERVED';
      END IF;
    END IF;
    IF cardinality(_offer.membership_tiers) > 0 AND
       (new.member_tier_snapshot IS NULL OR
        NOT (new.member_tier_snapshot = ANY(_offer.membership_tiers))) THEN
      RAISE EXCEPTION 'GIFT_CLAIM_MEMBERSHIP_REQUIRED';
    END IF;
    SELECT coalesce(sum((item->>'quantity')::integer), 0),
           coalesce(sum((item->>'quantity')::bigint * (item->>'unit_price_cents')::bigint), 0)
      INTO _qualifying_qty, _qualifying_spend
    FROM jsonb_array_elements(new.commerce_quote->'lines') AS item
    JOIN public.product_variants pv ON pv.id = (item->>'variant_id')::uuid
    JOIN public.products pp ON pp.id = pv.product_id
    WHERE item->>'gift_offer_id' IS NULL
      AND pp.id = (item->>'product_id')::uuid
      AND (
        (cardinality(_offer.trigger_product_ids) = 0 AND cardinality(_offer.trigger_collection_ids) = 0)
        OR pp.id = ANY(_offer.trigger_product_ids)
        OR pp.collection_id = ANY(_offer.trigger_collection_ids)
      );
    IF _qualifying_qty < _offer.min_quantity OR
       _qualifying_spend < _offer.threshold_cents THEN
      RAISE EXCEPTION 'GIFT_CLAIM_NOT_QUALIFIED';
    END IF;
    IF _offer.campaign_limit IS NOT NULL THEN
      SELECT coalesce(sum(quantity),0) INTO _sold
      FROM public.store_gwp_claims
      WHERE offer_id = _offer.id AND state <> 'released';
      IF _sold + _gift_count > _offer.campaign_limit THEN
        RAISE EXCEPTION 'GIFT_CLAIM_CAMPAIGN_LIMIT';
      END IF;
    END IF;
    IF _offer.per_customer_limit IS NOT NULL THEN
      IF new.user_id IS NULL THEN RAISE EXCEPTION 'GIFT_CLAIM_SIGN_IN_REQUIRED'; END IF;
      SELECT coalesce(sum(quantity),0) INTO _sold
      FROM public.store_gwp_claims
      WHERE offer_id = _offer.id AND user_id = new.user_id AND state <> 'released';
      IF _sold + _gift_count > _offer.per_customer_limit THEN
        RAISE EXCEPTION 'GIFT_CLAIM_CUSTOMER_LIMIT';
      END IF;
    END IF;
    INSERT INTO public.store_gwp_claims (
      order_id, offer_id, user_id, gift_variant_id, quantity, state
    ) VALUES (
      new.id, _offer.id, new.user_id, (_line->>'variant_id')::uuid,
      _gift_count, 'reserved'
    );
  END LOOP;
  RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS trg_spec037_claim_gift_at_quote ON public.orders;
CREATE TRIGGER trg_spec037_claim_gift_at_quote
  BEFORE UPDATE OF commerce_quote ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.spec037_claim_gift_at_quote();

-- A paid gift remains consumed against campaign limits. Failed/cancelled
-- reservations release; refunds require Agent1's explicit stock + refund
-- reconciliation before reinstating an offer (conservative accounting).
CREATE OR REPLACE FUNCTION public.spec037_update_gift_claim_state()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp AS $$
BEGIN
  IF old.status IS NOT DISTINCT FROM new.status AND
     old.reservation_released IS NOT DISTINCT FROM new.reservation_released
  THEN RETURN new; END IF;
  UPDATE public.store_gwp_claims
    SET state = CASE
      -- Stock consumption on payment also sets reservation_released=true.
      -- Paid, fulfilled or refunded gifts MUST continue to consume campaign
      -- caps; never free paid entitlements simply because stock was deducted.
      WHEN new.status IN ('paid','packed','shipped','delivered','refund_requested','refunded')
      THEN 'committed'
      -- 'expired' is NOT a value of public.order_status; abandoned is.
      WHEN new.status IN ('failed','cancelled','abandoned') OR new.reservation_released
      THEN 'released'
      ELSE state END,
      updated_at = now()
    WHERE order_id = new.id AND state <> 'released';
  RETURN new;
END;
$$;
DROP TRIGGER IF EXISTS trg_spec037_update_gift_claim_state ON public.orders;
CREATE TRIGGER trg_spec037_update_gift_claim_state
  AFTER UPDATE OF status, reservation_released ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.spec037_update_gift_claim_state();
REVOKE ALL ON FUNCTION public.spec037_claim_gift_at_quote()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.spec037_update_gift_claim_state()
  FROM PUBLIC, anon, authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;

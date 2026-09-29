-- MONEY-01: guard_commerce_quote (20260906110000) rejected every user_id change
-- on a quoted order, so the paid-guest account link in guest-account.server.ts
-- (`update orders set user_id = $1 where id = $2 and user_id is null`, service
-- role) always failed. Allow exactly that transition: service_role only,
-- guest order (guest_email set), user_id NULL -> non-null, every other guarded
-- column unchanged. Everything else is the 20260906110000 body verbatim.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.guard_commerce_quote()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE _guest_link boolean;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.commerce_quote IS NOT NULL THEN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'COMMERCE_ORDER_SERVER_ONLY'; END IF;
    _guest_link := OLD.user_id IS NULL AND NEW.user_id IS NOT NULL AND OLD.guest_email IS NOT NULL;
    IF NEW.commerce_quote IS DISTINCT FROM OLD.commerce_quote OR
       ROW(CASE WHEN _guest_link THEN OLD.user_id ELSE NEW.user_id END,
           NEW.guest_token, NEW.guest_email, NEW.payment_mode, NEW.discount_code_id,
           NEW.subtotal_cents, NEW.total_cents, NEW.shipping_cents, NEW.currency,
           NEW.member_tier_snapshot, NEW.member_discount_pct, NEW.member_discount_cents,
           NEW.bundle_discount_cents, NEW.signup_discount_cents, NEW.signup_discount_pct,
           NEW.volume_discount_cents, NEW.reward_percent, NEW.reward_amount_cents,
           NEW.reward_free_shipping, NEW.reward_code, NEW.shipping_country)
       IS DISTINCT FROM
       ROW(OLD.user_id, OLD.guest_token, OLD.guest_email, OLD.payment_mode, OLD.discount_code_id,
           OLD.subtotal_cents, OLD.total_cents, OLD.shipping_cents, OLD.currency,
           OLD.member_tier_snapshot, OLD.member_discount_pct, OLD.member_discount_cents,
           OLD.bundle_discount_cents, OLD.signup_discount_cents, OLD.signup_discount_pct,
           OLD.volume_discount_cents, OLD.reward_percent, OLD.reward_amount_cents,
           OLD.reward_free_shipping, OLD.reward_code, OLD.shipping_country) THEN
      RAISE EXCEPTION 'COMMERCE_QUOTE_IMMUTABLE';
    END IF;
  ELSIF NEW.commerce_quote IS NOT NULL AND auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'COMMERCE_QUOTE_SERVER_ONLY';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS zz_commerce_quote_guard ON public.orders;
CREATE TRIGGER zz_commerce_quote_guard BEFORE INSERT OR UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.guard_commerce_quote();

COMMIT;

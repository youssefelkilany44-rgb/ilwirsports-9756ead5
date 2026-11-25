-- Spec038 R5-05 independent review follow-up; requires reserved 20261124224100. No activation.
-- Requires existing free_claims, order_entitlements, payments and both quote finalizers.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
CREATE OR REPLACE VIEW public.commerce_welcome_blocking_orders_v1 WITH (security_invoker=true) AS
SELECT o.id,o.user_id,o.status
FROM public.orders o
WHERE o.user_id IS NOT NULL
AND o.status IN ('paid','packed','shipped','delivered','refund_requested','refunded')
-- Only proven account-owned zero-value free claims are exempt. Unknown, mixed,
-- mismatched, guest-linked and contradictory monetary records stay blocking.
AND NOT (
  o.payment_mode IS NOT DISTINCT FROM 'free' AND o.total_cents IS NOT DISTINCT FROM 0
  AND o.subtotal_cents IS NOT DISTINCT FROM 0 AND o.shipping_cents IS NOT DISTINCT FROM 0
  AND o.member_discount_cents IS NOT DISTINCT FROM 0 AND o.signup_discount_cents IS NOT DISTINCT FROM 0
  AND o.volume_discount_cents IS NOT DISTINCT FROM 0 AND o.bundle_discount_cents IS NOT DISTINCT FROM 0
  AND o.reward_amount_cents IS NOT DISTINCT FROM 0 AND o.reward_shipping_discount_cents IS NOT DISTINCT FROM 0
  AND o.member_shipping_discount_cents IS NOT DISTINCT FROM 0 AND o.barakah_contribution_cents IS NOT DISTINCT FROM 0
  AND o.reward_free_shipping IS FALSE AND o.discount_code_id IS NULL AND o.reward_code IS NULL AND o.commerce_quote IS NULL
  AND o.status IN ('paid','packed','shipped','delivered')
  AND (SELECT count(*) FROM public.free_claims f WHERE f.order_id=o.id)=1
  AND EXISTS (
    SELECT 1 FROM public.free_claims f
    JOIN public.order_items i ON i.order_id=f.order_id AND i.variant_id=f.variant_id
    JOIN public.product_variants v ON v.id=i.variant_id AND v.product_id=f.product_id
    WHERE f.order_id=o.id AND f.user_id=o.user_id AND f.email_hash IS NULL
      AND i.unit_price_cents=0 AND i.quantity=1
  )
  AND (SELECT count(*) FROM public.order_items i WHERE i.order_id=o.id)=1
  AND NOT EXISTS (SELECT 1 FROM public.order_entitlements e WHERE e.order_id=o.id)
  AND NOT EXISTS (SELECT 1 FROM public.payments p WHERE p.order_id=o.id)
);
REVOKE ALL ON public.commerce_welcome_blocking_orders_v1 FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.commerce_welcome_blocking_orders_v1 TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;

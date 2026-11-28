-- R127: converge the Spec038 reward checkout with the later R102 sandbox
-- authority. Apply only with the reviewed reward core/terms/scope/receipt DDL.
-- No policy activation, historical issuance or provider switch.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='45s';
DO $preflight$
BEGIN
 IF to_regclass('public.commerce_free_reward_grants') IS NULL
 OR to_regprocedure('public.assert_commerce_free_reward_v1(uuid,jsonb)') IS NULL
 OR to_regprocedure('public.commerce_my_free_reward_receipt_v1(uuid)') IS NULL
 OR to_regprocedure('public.is_store_sandbox_simulation_v1(uuid)') IS NULL THEN
   RAISE EXCEPTION 'R127_REWARD_CONVERGENCE_PREREQUISITE';
 END IF;
 IF coalesce((SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.finalize_commerce_quote(uuid,jsonb)')),'')
   NOT IN ('4f5e4e75c9dcae34cc4cdebbd8fcb159','0168e7c6b5b4fc8ea39fd2bfbfd3f118')
 OR coalesce((SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.finalize_personalized_commerce_quote(uuid,jsonb)')),'')
   NOT IN ('f905d33b1c2ed5b63364c256b0987126','0d1d58d9a8293fb12ddd3808f9a1592a') THEN
   RAISE EXCEPTION 'R127_FINALIZER_PREIMAGE_CHANGED';
 END IF;
END $preflight$;
-- Single canonical history predicate: proven free claims and only explicitly
-- isolated simulations do not consume the first-paid-purchase benefit.
CREATE OR REPLACE VIEW public.commerce_welcome_blocking_orders_v1 WITH (security_invoker=true) AS
SELECT o.id,o.user_id,o.status
FROM public.orders o
WHERE o.user_id IS NOT NULL
AND o.status IN ('paid','packed','shipped','delivered','refund_requested','refunded')
AND NOT public.is_store_sandbox_simulation_v1(o.id)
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

-- Exact canonical reward-aware finalizer bodies; the history view above retains R102 isolation.
CREATE OR REPLACE FUNCTION public.finalize_commerce_quote(_order_id uuid, _quote jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _order public.orders%ROWTYPE;
  _subtotal bigint;
  _eligible bigint;
  _product_discount bigint;
  _order_discount bigint;
  _shipping bigint;
  _shipping_discount bigint;
  _tax bigint;
  _total bigint;
  _promo_id uuid;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'COMMERCE_QUOTE_SERVER_ONLY'; END IF;
  SELECT * INTO _order FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;
  IF _order.commerce_quote IS NOT NULL THEN
    IF _order.commerce_quote <> _quote THEN RAISE EXCEPTION 'COMMERCE_QUOTE_IMMUTABLE'; END IF;
    RETURN _order.commerce_quote;
  END IF;
  IF _order.status <> 'pending' OR _order.reservation_released OR _order.reservation_expires_at IS NOT NULL THEN
    RAISE EXCEPTION 'COMMERCE_ORDER_NOT_PAYABLE';
  END IF;
  IF _quote->>'quote_version' IS DISTINCT FROM '2026-09-06.1' OR
     COALESCE(_quote->>'quote_hash', '') !~ '^[a-f0-9]{64}$' OR
     jsonb_typeof(_quote->'lines') IS DISTINCT FROM 'array' OR jsonb_array_length(_quote->'lines') = 0 OR
     jsonb_typeof(_quote->'order_discounts') IS DISTINCT FROM 'array' OR jsonb_array_length(_quote->'order_discounts') > 1 OR
     jsonb_typeof(_quote->'product_discounts') IS DISTINCT FROM 'array' OR
     jsonb_typeof(_quote->'shipping_discounts') IS DISTINCT FROM 'array' OR
     _quote->>'currency' IS DISTINCT FROM _order.currency THEN
    RAISE EXCEPTION 'COMMERCE_QUOTE_INVALID';
  END IF;

  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_quote->'lines') line
      GROUP BY line->>'variant_id' HAVING COUNT(*) > 1) OR
     EXISTS (SELECT 1 FROM jsonb_array_elements(_quote->'lines') line
      WHERE COALESCE((line->>'quantity')::int, 0) NOT BETWEEN 1 AND 100 OR
      COALESCE((line->>'unit_price_cents')::bigint, -1) < 0 OR
      COALESCE(line->>'inventory_policy', '') NOT IN ('stock', 'preorder', 'digital') OR
      (line->>'base_line_cents')::bigint IS DISTINCT FROM (line->>'quantity')::bigint * (line->>'unit_price_cents')::bigint OR
      COALESCE((line->>'product_discount_cents')::bigint, -1) < 0 OR
      COALESCE((line->>'eligible_line_cents')::bigint, -1) < 0 OR
      (line->>'eligible_line_cents')::bigint IS DISTINCT FROM (line->>'base_line_cents')::bigint - (line->>'product_discount_cents')::bigint OR
      line->>'inventory_policy' IS DISTINCT FROM CASE
        WHEN line->>'product_kind'='power_up' THEN 'digital'
        WHEN line->>'product_kind'='physical' AND (line->>'preorder')::boolean THEN 'preorder'
        WHEN line->>'product_kind'='physical' AND NOT (line->>'preorder')::boolean THEN 'stock'
        ELSE NULL END) OR
     EXISTS (SELECT 1 FROM jsonb_array_elements((_quote->'product_discounts') || (_quote->'order_discounts') || (_quote->'shipping_discounts')) d
      WHERE COALESCE((d->>'amount_cents')::bigint, -1) < 0) THEN
    RAISE EXCEPTION 'COMMERCE_QUOTE_INVALID';
  END IF;

  -- Snapshot prices/quantities must describe the actual persisted items exactly.
  IF EXISTS (
    WITH expected AS (
      SELECT (line->>'variant_id')::uuid AS variant_id,
             (line->>'quantity')::int AS quantity,
             (line->>'unit_price_cents')::int AS unit_price_cents
      FROM jsonb_array_elements(_quote->'lines') AS line
    ), actual AS (
      SELECT variant_id, SUM(quantity)::int AS quantity, unit_price_cents
      FROM public.order_items WHERE order_id = _order_id
      GROUP BY variant_id, unit_price_cents
    )
    SELECT 1 FROM expected FULL JOIN actual USING (variant_id, quantity, unit_price_cents)
    WHERE expected.variant_id IS NULL OR actual.variant_id IS NULL
  ) THEN RAISE EXCEPTION 'COMMERCE_QUOTE_ITEMS_CHANGED'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_quote->'lines') line
    JOIN public.product_variants v ON v.id=(line->>'variant_id')::uuid
    WHERE v.product_id IS DISTINCT FROM (line->>'product_id')::uuid) THEN
    RAISE EXCEPTION 'COMMERCE_QUOTE_PRODUCT_MISMATCH';
  END IF;

  _subtotal := (_quote->>'base_subtotal_cents')::bigint;
  _eligible := (_quote->>'eligible_order_subtotal_cents')::bigint;
  _shipping := (_quote->>'shipping_cents')::bigint;
  _shipping_discount := (_quote->>'shipping_discount_cents')::bigint;
  _tax := (_quote->>'tax_cents')::bigint;
  _total := (_quote->>'grand_total_cents')::bigint;
  SELECT COALESCE(SUM((d->>'amount_cents')::bigint), 0) INTO _product_discount FROM jsonb_array_elements(_quote->'product_discounts') d;
  SELECT COALESCE(SUM((d->>'amount_cents')::bigint), 0) INTO _order_discount FROM jsonb_array_elements(_quote->'order_discounts') d;
  IF _subtotal IS NULL OR _eligible IS NULL OR _shipping IS NULL OR _shipping_discount IS NULL OR _tax IS NULL OR _total IS NULL OR
     LEAST(_subtotal, _eligible, _shipping, _shipping_discount, _tax, _total, _product_discount, _order_discount) < 0 OR
     GREATEST(_subtotal, _eligible, _shipping, _shipping_discount, _tax, _total) > 2147483647 OR
     _eligible <> _subtotal - _product_discount OR _shipping_discount > _shipping OR
     _product_discount <> (SELECT SUM((line->>'product_discount_cents')::bigint) FROM jsonb_array_elements(_quote->'lines') line) OR
     _order_discount > _eligible OR _total <> _eligible - _order_discount + _shipping - _shipping_discount + _tax OR
     (_quote->>'payable_shipping_cents')::bigint IS DISTINCT FROM _shipping - _shipping_discount OR
     (_quote->>'merchandise_total_cents')::bigint IS DISTINCT FROM _eligible - _order_discount OR
     _shipping_discount <> (SELECT COALESCE(SUM((d->>'amount_cents')::bigint), 0) FROM jsonb_array_elements(_quote->'shipping_discounts') d) OR
     _subtotal <> (SELECT COALESCE(SUM(quantity::bigint * unit_price_cents), 0) FROM public.order_items WHERE order_id = _order_id) THEN
    RAISE EXCEPTION 'COMMERCE_QUOTE_MONEY_MISMATCH';
  END IF;

  _promo_id := (_quote->'promotion'->>'discount_code_id')::uuid;
  IF _promo_id IS NOT NULL THEN
    UPDATE public.discount_codes SET used_count = COALESCE(used_count, 0) + 1
      WHERE id = _promo_id AND status = 'published'
      AND upper(code) = upper(_quote->'promotion'->>'code')
      AND (starts_at IS NULL OR starts_at <= now()) AND (ends_at IS NULL OR ends_at > now())
      AND (min_subtotal_cents IS NULL OR min_subtotal_cents <= _subtotal)
      AND (max_uses IS NULL OR COALESCE(used_count, 0) < max_uses);
    IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCE_PROMO_NO_LONGER_ELIGIBLE'; END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_quote->'order_discounts') d WHERE d->>'source' = 'welcome') THEN
    IF _order.user_id IS NULL THEN RAISE EXCEPTION 'COMMERCE_WELCOME_AUTH_REQUIRED'; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(_order.user_id::text, 110006));
    PERFORM public.assert_commerce_free_reward_v1(_order.user_id,_quote);
    IF EXISTS (SELECT 1 FROM public.commerce_welcome_blocking_orders_v1 WHERE user_id = _order.user_id AND id <> _order_id) THEN
      RAISE EXCEPTION 'COMMERCE_WELCOME_ALREADY_USED';
    END IF;
    IF EXISTS (SELECT 1 FROM public.commerce_welcome_claims WHERE user_id=_order.user_id) THEN RAISE EXCEPTION 'COMMERCE_WELCOME_ALREADY_USED'; END IF;
    INSERT INTO public.commerce_welcome_claims(user_id, order_id) VALUES (_order.user_id, _order_id);
  END IF;

  IF _quote ? 'free_reward' AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(_quote->'order_discounts') d WHERE d->>'source'='welcome') THEN RAISE EXCEPTION 'COMMERCE_FREE_REWARD_UNAVAILABLE'; END IF;
  -- Reserve from this quote, not a second read of mutable product flags. The
  -- order lock and transaction also cover promotion/welcome claims above.
  PERFORM public.reserve_commerce_quote_stock(_order_id, _quote);
  UPDATE public.orders SET commerce_quote = _quote, subtotal_cents = _subtotal::int,
    shipping_cents = (_shipping - _shipping_discount)::int, total_cents = _total::int,
    member_tier_snapshot = _quote->'membership_snapshot'->>'tier',
    member_discount_cents = COALESCE((SELECT SUM((d->>'amount_cents')::int) FROM jsonb_array_elements(_quote->'order_discounts') d WHERE d->>'source'='member'), 0),
    signup_discount_cents = COALESCE((SELECT SUM((d->>'amount_cents')::int) FROM jsonb_array_elements(_quote->'order_discounts') d WHERE d->>'source'='welcome'), 0),
    volume_discount_cents = COALESCE((SELECT SUM((d->>'amount_cents')::int) FROM jsonb_array_elements(_quote->'product_discounts') d WHERE d->>'source'='volume'), 0),
    bundle_discount_cents = COALESCE((SELECT SUM((d->>'amount_cents')::int) FROM jsonb_array_elements(_quote->'product_discounts') d WHERE d->>'source'='bundle'), 0),
    signup_discount_pct = CASE WHEN _quote ? 'free_reward' THEN (_quote->'free_reward'->>'percent')::int WHEN EXISTS(SELECT 1 FROM jsonb_array_elements(_quote->'order_discounts') d WHERE d->>'source'='welcome') THEN 10 ELSE 0 END,
    discount_code_id = _promo_id, reward_code = _quote->'promotion'->>'code',
    updated_at = now()
  WHERE id = _order_id;
  RETURN _quote;
END $$;
REVOKE ALL ON FUNCTION public.finalize_commerce_quote(uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_commerce_quote(uuid,jsonb) TO service_role;
create or replace function public.finalize_personalized_commerce_quote(_order_id uuid, _quote jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  _order public.orders%rowtype;
  _actual jsonb;
  _expected jsonb;
  _subtotal bigint;
  _eligible bigint;
  _product_discount bigint;
  _order_discount bigint;
  _shipping bigint;
  _shipping_discount bigint;
  _tax bigint;
  _total bigint;
  _promo_id uuid;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'COMMERCE_QUOTE_SERVER_ONLY'; end if;
  select * into _order from public.orders where id = _order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if _order.commerce_quote is not null then
    if _order.commerce_quote <> _quote then raise exception 'COMMERCE_QUOTE_IMMUTABLE'; end if;
    return _order.commerce_quote;
  end if;
  if _order.status <> 'pending' or _order.reservation_released or
     _order.reservation_expires_at is not null then
    raise exception 'COMMERCE_ORDER_NOT_PAYABLE';
  end if;
  if _quote->>'quote_version' is distinct from '2026-09-27.2' or
     coalesce(_quote->>'quote_hash', '') !~ '^[a-f0-9]{64}$' or
     jsonb_typeof(_quote->'lines') is distinct from 'array' or
     jsonb_array_length(_quote->'lines') not between 1 and 100 or
     jsonb_typeof(_quote->'order_discounts') is distinct from 'array' or
     jsonb_array_length(_quote->'order_discounts') > 1 or
     jsonb_typeof(_quote->'product_discounts') is distinct from 'array' or
     jsonb_typeof(_quote->'shipping_discounts') is distinct from 'array' or
     _quote->>'currency' is distinct from _order.currency then
    raise exception 'COMMERCE_QUOTE_INVALID';
  end if;
  if not exists (select 1 from jsonb_array_elements(_quote->'lines') line
       where line->'customization' is not null) or
     exists (select 1 from jsonb_array_elements(_quote->'lines') line
       group by line->>'variant_id', coalesce(line->>'line_key', '') having count(*) > 1) or
     exists (select 1 from jsonb_array_elements(_quote->'lines') line where
       coalesce((line->>'quantity')::int, 0) not between 1 and 100 or
       coalesce((line->>'unit_price_cents')::bigint, -1) < 0 or
       coalesce(line->>'inventory_policy', '') not in ('stock', 'preorder', 'digital') or
       (line->>'base_line_cents')::bigint is distinct from
         (line->>'quantity')::bigint * (line->>'unit_price_cents')::bigint or
       coalesce((line->>'product_discount_cents')::bigint, -1) < 0 or
       coalesce((line->>'eligible_line_cents')::bigint, -1) < 0 or
       (line->>'eligible_line_cents')::bigint is distinct from
         (line->>'base_line_cents')::bigint - (line->>'product_discount_cents')::bigint or
       ((line->'customization' is null) is distinct from (coalesce(line->>'line_key', '') = '')) or
       (line->'customization' is not null and
         (coalesce(line->>'line_key', '') !~ '^[a-f0-9]{64}$' or
          line->'customization'->>'schema_version' is distinct from '1' or
          line->'customization'->>'restock_policy' is distinct from 'blank_only_v1')) or
       line->>'inventory_policy' is distinct from case
         when line->>'product_kind' = 'power_up' then 'digital'
         when line->>'product_kind' = 'physical' and (line->>'preorder')::boolean then 'preorder'
         when line->>'product_kind' = 'physical' and not (line->>'preorder')::boolean then 'stock'
         else null end) or
     exists (select 1 from jsonb_array_elements(
       (_quote->'product_discounts') || (_quote->'order_discounts') || (_quote->'shipping_discounts')) d
       where coalesce((d->>'amount_cents')::bigint, -1) < 0) then
    raise exception 'COMMERCE_QUOTE_INVALID';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'variant_id', oi.variant_id, 'line_key', oi.line_key, 'quantity', oi.quantity,
      'unit_price_cents', oi.unit_price_cents, 'customization', oi.customer_input_snapshot)
      order by oi.variant_id, oi.line_key), '[]'::jsonb)
    into _actual from public.order_items oi where oi.order_id = _order_id;
  select coalesce(jsonb_agg(jsonb_build_object(
      'variant_id', (line->>'variant_id')::uuid,
      'line_key', coalesce(line->>'line_key', ''),
      'quantity', (line->>'quantity')::int,
      'unit_price_cents', (line->>'unit_price_cents')::int,
      'customization', line->'customization')
      order by (line->>'variant_id')::uuid, coalesce(line->>'line_key', '')), '[]'::jsonb)
    into _expected from jsonb_array_elements(_quote->'lines') line;
  if _actual <> _expected then raise exception 'COMMERCE_QUOTE_ITEMS_CHANGED'; end if;
  if exists (select 1 from jsonb_array_elements(_quote->'lines') line
    left join public.product_variants v on v.id = (line->>'variant_id')::uuid
    where v.id is null or v.product_id is distinct from (line->>'product_id')::uuid) then
    raise exception 'COMMERCE_QUOTE_PRODUCT_MISMATCH';
  end if;

  _subtotal := (_quote->>'base_subtotal_cents')::bigint;
  _eligible := (_quote->>'eligible_order_subtotal_cents')::bigint;
  _shipping := (_quote->>'shipping_cents')::bigint;
  _shipping_discount := (_quote->>'shipping_discount_cents')::bigint;
  _tax := (_quote->>'tax_cents')::bigint;
  _total := (_quote->>'grand_total_cents')::bigint;
  select coalesce(sum((d->>'amount_cents')::bigint), 0) into _product_discount
    from jsonb_array_elements(_quote->'product_discounts') d;
  select coalesce(sum((d->>'amount_cents')::bigint), 0) into _order_discount
    from jsonb_array_elements(_quote->'order_discounts') d;
  if _subtotal is null or _eligible is null or _shipping is null or
     _shipping_discount is null or _tax is null or _total is null or
     least(_subtotal, _eligible, _shipping, _shipping_discount, _tax, _total,
       _product_discount, _order_discount) < 0 or
     greatest(_subtotal, _eligible, _shipping, _shipping_discount, _tax, _total) > 2147483647 or
     _eligible <> _subtotal - _product_discount or _shipping_discount > _shipping or
     _product_discount <> (select sum((line->>'product_discount_cents')::bigint)
       from jsonb_array_elements(_quote->'lines') line) or
     _order_discount > _eligible or
     _total <> _eligible - _order_discount + _shipping - _shipping_discount + _tax or
     (_quote->>'payable_shipping_cents')::bigint is distinct from _shipping - _shipping_discount or
     (_quote->>'merchandise_total_cents')::bigint is distinct from _eligible - _order_discount or
     _shipping_discount <> (select coalesce(sum((d->>'amount_cents')::bigint), 0)
       from jsonb_array_elements(_quote->'shipping_discounts') d) or
     _subtotal <> (select coalesce(sum(quantity::bigint * unit_price_cents), 0)
       from public.order_items where order_id = _order_id) then
    raise exception 'COMMERCE_QUOTE_MONEY_MISMATCH';
  end if;

  _promo_id := (_quote->'promotion'->>'discount_code_id')::uuid;
  if _promo_id is not null then
    update public.discount_codes set used_count = coalesce(used_count, 0) + 1
      where id = _promo_id and status = 'published'
      and upper(code) = upper(_quote->'promotion'->>'code')
      and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now())
      and (min_subtotal_cents is null or min_subtotal_cents <= _subtotal)
      and (max_uses is null or coalesce(used_count, 0) < max_uses);
    if not found then raise exception 'COMMERCE_PROMO_NO_LONGER_ELIGIBLE'; end if;
  end if;

  if exists (select 1 from jsonb_array_elements(_quote->'order_discounts') d
      where d->>'source' = 'welcome') then
    if _order.user_id is null then raise exception 'COMMERCE_WELCOME_AUTH_REQUIRED'; end if;
    perform pg_advisory_xact_lock(hashtextextended(_order.user_id::text, 110006));
    perform public.assert_commerce_free_reward_v1(_order.user_id,_quote);
    if exists (SELECT 1 FROM public.commerce_welcome_blocking_orders_v1 WHERE user_id = _order.user_id AND id <> _order_id) then
      raise exception 'COMMERCE_WELCOME_ALREADY_USED';
    end if;
    IF EXISTS (SELECT 1 FROM public.commerce_welcome_claims WHERE user_id=_order.user_id) THEN RAISE EXCEPTION 'COMMERCE_WELCOME_ALREADY_USED'; END IF;
    insert into public.commerce_welcome_claims(user_id, order_id)
      values (_order.user_id, _order_id);
  end if;

  IF _quote ? 'free_reward' AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(_quote->'order_discounts') d WHERE d->>'source'='welcome') THEN RAISE EXCEPTION 'COMMERCE_FREE_REWARD_UNAVAILABLE'; END IF;
  perform public.reserve_commerce_quote_stock(_order_id, _quote);
  update public.orders set commerce_quote = _quote, subtotal_cents = _subtotal::int,
    shipping_cents = (_shipping - _shipping_discount)::int, total_cents = _total::int,
    member_tier_snapshot = _quote->'membership_snapshot'->>'tier',
    member_discount_cents = coalesce((select sum((d->>'amount_cents')::int)
      from jsonb_array_elements(_quote->'order_discounts') d where d->>'source'='member'), 0),
    signup_discount_cents = coalesce((select sum((d->>'amount_cents')::int)
      from jsonb_array_elements(_quote->'order_discounts') d where d->>'source'='welcome'), 0),
    volume_discount_cents = coalesce((select sum((d->>'amount_cents')::int)
      from jsonb_array_elements(_quote->'product_discounts') d where d->>'source'='volume'), 0),
    bundle_discount_cents = coalesce((select sum((d->>'amount_cents')::int)
      from jsonb_array_elements(_quote->'product_discounts') d where d->>'source'='bundle'), 0),
    signup_discount_pct = CASE WHEN _quote ? 'free_reward' THEN (_quote->'free_reward'->>'percent')::int WHEN EXISTS(SELECT 1 FROM jsonb_array_elements(_quote->'order_discounts') d WHERE d->>'source'='welcome') THEN 10 ELSE 0 END,
    discount_code_id = _promo_id, reward_code = _quote->'promotion'->>'code',
    updated_at = now()
    where id = _order_id;
  return _quote;
end;
$$;
REVOKE ALL ON FUNCTION public.finalize_personalized_commerce_quote(uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_personalized_commerce_quote(uuid,jsonb) TO service_role;

-- Keep the R102 compatibility read surface consistent with the canonical view.
CREATE OR REPLACE VIEW public.store_sandbox_welcome_blocking_orders_v1 WITH (security_invoker=true) AS
 SELECT id,user_id FROM public.commerce_welcome_blocking_orders_v1;
REVOKE ALL ON public.store_sandbox_welcome_blocking_orders_v1 FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.store_sandbox_welcome_blocking_orders_v1 TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;

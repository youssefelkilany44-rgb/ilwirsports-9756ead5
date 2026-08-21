-- ============================================================================
-- 🔴 P0 HOTFIX — run this NOW in Supabase → SQL editor → Run
-- ============================================================================
-- Symptom (live): checkout fails with
--   invalid input value for enum order_status: "expired"
--
-- Cause: orders_release_reservation() (from 20260821140000_stock_reservation.sql)
-- compared the order_status ENUM against the literal 'expired'. 'expired' is a
-- membership_status value, NOT an order_status — Postgres tries to cast it to the
-- enum and throws on EVERY orders UPDATE, so reserve_order_stock() (which updates
-- orders) crashes every order creation.
--
-- Fix: compare NEW.status::text (no enum cast) and drop the non-existent literal.
-- Safe, idempotent, additive — only replaces one function body. No data change.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.orders_release_reservation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
declare
  r record;
begin
  if NEW.status::text IN ('failed','cancelled','abandoned')
     AND OLD.status IS DISTINCT FROM NEW.status
     AND NOT COALESCE(OLD.reservation_released, false) then
    for r in
      select oi.variant_id, oi.quantity, coalesce(p.preorder, false) as preorder
      from public.order_items oi
      join public.product_variants pv on pv.id = oi.variant_id
      join public.products p on p.id = pv.product_id
      where oi.order_id = NEW.id
    loop
      if r.preorder then
        continue;
      end if;
      update public.product_variants
         set reserved = greatest(reserved - r.quantity, 0)
       where id = r.variant_id;
    end loop;
    NEW.reservation_released := true;
  end if;
  return NEW;
end;
$$;

-- Verify: this should now succeed without the enum error.
--   UPDATE public.orders SET updated_at = now() WHERE id = (SELECT id FROM public.orders LIMIT 1);

-- ============================================================================
-- Opt-in restock on refund / cancel — industry-standard (Shopify "Restock",
-- WooCommerce "Restock refunded items", Magento "Return to Stock").
--
-- Deliberate design: restock is EXPLICIT, never automatic. The reservation spec
-- chose "sale stands, no phantom restock" on a paid order, because refunded goods
-- may have shipped, be damaged, or never physically return. This migration adds
-- the CAPABILITY (an admin, at refund/cancel time, may choose to return the units
-- to sellable stock) without changing the automatic behavior — the release
-- triggers and the paid decrement are untouched, so the existing "no phantom
-- restock" test still holds when the admin does NOT opt in.
--
-- Additive + idempotent + latched (orders.stock_restored) so a double call can
-- never double-restock. Non-preorder lines only (preorder stock is oversell-
-- semantic and not reservation-managed, matching reserve/release).
-- ============================================================================

alter table public.orders
  add column if not exists stock_restored boolean not null default false;

-- Explicit restock: increment sellable stock for every non-preorder line of an
-- order, ONCE. Returns the number of lines restocked (0 if already restored).
-- SECURITY DEFINER so it can write product_variants under the caller's staff
-- action; the server gates who may call it (admin / store_manager).
create or replace function public.restock_order_items(_order_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  _restored int := 0;
  _already boolean;
begin
  select coalesce(stock_restored, false) into _already
    from public.orders where id = _order_id;
  if _already is null then
    raise exception 'ORDER_NOT_FOUND';
  end if;
  -- Idempotency latch: never restock the same order twice.
  if _already then
    return 0;
  end if;

  for r in
    select oi.variant_id, oi.quantity, coalesce(p.preorder, false) as preorder
      from public.order_items oi
      join public.product_variants pv on pv.id = oi.variant_id
      join public.products p on p.id = pv.product_id
     where oi.order_id = _order_id
  loop
    if r.preorder then
      continue;
    end if;
    update public.product_variants
       set stock = stock + r.quantity
     where id = r.variant_id;
    _restored := _restored + 1;
  end loop;

  update public.orders set stock_restored = true where id = _order_id;
  return _restored;
end;
$$;

revoke all on function public.restock_order_items(uuid) from public;
grant execute on function public.restock_order_items(uuid) to authenticated;
grant execute on function public.restock_order_items(uuid) to service_role;

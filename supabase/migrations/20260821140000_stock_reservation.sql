-- ============================================================================
-- Stock Reservation — close the oversell TOCTOU (specs/store-inventory-reservation)
--
-- Model: available(variant) = stock - reserved.
--   reserved   : held by a pending order (atomic guarded UPDATE at order creation)
--   consumed   : on pending->paid, stock-=q AND reserved-=q (rides existing trigger)
--   released   : on failed/cancelled/abandoned/expired, reserved-=q (new trigger)
--   TTL        : orders.reservation_expires_at; pg_cron sweeps expired 'pending'
--
-- Preserves the verified HitPay webhook (NOT edited), the pricing trigger, and the
-- order state machine. Purely additive; reverts cleanly to today's behavior when
-- reserved = 0. Idempotent throughout.
-- ============================================================================

-- 1) Columns -----------------------------------------------------------------
alter table public.product_variants
  add column if not exists reserved integer not null default 0 check (reserved >= 0);

alter table public.orders
  add column if not exists reservation_expires_at timestamptz;
alter table public.orders
  add column if not exists reservation_released boolean not null default false;

-- Sweeper efficiency: only pending orders carry a live hold.
create index if not exists idx_orders_pending_reservation_expiry
  on public.orders (reservation_expires_at)
  where status = 'pending';

-- 2) Atomic reservation RPC --------------------------------------------------
-- One guarded UPDATE per line: the WHERE (stock-reserved)>=qty predicate is
-- evaluated under the row lock the UPDATE takes, so two racers cannot both
-- reserve the last unit. Any line that cannot satisfy the predicate RAISEs,
-- rolling back every reservation made in this call (single implicit tx).
-- Preorder lines are intentionally not reserved (oversell allowed for preorder).
-- Idempotent: a second call for the same order (retry) is a no-op once the
-- reservation window is set.
create or replace function public.reserve_order_stock(_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  _uid uuid := auth.uid();
  _owner uuid;
  _already timestamptz;
begin
  select user_id, reservation_expires_at into _owner, _already
  from public.orders where id = _order_id;

  if _owner is null then
    raise exception 'ORDER_NOT_FOUND';
  end if;
  -- Authenticated callers may only reserve their own order; service_role
  -- (auth.uid() null) is trusted (tests / server context).
  if _uid is not null and _owner <> _uid then
    raise exception 'NOT_ORDER_OWNER';
  end if;
  -- Idempotent retry guard: never double-reserve the same order.
  if _already is not null then
    return;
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
       set reserved = reserved + r.quantity
     where id = r.variant_id
       and (stock - reserved) >= r.quantity;
    if not found then
      raise exception 'INSUFFICIENT_STOCK:%', r.variant_id using errcode = 'check_violation';
    end if;
  end loop;

  update public.orders
     set reservation_expires_at = now() + interval '30 minutes'
   where id = _order_id;
end;
$$;

revoke all on function public.reserve_order_stock(uuid) from public;
grant execute on function public.reserve_order_stock(uuid) to authenticated;
grant execute on function public.reserve_order_stock(uuid) to service_role;

-- 3) Consume on paid — EXTEND the existing decrement trigger -----------------
-- Same idempotency guard (OLD.status distinct) and negative clamp as before;
-- additionally releases the hold (reserved-=q) and latches reservation_released
-- so a later terminal transition can't double-give-back the same units.
create or replace function public.orders_decrement_stock_on_paid()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_new_stock integer;
begin
  if NEW.status = 'paid' AND (OLD.status IS DISTINCT FROM 'paid') then
    for r in
      select oi.variant_id, oi.quantity, pv.stock
      from public.order_items oi
      join public.product_variants pv ON pv.id = oi.variant_id
      where oi.order_id = NEW.id
    loop
      v_new_stock := r.stock - r.quantity;
      if v_new_stock < 0 then
        insert into public.store_audit_log (actor, action, entity, entity_id, before, after)
        values (
          NEW.user_id,
          'stock_clamp_negative',
          'product_variant',
          r.variant_id,
          jsonb_build_object('stock', r.stock, 'requested_qty', r.quantity, 'order_id', NEW.id),
          jsonb_build_object('stock', 0)
        );
        v_new_stock := 0;
      end if;
      update public.product_variants
         set stock = v_new_stock,
             reserved = greatest(reserved - r.quantity, 0)
       where id = r.variant_id;
    end loop;
    -- Sale committed: the hold is now consumed, never released back.
    NEW.reservation_released := true;
  end if;
  return NEW;
end;
$$;

-- 4) Release on terminal-non-paid — new BEFORE UPDATE trigger ----------------
-- Fires on the first transition into failed/cancelled/abandoned from a
-- non-released state. Sets NEW.reservation_released := true (BEFORE trigger, no
-- recursive UPDATE), so a double transition can never release twice.
-- NOTE: compare NEW.status::text (not the enum) so unknown literals never force
-- an enum cast — 'expired' is NOT an order_status value and casting it crashes
-- every orders UPDATE (invalid input value for enum order_status: "expired").
create or replace function public.orders_release_reservation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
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

drop trigger if exists trg_orders_release_reservation on public.orders;
create trigger trg_orders_release_reservation
before update on public.orders
for each row execute function public.orders_release_reservation();

-- 5) TTL sweeper — flip expired 'pending' to 'abandoned' (release trigger does
-- the give-back). Only 'pending' expires; 'pending_review' = human reviewing an
-- uploaded receipt and must keep its hold.
create or replace function public.release_expired_reservations()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.orders
     set status = 'abandoned'
   where status = 'pending'
     and reservation_expires_at is not null
     and reservation_expires_at < now();
end;
$$;

revoke all on function public.release_expired_reservations() from public;
grant execute on function public.release_expired_reservations() to service_role;

-- Schedule every 5 minutes (idempotent; tolerate environments without pg_cron).
do $$
begin
  perform cron.unschedule('release_expired_reservations');
exception when others then null;
end $$;

do $$
begin
  perform cron.schedule(
    'release_expired_reservations',
    '*/5 * * * *',
    $cron$SELECT public.release_expired_reservations();$cron$
  );
exception when others then
  raise notice 'pg_cron not available — schedule release_expired_reservations manually';
end $$;

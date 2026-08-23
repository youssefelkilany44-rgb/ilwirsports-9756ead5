-- ============================================================================
-- Atomic discount-code redemption — close the over-redeem TOCTOU
--
-- Problem (pre-fix): createOrderFromCart re-read used_count/max_uses and did a
-- read-modify-write UPDATE. Two concurrent checkouts on a code at used_count =
-- max-1 both read the same value, both pass the `< max_uses` check, and both
-- write max → the cap is exceeded and BOTH orders keep the discount. It also
-- incremented at PENDING creation, so abandoned/expired carts permanently
-- burned uses.
--
-- Model (mirrors the proven stock reservation in 20260821140000):
--   redeem  : atomic guarded UPDATE at order creation (one guarded UPDATE, so
--             two racers can never both claim the last slot).
--   release : on the order transitioning into a NON-paid terminal state
--             (failed/cancelled/abandoned) from a non-completed status, give the
--             use back. Latched via orders.discount_released so a double
--             transition can never release twice.
--   keep    : a paid/shipped/delivered order KEEPS the redemption (a refund of a
--             completed order is a separate owner policy, like restock-on-refund).
--
-- Purely additive + idempotent. Reverts cleanly to prior behavior when no code
-- is attached (discount_code_id IS NULL).
-- ============================================================================

-- 1) Columns -----------------------------------------------------------------
alter table public.orders
  add column if not exists discount_code_id uuid;
alter table public.orders
  add column if not exists discount_released boolean not null default false;

-- 2) Atomic redeem RPC -------------------------------------------------------
-- Single guarded UPDATE: the (max_uses IS NULL OR used_count < max_uses)
-- predicate is evaluated under the row lock the UPDATE takes, so two racers
-- cannot both claim the last slot. Returns true when a slot was claimed, false
-- when the cap is already reached (caller must then refuse the discount).
create or replace function public.redeem_discount_code(_code_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.discount_codes
     set used_count = coalesce(used_count, 0) + 1
   where id = _code_id
     and (max_uses is null or coalesce(used_count, 0) < max_uses);
  return found;
end;
$$;

revoke all on function public.redeem_discount_code(uuid) from public;
grant execute on function public.redeem_discount_code(uuid) to authenticated;
grant execute on function public.redeem_discount_code(uuid) to service_role;

-- 3) Release RPC -------------------------------------------------------------
-- Give a use back, clamped at zero. Idempotency is enforced by the caller
-- (the trigger latch), never by this function.
create or replace function public.release_discount_code(_code_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.discount_codes
     set used_count = greatest(coalesce(used_count, 0) - 1, 0)
   where id = _code_id;
end;
$$;

revoke all on function public.release_discount_code(uuid) from public;
grant execute on function public.release_discount_code(uuid) to authenticated;
grant execute on function public.release_discount_code(uuid) to service_role;

-- 4) Release-on-terminal-non-paid trigger ------------------------------------
-- BEFORE UPDATE so NEW.discount_released can be set without a recursive UPDATE.
-- Compare ::text (never the enum) so unknown literals never force an enum cast.
-- Only releases when the order never completed — a paid/shipped/delivered order
-- keeps its redemption (refund give-back is a separate owner decision).
create or replace function public.orders_release_discount()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if NEW.status::text in ('failed','cancelled','abandoned')
     and OLD.status is distinct from NEW.status
     and coalesce(OLD.status::text,'') not in ('paid','shipped','delivered','refunded')
     and NEW.discount_code_id is not null
     and not coalesce(OLD.discount_released, false) then
    perform public.release_discount_code(NEW.discount_code_id);
    NEW.discount_released := true;
  end if;
  return NEW;
end;
$$;

drop trigger if exists trg_orders_release_discount on public.orders;
create trigger trg_orders_release_discount
before update on public.orders
for each row execute function public.orders_release_discount();

begin;

alter table public.cart_items
  add column if not exists line_key text not null default '',
  add column if not exists customer_input_snapshot jsonb;
alter table public.order_items
  add column if not exists line_key text not null default '',
  add column if not exists customer_input_snapshot jsonb;

alter table public.cart_items drop constraint if exists cart_items_cart_id_variant_id_key;
create unique index if not exists cart_items_variant_line_uidx
  on public.cart_items (cart_id, variant_id, line_key);

alter table public.cart_items
  add constraint cart_items_input_line_pair_check check (
    (line_key = '' and customer_input_snapshot is null) or
    (line_key ~ '^[a-f0-9]{64}$' and customer_input_snapshot is not null)
  );
alter table public.order_items
  add constraint order_items_input_line_pair_check check (
    (line_key = '' and customer_input_snapshot is null) or
    (line_key ~ '^[a-f0-9]{64}$' and customer_input_snapshot is not null)
  );

-- A line hash is an identity, not validation: a caller can hash arbitrary text.
-- Validate the canonical values independently for direct PostgREST cart writes.
create or replace function public.store_inputs_match_config(_config jsonb, _values jsonb)
returns boolean language plpgsql immutable set search_path = public, pg_temp as $$
declare
  _field jsonb;
  _id text;
  _value text;
  _remaining jsonb := _values;
  _active boolean;
begin
  if jsonb_typeof(_config->'fields') is distinct from 'array' or
     jsonb_typeof(_values) is distinct from 'object' then return false; end if;
  for _field in select value from jsonb_array_elements(_config->'fields')
    order by (value->>'order')::integer
  loop
    _id := _field->>'id';
    if _field->'when' is null then
      _active := true;
    else
      select exists (select 1 from jsonb_array_elements_text(_field->'when'->'values') allowed
        where allowed.value = _values->>(_field->'when'->>'fieldId')) into _active;
    end if;
    if not _active then
      if _values ? _id then return false; end if;
      continue;
    end if;
    if not _values ? _id then
      if (_field->>'required')::boolean then return false; end if;
      continue;
    end if;
    if jsonb_typeof(_values->_id) is distinct from 'string' then return false; end if;
    _value := _values->>_id;
    if _value = '' then return false; end if;
    if _field->>'type' = 'choice' then
      if not exists (select 1 from jsonb_array_elements(_field->'options') option
        where option.value->>'id' = _value) then return false; end if;
    elsif _field->>'type' = 'text' then
      if _value <> btrim(_value) or
         length(_value) not between (_field->>'minLength')::integer and
           (_field->>'maxLength')::integer or
         (_field->>'normalize' = 'uppercase' and _value <> upper(_value)) then
        return false;
      end if;
      if _field->>'characterSet' = 'ascii_print_name' then
        if _value !~ '^[A-Z ''-]+$' or _value !~ '[A-Z]' then return false; end if;
      elsif _field->>'characterSet' = 'ascii_printable' then
        if _value !~ '^[ -~]+$' or _value ~ '[<>]' then return false; end if;
      else return false;
      end if;
    elsif _field->>'type' = 'digit_text' then
      if _value !~ '^[0-9]+$' or length(_value) > (_field->>'maxLength')::integer or
         _value::integer not between (_field->>'minValue')::integer and
           (_field->>'maxValue')::integer then return false; end if;
    else return false;
    end if;
    _remaining := _remaining - _id;
  end loop;
  return _remaining = '{}'::jsonb;
end;
$$;
revoke all on function public.store_inputs_match_config(jsonb, jsonb)
  from public, anon, authenticated;

create or replace function public.guard_store_cart_line()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  _product public.products%rowtype;
  _variant public.product_variants%rowtype;
  _other_quantity integer;
  _identity text;
  _expected_key text;
begin
  -- Serialize all edits to one cart before checking aggregate SKU demand.
  perform 1 from public.carts where id = new.cart_id for update;
  if not found then raise exception 'CART_NOT_FOUND'; end if;
  select * into _variant from public.product_variants where id = new.variant_id;
  if not found then raise exception 'CART_VARIANT_UNAVAILABLE'; end if;
  select * into _product from public.products where id = _variant.product_id for share;
  if not found or not _product.is_active or _product.status <> 'published' or
     _product.archived_at is not null or _product.draft_of is not null or
     (not _product.catalog_visible and _product.product_kind <> 'power_up') then
    raise exception 'CART_PRODUCT_UNAVAILABLE';
  end if;

  if _product.customer_input_schema is not null and
     _product.customer_input_schema->>'enabled' = 'true' then
    if new.customer_input_snapshot is null or new.line_key = '' or
       new.customer_input_snapshot->>'config_revision' is distinct from
         _product.customer_input_schema->>'revision' or
       new.customer_input_snapshot->>'schema_version' is distinct from '1' or
       jsonb_typeof(new.customer_input_snapshot->'values') is distinct from 'object' then
      raise exception 'CART_INPUTS_REQUIRED_OR_STALE';
    end if;
    if exists (select 1 from jsonb_each(new.customer_input_snapshot->'values') pair
      where jsonb_typeof(pair.value) <> 'string') then
      raise exception 'CART_INPUTS_INVALID';
    end if;
    if not public.store_inputs_match_config(_product.customer_input_schema,
        new.customer_input_snapshot->'values') then
      raise exception 'CART_INPUTS_INVALID';
    end if;
    -- jsonb_each_text returns decoded text, not JSON-escaped representation.
    select coalesce(string_agg(pair.key || '=' || pair.value, E'\n' order by pair.key collate "C"), '')
      into _identity
    from jsonb_each_text(new.customer_input_snapshot->'values') pair;
    _expected_key := encode(extensions.digest(
      new.variant_id::text || E'\n' || (_product.customer_input_schema->>'revision') || E'\n' || _identity,
      'sha256'), 'hex');
    if new.line_key is distinct from _expected_key then
      raise exception 'CART_INPUT_IDENTITY_MISMATCH';
    end if;
  elsif new.customer_input_snapshot is not null or new.line_key <> '' then
    raise exception 'CART_INPUTS_NOT_AVAILABLE';
  elsif _product.slug = 'ilwir-obsidian-energy' and
        _product.customer_input_schema is not null then
    raise exception 'CART_INPUTS_PAUSED';
  end if;

  if _product.product_kind = 'physical' and not coalesce(_product.preorder, false) then
    select coalesce(sum(quantity), 0)::int into _other_quantity
    from public.cart_items where cart_id = new.cart_id and variant_id = new.variant_id
      and id is distinct from new.id;
    if _variant.stock - _variant.reserved < _other_quantity + new.quantity then
      raise exception 'CART_INSUFFICIENT_STOCK';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_store_cart_line on public.cart_items;
create trigger guard_store_cart_line before insert or update on public.cart_items
  for each row execute function public.guard_store_cart_line();
revoke all on function public.guard_store_cart_line() from public, anon, authenticated;

create or replace function public.add_store_cart_line(
  _cart_id uuid, _user_id uuid, _variant_id uuid, _quantity integer,
  _line_key text, _snapshot jsonb
)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare _id uuid;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'SERVER_ONLY'; end if;
  if _quantity not between 1 and 20 or _line_key is null then raise exception 'CART_INVALID_QUANTITY'; end if;
  perform 1 from public.carts where id = _cart_id and user_id = _user_id for update;
  if not found then raise exception 'CART_OWNERSHIP_MISMATCH'; end if;
  insert into public.cart_items (cart_id, variant_id, quantity, line_key, customer_input_snapshot)
    values (_cart_id, _variant_id, _quantity, _line_key, _snapshot)
    on conflict (cart_id, variant_id, line_key) do update
      set quantity = public.cart_items.quantity + excluded.quantity
    returning id into _id;
  return _id;
end;
$$;
revoke all on function public.add_store_cart_line(uuid, uuid, uuid, integer, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.add_store_cart_line(uuid, uuid, uuid, integer, text, jsonb)
  to service_role;

create or replace function public.guard_store_order_line_configuration()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare _config jsonb; _slug text; _identity text; _expected_key text;
begin
  select p.customer_input_schema, p.slug into _config, _slug
  from public.product_variants v join public.products p on p.id = v.product_id
  where v.id = new.variant_id for share of p;
  if not found then raise exception 'ORDER_VARIANT_UNAVAILABLE'; end if;
  if _config is not null and _config->>'enabled' = 'true' then
    if new.customer_input_snapshot is null or new.line_key = '' or
       new.customer_input_snapshot->>'config_revision' is distinct from _config->>'revision' or
       new.customer_input_snapshot->>'schema_version' is distinct from '1' or
       jsonb_typeof(new.customer_input_snapshot->'values') is distinct from 'object' then
      raise exception 'ORDER_INPUTS_REQUIRED_OR_STALE';
    end if;
    if exists (select 1 from jsonb_each(new.customer_input_snapshot->'values') pair
      where jsonb_typeof(pair.value) <> 'string') then
      raise exception 'ORDER_INPUTS_INVALID';
    end if;
    if not public.store_inputs_match_config(_config,
        new.customer_input_snapshot->'values') then
      raise exception 'ORDER_INPUTS_INVALID';
    end if;
    select coalesce(string_agg(pair.key || '=' || pair.value, E'\n' order by pair.key collate "C"), '')
      into _identity
    from jsonb_each_text(new.customer_input_snapshot->'values') pair;
    _expected_key := encode(extensions.digest(
      new.variant_id::text || E'\n' || (_config->>'revision') || E'\n' || _identity,
      'sha256'), 'hex');
    if new.line_key is distinct from _expected_key then
      raise exception 'ORDER_INPUT_IDENTITY_MISMATCH';
    end if;
  elsif new.customer_input_snapshot is not null or new.line_key <> '' then
    raise exception 'ORDER_INPUTS_NOT_AVAILABLE';
  elsif _slug = 'ilwir-obsidian-energy' and _config is not null then
    raise exception 'ORDER_INPUTS_PAUSED';
  end if;
  return new;
end;
$$;
drop trigger if exists guard_store_order_line_configuration on public.order_items;
create trigger guard_store_order_line_configuration
  before insert or update on public.order_items for each row
  execute function public.guard_store_order_line_configuration();
revoke all on function public.guard_store_order_line_configuration()
  from public, anon, authenticated;

-- Old browser bundles may still submit variant-only v1 drafts. A required
-- configuration going live must prevent those drafts becoming payable, while
-- already-frozen legacy quotes remain immutable and payable.
create or replace function public.guard_store_quote_activation()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare _product_id uuid; _config jsonb; _slug text;
begin
  if old.commerce_quote is not null or new.commerce_quote is null then return new; end if;
  for _product_id in
    select distinct v.product_id from public.order_items oi
    join public.product_variants v on v.id = oi.variant_id
    where oi.order_id = new.id order by v.product_id
  loop
    select customer_input_schema, slug into _config, _slug
    from public.products where id = _product_id for share;
    if (_config is not null and _config->>'enabled' = 'true') or
       (_slug = 'ilwir-obsidian-energy' and _config is not null) then
      if exists (
        select 1 from public.order_items oi join public.product_variants v on v.id = oi.variant_id
        where oi.order_id = new.id and v.product_id = _product_id and
          (oi.customer_input_snapshot is null or
           oi.customer_input_snapshot->>'config_revision' is distinct from _config->>'revision')
      ) then raise exception 'COMMERCE_INPUTS_CHANGED'; end if;
    end if;
  end loop;
  return new;
end;
$$;
drop trigger if exists guard_store_quote_activation on public.orders;
create trigger guard_store_quote_activation before update of commerce_quote on public.orders
  for each row execute function public.guard_store_quote_activation();
revoke all on function public.guard_store_quote_activation()
  from public, anon, authenticated;

-- v1 remains byte-for-byte in place for already-frozen pending orders. This
-- service-only v2 finalizer matches every configured order item independently;
-- the stock reservation function already sums demand by physical variant.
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
    if exists (select 1 from public.orders where user_id = _order.user_id and id <> _order_id
      and status in ('paid', 'packed', 'shipped', 'delivered', 'refund_requested', 'refunded')) then
      raise exception 'COMMERCE_WELCOME_ALREADY_USED';
    end if;
    insert into public.commerce_welcome_claims(user_id, order_id)
      values (_order.user_id, _order_id);
  end if;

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
    discount_code_id = _promo_id, reward_code = _quote->'promotion'->>'code',
    updated_at = now()
    where id = _order_id;
  return _quote;
end;
$$;
revoke all on function public.finalize_personalized_commerce_quote(uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.finalize_personalized_commerce_quote(uuid, jsonb)
  to service_role;

notify pgrst, 'reload schema';
commit;

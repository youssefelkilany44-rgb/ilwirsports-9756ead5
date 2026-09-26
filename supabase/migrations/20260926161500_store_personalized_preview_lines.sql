-- Preview-only persistence. Depends on D1/D2; no live orders or stock mutations.
begin;
alter table public.preview_cart_items
  add column if not exists line_key text not null default '',
  add column if not exists customer_input_snapshot jsonb;
alter table public.preview_order_items
  add column if not exists line_key text not null default '',
  add column if not exists customer_input_snapshot jsonb;
alter table public.preview_orders add column if not exists commerce_quote jsonb;
create index if not exists preview_cart_line_lookup
  on public.preview_cart_items(cart_id, variant_id, line_key);

-- All mutations now cross staff-authenticated server functions. Existing read
-- policies remain in force; browser clients cannot forge a preview snapshot.
revoke insert, update, delete, truncate on public.preview_carts, public.preview_cart_items, public.preview_orders,
  public.preview_order_items from anon, authenticated;

create or replace function public.ensure_store_preview_cart(_actor uuid)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare _id uuid; _count integer;
begin
  if not exists(select 1 from public.user_roles where user_id = _actor
    and role::text in ('admin','super_admin','store_manager')) then
    raise exception 'PREVIEW_FORBIDDEN';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(_actor::text, 261615));
  select count(*), min(id::text)::uuid into _count, _id
    from public.preview_carts where user_id = _actor;
  if _count > 1 then raise exception 'PREVIEW_DUPLICATE_LEGACY_CARTS'; end if;
  if _id is null then
    insert into public.preview_carts(user_id) values(_actor) returning id into _id;
  end if;
  return _id;
end;
$$;

create or replace function public.mutate_store_preview_cart(
  _actor uuid, _cart uuid, _item uuid, _quantity integer
) returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not exists(select 1 from public.user_roles where user_id = _actor
    and role::text in ('admin','super_admin','store_manager')) then
    raise exception 'PREVIEW_FORBIDDEN';
  end if;
  perform 1 from public.preview_carts where id = _cart and user_id = _actor for update;
  if not found then raise exception 'PREVIEW_CART_NOT_FOUND'; end if;
  if _item is null then
    delete from public.preview_cart_items where cart_id = _cart;
  elsif _quantity is null or _quantity not between 0 and 20 then
    raise exception 'PREVIEW_INVALID_QUANTITY';
  elsif _quantity = 0 then
    delete from public.preview_cart_items where id = _item and cart_id = _cart;
    if not found then raise exception 'PREVIEW_ITEM_NOT_FOUND'; end if;
  else
    update public.preview_cart_items set quantity = _quantity where id = _item and cart_id = _cart;
    if not found then raise exception 'PREVIEW_ITEM_NOT_FOUND'; end if;
  end if;
  return true;
end;
$$;

create or replace function public.add_store_preview_line(
  _actor uuid, _cart uuid, _variant uuid, _quantity integer,
  _line_key text, _snapshot jsonb
) returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare _id uuid; _count integer; _quantity_now integer; _identity text;
begin
  if not exists(select 1 from public.user_roles where user_id = _actor
    and role::text in ('admin','super_admin','store_manager')) then
    raise exception 'PREVIEW_FORBIDDEN';
  end if;
  perform 1 from public.preview_carts where id = _cart and user_id = _actor for update;
  if not found then raise exception 'PREVIEW_CART_NOT_FOUND'; end if;
  if _quantity is null or _quantity not between 1 and 20 then
    raise exception 'PREVIEW_INVALID_QUANTITY';
  end if;
  if _snapshot is null then
    if _line_key is distinct from '' then raise exception 'PREVIEW_INVALID_LINE'; end if;
  else
    if _snapshot->>'schema_version' is distinct from '1' or
       jsonb_typeof(_snapshot->'values') is distinct from 'object' or
       _snapshot->>'config_revision' is null then raise exception 'PREVIEW_INVALID_LINE'; end if;
    select string_agg(key || '=' || value, E'\n' order by key collate "C") into _identity
      from jsonb_each_text(_snapshot->'values');
    if _line_key is distinct from encode(extensions.digest(_variant::text || E'\n' ||
      (_snapshot->>'config_revision') || E'\n' || coalesce(_identity,''), 'sha256'),'hex') then
      raise exception 'PREVIEW_INVALID_LINE';
    end if;
  end if;
  select count(*), min(id::text)::uuid, coalesce(sum(quantity),0)
    into _count, _id, _quantity_now from public.preview_cart_items
    where cart_id = _cart and variant_id = _variant and line_key = _line_key;
  if _count > 1 then raise exception 'PREVIEW_DUPLICATE_LEGACY_LINES'; end if;
  if _quantity_now + _quantity > 20 then raise exception 'PREVIEW_INVALID_QUANTITY'; end if;
  if _id is null then
    insert into public.preview_cart_items(cart_id,variant_id,quantity,line_key,customer_input_snapshot)
      values(_cart,_variant,_quantity,_line_key,_snapshot) returning id into _id;
  else
    update public.preview_cart_items set quantity = quantity + _quantity,
      customer_input_snapshot = _snapshot where id = _id;
  end if;
  return _id;
end;
$$;

create or replace function public.checkout_store_preview_cart(
  _actor uuid, _cart uuid, _expected_rows jsonb, _quote jsonb, _items jsonb, _shipping jsonb
) returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare _actual jsonb; _id uuid; _line jsonb;
begin
  if not exists(select 1 from public.user_roles where user_id = _actor
    and role::text in ('admin','super_admin','store_manager')) then
    raise exception 'PREVIEW_FORBIDDEN';
  end if;
  perform 1 from public.preview_carts where id = _cart and user_id = _actor for update;
  if not found then raise exception 'PREVIEW_CART_NOT_FOUND'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'variant_id',variant_id,
    'quantity',quantity,'line_key',line_key,'customer_input_snapshot',customer_input_snapshot)
    order by id), '[]'::jsonb) into _actual from public.preview_cart_items where cart_id = _cart;
  if _actual = '[]'::jsonb or _actual is distinct from _expected_rows then
    raise exception 'PREVIEW_CART_CHANGED';
  end if;
  if jsonb_typeof(_quote->'lines') is distinct from 'array' or
     jsonb_typeof(_items) is distinct from 'array' or
     jsonb_array_length(_items) <> jsonb_array_length(_quote->'lines') or
     coalesce(_quote->>'quote_hash','') !~ '^[a-f0-9]{64}$' then
    raise exception 'PREVIEW_INVALID_QUOTE';
  end if;
  insert into public.preview_orders(user_id,status,subtotal_cents,shipping_cents,
    discount_cents,total_cents,currency,payment_method,shipping_name,shipping_phone,
    shipping_address,shipping_city,shipping_postcode,shipping_country,notes,commerce_quote)
  values(_actor,'pending',(_quote->>'base_subtotal_cents')::integer,
    (_quote->>'payable_shipping_cents')::integer,
    (_quote->>'base_subtotal_cents')::integer-(_quote->>'merchandise_total_cents')::integer,
    (_quote->>'grand_total_cents')::integer,_quote->>'currency',_shipping->>'payment_method',
    _shipping->>'shipping_name',_shipping->>'shipping_phone',_shipping->>'shipping_address',
    _shipping->>'shipping_city',_shipping->>'shipping_postcode',_shipping->>'shipping_country',
    _shipping->>'notes',_quote) returning id into _id;
  for _line in select value from jsonb_array_elements(_items) loop
    insert into public.preview_order_items(order_id,variant_id,product_title,variant_label,
      unit_price_cents,quantity,line_key,customer_input_snapshot)
    values(_id,(_line->>'variant_id')::uuid,_line->>'product_title',_line->>'variant_label',
      (_line->>'unit_price_cents')::integer,(_line->>'quantity')::integer,
      coalesce(_line->>'line_key',''),nullif(_line->'customer_input_snapshot','null'::jsonb));
  end loop;
  delete from public.preview_cart_items where cart_id = _cart;
  return _id;
end;
$$;
revoke all on function public.add_store_preview_line(uuid,uuid,uuid,integer,text,jsonb),
  public.checkout_store_preview_cart(uuid,uuid,jsonb,jsonb,jsonb,jsonb),
  public.ensure_store_preview_cart(uuid), public.mutate_store_preview_cart(uuid,uuid,uuid,integer)
  from public,anon,authenticated;
grant execute on function public.add_store_preview_line(uuid,uuid,uuid,integer,text,jsonb),
  public.checkout_store_preview_cart(uuid,uuid,jsonb,jsonb,jsonb,jsonb),
  public.ensure_store_preview_cart(uuid), public.mutate_store_preview_cart(uuid,uuid,uuid,integer)
  to service_role;
commit;

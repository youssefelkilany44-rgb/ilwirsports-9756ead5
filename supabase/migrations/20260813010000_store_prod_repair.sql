-- Store prod repair (2026-08-13): codifies fixes applied manually to prod on
-- 2026-08-12 when we found repo migrations had not all reached the production DB.
-- All idempotent. Pairs with the code fix removing the invalid `status.eq.active`
-- enum lookup in getProductSeo (store_entity_status has no 'active' value).

-- 1) product_variants columns earlier migrations skipped (needed by the launch seed)
alter table public.product_variants add column if not exists gtin text;
alter table public.product_variants add column if not exists mpn text;
alter table public.product_variants add column if not exists price_cents integer;
alter table public.product_variants add column if not exists sort integer not null default 0;

-- 2) products media/price columns the public PDP + storefront read
alter table public.products add column if not exists compare_at_price_cents integer;
alter table public.products add column if not exists primary_media text not null default 'image';
alter table public.products add column if not exists video_url text;
alter table public.products add column if not exists video_poster_url text;
alter table public.products add column if not exists video_width integer;
alter table public.products add column if not exists video_height integer;
alter table public.products add column if not exists video_aspect numeric;
alter table public.products add column if not exists spin_frames jsonb;
alter table public.products add column if not exists early_access_until timestamptz;

-- 3) product_packages grants + policies (launch migration made an RLS policy but
--    not the base grants; siblings product_variants/product_images have both)
grant select on public.product_packages to anon, authenticated;
grant insert, update, delete on public.product_packages to authenticated;
grant execute on function public.has_role(uuid, public.app_role) to anon, authenticated;

drop policy if exists "product packages authed read" on public.product_packages;
create policy "product packages authed read" on public.product_packages
  for select to authenticated using (true);
drop policy if exists "product packages admin write" on public.product_packages;
create policy "product packages admin write" on public.product_packages
  for all to authenticated
  using (public.has_role(auth.uid(),'admin'))
  with check (public.has_role(auth.uid(),'admin'));

-- Forward-only repair: the live public variant view lost gtin/mpn and was
-- recreated with security_invoker, which breaks anon reads because the raw
-- tables are intentionally revoked. Restore the owner-evaluated
-- security_barrier contract defined in 20260912100000.

-- Do not recreate this view from itself. PostgreSQL accepts that statement but
-- leaves an infinitely recursive rule until a later migration replaces it.
-- The projection already belongs to 20260912100000; this repair only restores
-- the intended owner-evaluated barrier options on that existing definition.
alter view public.store_public_products
  set (security_barrier = true, security_invoker = false);

drop view if exists public.store_public_product_variants;

create view public.store_public_product_variants
  with (security_barrier = true, security_invoker = false) as
select v.id, v.product_id, v.package_id, v.sku, v.size, v.color,
       v.price_cents, v.stock, v.sort, v.gtin, v.mpn
from public.product_variants v
where exists (select 1 from public.store_public_products p where p.id = v.product_id);

comment on view public.store_public_product_variants is
  'Public variant contract. Stock is customer-visible availability; reserved is operational and excluded.';

alter view public.store_public_products set (security_invoker = false);
alter view public.store_public_product_images set (security_barrier = true, security_invoker = false);
alter view public.store_public_product_packages set (security_barrier = true, security_invoker = false);

grant select on public.store_public_product_variants to anon, authenticated, service_role;

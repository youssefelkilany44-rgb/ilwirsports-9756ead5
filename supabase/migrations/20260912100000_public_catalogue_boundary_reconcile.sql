-- ILWIR — FINAL PUBLIC CATALOGUE BOUNDARY
--
-- 20260910132517 changed these views to security_invoker and granted column
-- reads on the raw product tables. That made the public contract depend on
-- base-table ACLs and left ordinary authenticated catalogue reads dependent on
-- policy history. Reassert one boundary: owner-evaluated security-barrier
-- views, explicit storefront columns, and no anon/authenticated raw-table read.
--
-- This migration is intentionally append-only. It preserves the private
-- products model and all importer/provenance columns; it only changes which
-- columns/rows are reachable through the public catalogue surface.

begin;

-- Feed attributes are public merchandising data, not importer provenance. Keep
-- them in the same database-side allow-list so feed consumers never need to
-- read raw metadata and redact it in JavaScript.
create or replace function public.store_public_product_metadata(raw jsonb, kind text)
returns jsonb
language sql
immutable
parallel safe
set search_path = pg_catalog
as $fn$
  select
    coalesce((
      select jsonb_object_agg(entry.key, entry.value)
      from jsonb_each(case when jsonb_typeof(raw) = 'object' then raw else '{}'::jsonb end) as entry
      join (values
        ('benefits', 'array'), ('seo_keywords', 'array'),
        ('limited', 'boolean'), ('identifier_exists', 'boolean'),
        ('seo_title', 'string'), ('seo_description', 'string'),
        ('product_type', 'string'), ('category', 'string'),
        ('campaign', 'string'), ('material', 'string'),
        ('size_system', 'string'), ('size_type', 'string'),
        ('gtin', 'string'), ('mpn', 'string'), ('shipping', 'string'),
        ('google_product_category', 'string'), ('gender', 'string'),
        ('age_group', 'string'), ('availability_date', 'string')
      ) as allowed(key, jtype)
        on allowed.key = entry.key
       and allowed.jtype = jsonb_typeof(entry.value)
      where allowed.jtype <> 'array' or not exists (
        select 1 from jsonb_array_elements(
          case when jsonb_typeof(entry.value) = 'array' then entry.value else '[]'::jsonb end
        ) as item(value)
        where jsonb_typeof(item.value) <> 'string'
      )
    ), '{}'::jsonb)
    ||
    case
      when jsonb_typeof(raw -> 'size_chart') = 'object'
       and jsonb_typeof(raw -> 'size_chart' -> 'headers') = 'array'
       and jsonb_typeof(raw -> 'size_chart' -> 'rows') = 'array'
       and not exists (
         select 1 from jsonb_array_elements(
           case when jsonb_typeof(raw -> 'size_chart' -> 'headers') = 'array'
             then raw -> 'size_chart' -> 'headers' else '[]'::jsonb end
         ) as header(value) where jsonb_typeof(header.value) <> 'string'
       )
       and not exists (
         select 1 from jsonb_array_elements(
           case when jsonb_typeof(raw -> 'size_chart' -> 'rows') = 'array'
             then raw -> 'size_chart' -> 'rows' else '[]'::jsonb end
         ) as chart_row(value)
         where jsonb_typeof(chart_row.value) <> 'array' or exists (
           select 1 from jsonb_array_elements(
             case when jsonb_typeof(chart_row.value) = 'array' then chart_row.value else '[]'::jsonb end
           ) as cell(value) where jsonb_typeof(cell.value) not in ('string', 'number')
         )
       )
      then jsonb_build_object('size_chart',
        jsonb_strip_nulls(jsonb_build_object(
          'headers', raw -> 'size_chart' -> 'headers',
          'rows',    raw -> 'size_chart' -> 'rows',
          'title',   case when jsonb_typeof(raw -> 'size_chart' -> 'title') = 'string'
                          then raw -> 'size_chart' -> 'title' end,
          'note',    case when jsonb_typeof(raw -> 'size_chart' -> 'note') = 'string'
                          then raw -> 'size_chart' -> 'note' end)))
      else '{}'::jsonb
    end
    ||
    case
      when kind = 'power_up' and jsonb_typeof(raw -> 'power_up') = 'object'
      then jsonb_build_object('power_up', coalesce((
        select jsonb_object_agg(entry.key, entry.value)
        from jsonb_each(raw -> 'power_up') as entry
        where entry.key in ('multiplier', 'duration_hours')
          and jsonb_typeof(entry.value) = 'number'
      ), '{}'::jsonb))
      else '{}'::jsonb
    end
$fn$;

-- Recreate the views so no inherited security_invoker option survives. Every
-- projected column is deliberate; importer provenance, cost, reservation,
-- version and draft fields are absent.
drop view if exists public.store_public_product_packages;
drop view if exists public.store_public_product_variants;
drop view if exists public.store_public_product_images;
drop view if exists public.store_public_products;

create view public.store_public_products
  with (security_barrier = true) as
select
  p.id,
  p.slug,
  p.title,
  p.description,
  p.price_cents,
  p.compare_at_price_cents,
  p.currency,
  p.club_id,
  p.collection_id,
  p.is_active,
  p.status,
  p.publish_at,
  p.preorder,
  p.drop_at,
  p.sort,
  p.spin_frames,
  p.early_access_until,
  p.upsell_product_id,
  p.video_url,
  p.video_poster_url,
  p.video_aspect,
  p.video_width,
  p.video_height,
  p.unlock_level,
  p.faq,
  p.pillars,
  p.primary_media,
  p.product_kind,
  p.catalog_visible,
  p.thumb_url,
  p.created_at,
  p.updated_at,
  public.store_public_product_metadata(p.metadata, p.product_kind) as metadata
from public.products p
where p.is_active = true
  and p.status = 'published'::public.store_entity_status
  and p.archived_at is null
  and p.draft_of is null
  and (p.publish_at is null or p.publish_at <= now())
  and (p.catalog_visible = true or p.product_kind = 'power_up');

comment on view public.store_public_products is
  'Public catalogue allow-list. Raw importer/provenance, cost, reserved, version, draft and archive columns are not reachable.';

create view public.store_public_product_images
  with (security_barrier = true) as
select i.id, i.product_id, i.url, i.alt, i.position
from public.product_images i
where exists (select 1 from public.store_public_products p where p.id = i.product_id);

create view public.store_public_product_variants
  with (security_barrier = true) as
select v.id, v.product_id, v.package_id, v.sku, v.size, v.color,
       v.price_cents, v.stock, v.sort, v.gtin, v.mpn
from public.product_variants v
where exists (select 1 from public.store_public_products p where p.id = v.product_id);

comment on view public.store_public_product_variants is
  'Public variant contract. Stock is customer-visible availability; reserved is operational and excluded.';

create view public.store_public_product_packages
  with (security_barrier = true) as
select k.id, k.product_id, k.code, k.title, k.included_items,
       k.price_cents, k.campaign_eligible, k.sort
from public.product_packages k
where exists (select 1 from public.store_public_products p where p.id = k.product_id);

-- A public read policy on the raw table is not a column boundary. Remove both
-- historical policy names and all direct table privileges; service_role keeps
-- the private/admin model through its existing explicit grant.
drop policy if exists "products public read" on public.products;
drop policy if exists "products read" on public.products;
drop policy if exists "variants read" on public.product_variants;
drop policy if exists "product packages authed read" on public.product_packages;

revoke all privileges on public.products,
  public.product_variants,
  public.product_images,
  public.product_packages
  from public, anon, authenticated;

grant select on public.store_public_products
  to anon, authenticated;
grant select on public.store_public_product_images
  to anon, authenticated;
grant select on public.store_public_product_variants
  to anon, authenticated;
grant select on public.store_public_product_packages
  to anon, authenticated;
grant select on public.store_public_products,
  public.store_public_product_images,
  public.store_public_product_variants,
  public.store_public_product_packages
  to service_role;

revoke insert, update, delete, truncate on public.store_public_products,
  public.store_public_product_images,
  public.store_public_product_variants,
  public.store_public_product_packages
  from public, anon, authenticated;

-- This helper is an implementation detail of the view. Keep the server-side
-- service role available for diagnostics, but do not expose it as a public RPC.
revoke all on function public.store_public_product_metadata_by_id(uuid)
  from public, anon, authenticated;
grant execute on function public.store_public_product_metadata_by_id(uuid)
  to service_role;
grant execute on function public.store_public_product_metadata(jsonb, text)
  to anon, authenticated, service_role;

notify pgrst, 'reload schema';
commit;

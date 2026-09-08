-- ILWIR — PUBLIC CATALOGUE BOUNDARY
--
-- Supersedes the raw-table `products public read` policy this file used to
-- contain. That policy filtered ROWS correctly and protected no COLUMN at all:
-- `products.metadata` carries importer provenance (`imported_from`, `trace_id`,
-- image-rights and future admin keys) and the PDP read the table with `select
-- *`. `node scripts/verify-commerce-migrations.mjs --release-precheck` failed on
-- exactly that (PUBLIC_CATALOGUE_EXPOSES_INTERNAL_METADATA). Root decision:
-- specs/006-store-commerce-operations/catalogue-boundary-decision.md.
--
-- WHAT IS BROKEN IN PRODUCTION TODAY (measured 2026-09-07, anon publishable key
-- against the live REST endpoint, no service credential):
--
--   GET /rest/v1/products         -> 200 []
--   GET /rest/v1/product_variants -> 200 []
--   GET /rest/v1/product_images   -> 200 []
--   GET /rest/v1/product_packages -> 200 []
--   https://ilwirsports.app/store -> 200, 0 product links, 0 prices in the HTML
--
-- Migration 20260815072840 recreated the products SELECT policy as
-- TO authenticated only. RLS filters silently, so every guest, every share
-- link, every crawler and Googlebot has been served an empty shop. The public
-- catalogue is dark, and the fix for that and the fix for the metadata leak are
-- the same piece of work: publish an explicit contract instead of the table.
--
-- SHAPE
--
--   products / product_variants / product_images / product_packages
--     stay exactly as they are: the private, canonical, admin model. Nothing is
--     dropped, renamed or rewritten. service_role keeps everything.
--         |
--   store_public_products / _images / _variants / _packages
--     read-only security_barrier views. Explicit column lists - no `*`, no
--     future column joining the response by accident. Explicit row predicates.
--     Metadata is CONSTRUCTED from an allowlist, never subtracted from.
--         |
--   anon + authenticated hold SELECT on the views and NOTHING on the tables.
--
-- The views are owner-evaluated on purpose (no security_invoker): the caller is
-- denied the base table, so invoker evaluation would return nothing. That is
-- safe only because each view carries its own strict row filter - which is why
-- a bare owner view without the predicate is forbidden here.
--
-- "authenticated" is not a trust level. An ordinary signed-in customer gets the
-- same public contract as a guest. Admin reads keep the private model and keep
-- passing the existing server-side staff authorization first.

begin;

-- ---------------------------------------------------------------------------
-- 1) Metadata sanitizer. Allowlist, with a type check per key, at every level.
-- ---------------------------------------------------------------------------
create or replace function public.store_public_product_metadata(raw jsonb, kind text)
returns jsonb
language sql
immutable
parallel safe
set search_path = pg_catalog
as $fn$
  select
    -- Flat public attributes. A key survives only if it is named AND carries
    -- the type the storefront expects; a string where an array belongs is
    -- dropped rather than passed through.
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
        ('gtin', 'string'), ('mpn', 'string'), ('shipping', 'string')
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
    -- size_chart: rebuilt field by field so nothing an importer left inside the
    -- object can ride along. Omitted entirely unless it is actually renderable.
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
    -- power_up: only the two numbers the entitlement UI reads, and only for a
    -- power-up product. The nested object is never forwarded wholesale.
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

comment on function public.store_public_product_metadata(jsonb, text) is
  'Public catalogue metadata contract. Constructs an allowlisted, type-checked object. Adding a key to products.metadata never widens the public surface.';

-- ---------------------------------------------------------------------------
-- 2) The public catalogue. Explicit columns, explicit rows.
-- ---------------------------------------------------------------------------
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
  'Public catalogue contract. version_id / draft_of / archived_at and raw metadata are deliberately absent. Do not add a column without deciding it is public.';

-- Children repeat the parent predicate rather than trusting a join elsewhere:
-- a draft product must not have a publicly reachable image, variant or package.
create view public.store_public_product_images
  with (security_barrier = true) as
select i.id, i.product_id, i.url, i.alt, i.position
from public.product_images i
where exists (select 1 from public.store_public_products v where v.id = i.product_id);

create view public.store_public_product_variants
  with (security_barrier = true) as
select v.id, v.product_id, v.package_id, v.sku, v.size, v.color,
       v.price_cents, v.stock, v.sort
from public.product_variants v
where exists (select 1 from public.store_public_products p where p.id = v.product_id);

comment on view public.store_public_product_variants is
  'stock is public because sold-out state is a customer fact. reserved is not: it is an operational number that would let anyone watch checkout volume.';

create view public.store_public_product_packages
  with (security_barrier = true) as
select k.id, k.product_id, k.code, k.title, k.included_items,
       k.price_cents, k.campaign_eligible, k.sort
from public.product_packages k
where exists (select 1 from public.store_public_products p where p.id = k.product_id);

-- ---------------------------------------------------------------------------
-- 3) Close the raw tables. This is the half that actually removes the leak.
-- ---------------------------------------------------------------------------
drop policy if exists "products public read" on public.products;

revoke all on public.products         from anon, authenticated;
revoke all on public.product_variants from anon, authenticated;
revoke all on public.product_images   from anon, authenticated;
revoke all on public.product_packages from anon, authenticated;
revoke all on public.products, public.product_variants,
              public.product_images, public.product_packages from public;

-- ---------------------------------------------------------------------------
-- 4) Publish the contract. SELECT only; a view is not writable here anyway,
--    but say so explicitly so a future INSTEAD OF trigger cannot open a door.
-- ---------------------------------------------------------------------------
grant select on public.store_public_products          to anon, authenticated;
grant select on public.store_public_product_images    to anon, authenticated;
grant select on public.store_public_product_variants  to anon, authenticated;
grant select on public.store_public_product_packages  to anon, authenticated;

revoke insert, update, delete, truncate on public.store_public_products         from anon, authenticated;
revoke insert, update, delete, truncate on public.store_public_product_images   from anon, authenticated;
revoke insert, update, delete, truncate on public.store_public_product_variants from anon, authenticated;
revoke insert, update, delete, truncate on public.store_public_product_packages from anon, authenticated;

grant execute on function public.store_public_product_metadata(jsonb, text) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5) VERIFY. The first two must be true, the last three FALSE. Read this row
--    before leaving the SQL Editor: it is the whole point of the migration.
-- ---------------------------------------------------------------------------
select
  has_table_privilege('anon', 'public.store_public_products', 'SELECT')         as anon_reads_catalogue,
  has_table_privilege('anon', 'public.store_public_product_variants', 'SELECT') as anon_reads_prices,
  has_table_privilege('anon', 'public.products', 'SELECT')                      as anon_reads_private_table,
  has_table_privilege('authenticated', 'public.products', 'SELECT')             as customer_reads_private_table,
  has_table_privilege('anon', 'public.store_public_products', 'INSERT')         as anon_can_write_catalogue;

notify pgrst, 'reload schema';
commit;

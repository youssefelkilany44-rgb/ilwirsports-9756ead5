drop view if exists public.store_public_product_packages;
drop view if exists public.store_public_product_variants;
drop view if exists public.store_public_product_images;
drop view if exists public.store_public_products;

create view public.store_public_products
  with (security_barrier = true) as
select
  p.id, p.slug, p.title, p.description, p.price_cents, p.compare_at_price_cents,
  p.currency, p.club_id, p.collection_id, p.is_active, p.status, p.publish_at,
  p.preorder, p.drop_at, p.sort, p.spin_frames, p.early_access_until,
  p.upsell_product_id, p.video_url, p.video_poster_url, p.video_aspect,
  p.video_width, p.video_height, p.unlock_level, p.faq, p.pillars,
  p.primary_media, p.product_kind, p.catalog_visible, p.thumb_url,
  p.created_at, p.updated_at,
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

grant select on public.store_public_products,
  public.store_public_product_images,
  public.store_public_product_variants,
  public.store_public_product_packages
  to anon, authenticated, service_role;
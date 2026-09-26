begin;

alter table public.products
  add column if not exists customer_input_schema jsonb;

create table if not exists public.store_product_input_drafts (
  product_id uuid primary key references public.products(id) on delete cascade,
  draft jsonb not null,
  revision uuid not null,
  updated_by uuid not null,
  updated_at timestamptz not null default now()
);
alter table public.store_product_input_drafts enable row level security;
revoke all on public.store_product_input_drafts from public, anon, authenticated;
grant select, insert, update, delete on public.store_product_input_drafts to service_role;

comment on column public.products.customer_input_schema is
  'Published, plain-text customer input contract. Private source/import metadata remains in products.metadata.';
comment on table public.store_product_input_drafts is
  'Private product-input drafts. Independent of SEO drafts so publishing either cannot erase the other.';

-- The existing security-barrier view keeps its full row predicate and all its
-- existing columns in order. PostgreSQL permits only an appended column in a
-- CREATE OR REPLACE VIEW, which preserves its child-view dependencies and grants.
create or replace view public.store_public_products
  with (security_barrier = true) as
select
  p.id, p.slug, p.title, p.description, p.price_cents, p.compare_at_price_cents,
  p.currency, p.club_id, p.collection_id, p.is_active, p.status, p.publish_at,
  p.preorder, p.drop_at, p.sort, p.spin_frames, p.early_access_until,
  p.upsell_product_id, p.video_url, p.video_poster_url, p.video_aspect,
  p.video_width, p.video_height, p.unlock_level, p.faq, p.pillars,
  p.primary_media, p.product_kind, p.catalog_visible, p.thumb_url,
  p.created_at, p.updated_at,
  public.store_public_product_metadata(p.metadata, p.product_kind) as metadata,
  p.customer_input_schema
from public.products p
where p.is_active = true
  and p.status = 'published'::public.store_entity_status
  and p.archived_at is null
  and p.draft_of is null
  and (p.publish_at is null or p.publish_at <= now())
  and (p.catalog_visible = true or p.product_kind = 'power_up');

comment on view public.store_public_products is
  'Public catalogue allow-list: published customer input definitions are safe; raw importer, provenance and staff drafts remain private.';

create or replace function public.save_store_product_input_draft(
  _product_id uuid,
  _expected_slug text,
  _expected_revision uuid,
  _draft jsonb,
  _actor_user_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  _current_slug text;
  _current_revision uuid;
  _new_revision uuid := gen_random_uuid();
begin
  if _actor_user_id is null or _draft is null
     or jsonb_typeof(_draft) <> 'object'
     or _draft->>'version' <> '1'
     or jsonb_typeof(_draft->'enabled') <> 'boolean'
     or jsonb_typeof(_draft->'fields') <> 'array' then
    raise exception 'Invalid product input draft';
  end if;

  select slug into _current_slug from public.products where id = _product_id for update;
  if not found then
    raise exception 'Product not found';
  end if;
  if _current_slug is distinct from _expected_slug then
    raise exception 'Product changed; reload before saving inputs';
  end if;

  select revision into _current_revision
  from public.store_product_input_drafts where product_id = _product_id for update;
  if found then
    if _current_revision is distinct from _expected_revision then
      raise exception 'Product input draft changed; reload before saving';
    end if;
    update public.store_product_input_drafts
       set draft = _draft,
           revision = _new_revision,
           updated_at = clock_timestamp(), updated_by = _actor_user_id
     where product_id = _product_id;
  else
    if _expected_revision is not null then
      raise exception 'Product input draft changed; reload before saving';
    end if;
    insert into public.store_product_input_drafts
      (product_id, draft, revision, updated_by)
    values (_product_id, _draft, _new_revision, _actor_user_id);
  end if;
  return _new_revision;
end;
$$;

create or replace function public.publish_store_product_input_draft(
  _product_id uuid,
  _expected_slug text,
  _expected_revision uuid,
  _actor_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  _current_slug text;
  _draft jsonb;
  _current_revision uuid;
  _published jsonb;
begin
  if _actor_user_id is null or _expected_revision is null then
    raise exception 'A saved draft revision and staff actor are required';
  end if;
  select slug into _current_slug from public.products where id = _product_id for update;
  if not found then
    raise exception 'Product not found';
  end if;
  if _current_slug is distinct from _expected_slug then
    raise exception 'Product changed; reload before publishing inputs';
  end if;
  select draft, revision
    into _draft, _current_revision
  from public.store_product_input_drafts
  where product_id = _product_id for update;
  if not found or _draft is null or _current_revision is distinct from _expected_revision then
    raise exception 'Product input draft changed; reload before publishing';
  end if;
  if jsonb_typeof(_draft) <> 'object'
     or _draft->>'version' <> '1'
     or jsonb_typeof(_draft->'enabled') <> 'boolean'
     or jsonb_typeof(_draft->'fields') <> 'array' then
    raise exception 'Invalid product input draft';
  end if;
  _published := _draft || jsonb_build_object('revision', gen_random_uuid()::text);
  update public.products
     set customer_input_schema = _published, updated_at = clock_timestamp()
   where id = _product_id;
  delete from public.store_product_input_drafts where product_id = _product_id;
  return _published;
end;
$$;

revoke all on function public.save_store_product_input_draft(uuid, text, uuid, jsonb, uuid)
  from public, anon, authenticated;
revoke all on function public.publish_store_product_input_draft(uuid, text, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.save_store_product_input_draft(uuid, text, uuid, jsonb, uuid)
  to service_role;
grant execute on function public.publish_store_product_input_draft(uuid, text, uuid, uuid)
  to service_role;

notify pgrst, 'reload schema';
commit;

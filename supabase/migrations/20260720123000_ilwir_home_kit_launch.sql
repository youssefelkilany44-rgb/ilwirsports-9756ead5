-- One-product launch catalog. Existing products are archived, never hard-deleted.
create table if not exists public.product_packages (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  code text not null,
  title text not null,
  included_items jsonb not null default '[]'::jsonb,
  price_cents integer not null check (price_cents > 0),
  campaign_eligible boolean not null default false,
  sort integer not null default 0,
  unique (product_id, code)
);

alter table public.product_packages enable row level security;
drop policy if exists "product packages public read" on public.product_packages;
create policy "product packages public read" on public.product_packages
  for select to anon, authenticated using (
    exists (
      select 1 from public.products p
      where p.id = product_id
        and p.is_active = true
        and p.status = 'published'
        and p.archived_at is null
        and p.draft_of is null
        and (p.publish_at is null or p.publish_at <= now())
    )
    or public.has_role(auth.uid(), 'admin')
  );

alter table public.product_variants
  add column if not exists package_id uuid references public.product_packages(id) on delete restrict;
create unique index if not exists product_variants_package_size_color_unique
  on public.product_variants (package_id, size, color)
  where package_id is not null;

alter table public.order_items
  add column if not exists package_snapshot jsonb;

do $$
declare
  kit_id uuid;
  current_package record;
  kit_size text;
begin
  update public.products
  set is_active = false,
      status = 'archived',
      archived_at = coalesce(archived_at, now())
  where slug <> 'ilwir-home-kit'
    and archived_at is null;

  insert into public.products (
    slug, title, description, price_cents, currency, is_active, status,
    archived_at, preorder, sort, metadata, faq, pillars
  ) values (
    'ilwir-home-kit',
    'ILWIR Home Kit',
    'Built for players who carry more than a number. Choose the Signal Jersey, the Match Kit, or the Complete Player System in one size. Wear the code. Carry the crest. No ego. Just ILWIR.',
    7900,
    'MYR',
    true,
    'published',
    null,
    true,
    1,
    jsonb_build_object(
      'product_type', 'Apparel & Accessories > Clothing > Sports Uniforms',
      'category', 'Football kits',
      'identifier_exists', false,
      'campaign', jsonb_build_object(
        'name', '30 Founding Player Spots',
        'closes_at', '2026-08-31T23:59:59+08:00',
        'eligible_packages', jsonb_build_array('The Match Kit', 'The Complete Player System'),
        'disclaimer', 'Selection is not guaranteed.'
      ),
      'benefits', jsonb_build_array(
        'One selected size',
        'Three package options',
        'Secure checkout options'
      )
    ),
    jsonb_build_array(
      jsonb_build_object('q', 'What sizes are available?', 'a', 'XS through 6XL. One selected size applies to the jersey and matching shorts in each package.'),
      jsonb_build_object('q', 'What is included?', 'a', 'Signal Jersey includes the jersey. Match Kit adds matching shorts. Complete Player System adds anti-slip socks, compression leg sleeves, shin guards, sports bands or tape, and a drawstring bag.'),
      jsonb_build_object('q', 'Are Founding Player opportunities guaranteed?', 'a', 'No. Eligible paid buyers receive community access, friendly-match updates, and consideration for available playing opportunities; selection is not guaranteed.')
    ),
    jsonb_build_object(
      'iman', 'Wear the crest with intention.',
      'leadership', 'Carry the standard on and off the pitch.',
      'workrate', 'Built for players who keep showing up.',
      'ikhlas', 'No ego. Just sincere effort.',
      'respect', 'Respect the game, the team, the venue, and the opponent.'
    )
  )
  on conflict (slug) do update set
    title = excluded.title,
    description = excluded.description,
    price_cents = excluded.price_cents,
    currency = excluded.currency,
    is_active = true,
    status = 'published',
    archived_at = null,
    preorder = true,
    sort = excluded.sort,
    metadata = excluded.metadata,
    faq = excluded.faq,
    pillars = excluded.pillars,
    updated_at = now()
  returning id into kit_id;

  delete from public.product_images where product_id = kit_id;
  insert into public.product_images (product_id, url, alt, position) values
    (kit_id, 'https://ilwirsports.app/store/ilwir-home-kit/signal-jersey.png', 'Front view of the black, emerald and gold ILWIR SPORTS Signal Jersey', 0),
    (kit_id, 'https://ilwirsports.app/store/ilwir-home-kit/match-kit.png', 'Front and back views of the ILWIR SPORTS jersey with matching shorts', 1),
    (kit_id, 'https://ilwirsports.app/store/ilwir-home-kit/complete-player-system.png', 'ILWIR SPORTS Complete Player System kit and included accessories', 2),
    (kit_id, 'https://ilwirsports.app/store/ilwir-home-kit/system-accessories.png', 'Compression leg sleeves, shin guards, anti-slip socks, sports tape and drawstring bag', 3);

  -- Preserve variant IDs referenced by carts/orders. Retire any previous kit
  -- shape, then upsert the canonical package/size SKUs below.
  update public.product_variants
  set package_id = null,
      stock = 0
  where product_id = kit_id;
  delete from public.product_packages where product_id = kit_id;
  insert into public.product_packages (
    product_id, code, title, included_items, price_cents, campaign_eligible, sort
  ) values
    (kit_id, 'signal-jersey', 'The Signal Jersey', jsonb_build_array('Official ILWIR jersey'), 7900, false, 10),
    (kit_id, 'match-kit', 'The Match Kit', jsonb_build_array('Official ILWIR jersey', 'Matching shorts'), 11900, true, 20),
    (kit_id, 'complete-player-system', 'The Complete Player System', jsonb_build_array('Official ILWIR jersey', 'Matching shorts', 'Anti-slip socks', 'Compression leg sleeves', 'Shin guards', 'Sports bands or tape', 'Drawstring bag'), 14900, true, 30);

  for current_package in
    select id, code, title, price_cents, sort from public.product_packages
    where product_id = kit_id order by sort
  loop
    foreach kit_size in array array['XS','S','M','L','XL','2XL','3XL','4XL','5XL','6XL']
    loop
      insert into public.product_variants (
        product_id, package_id, sku, size, color, stock, price_cents, sort, gtin, mpn
      ) values (
        kit_id,
        current_package.id,
        'ILW-HOME-' || upper(replace(current_package.code, '-', '')) || '-' || kit_size,
        kit_size,
        'Black / Emerald / Gold',
        0,
        current_package.price_cents,
        current_package.sort,
        null,
        null
      )
      on conflict (sku) do update set
        product_id = excluded.product_id,
        package_id = excluded.package_id,
        size = excluded.size,
        color = excluded.color,
        stock = excluded.stock,
        price_cents = excluded.price_cents,
        sort = excluded.sort,
        gtin = excluded.gtin,
        mpn = excluded.mpn;
    end loop;
  end loop;
end $$;

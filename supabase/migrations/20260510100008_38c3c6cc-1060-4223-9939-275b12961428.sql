
-- =====================================================================
-- ILWIR SPORTS — Phase 4 backend foundation
-- =====================================================================

-- Enums --------------------------------------------------------------
create type public.app_role as enum ('admin', 'moderator', 'user');
create type public.skill_level as enum ('beginner', 'intermediate', 'advanced', 'pro');
create type public.session_visibility as enum ('public', 'private', 'club');
create type public.session_status as enum ('scheduled', 'live', 'completed', 'cancelled');
create type public.participant_status as enum ('joined', 'waitlist', 'left', 'kicked');
create type public.club_role as enum ('owner', 'admin', 'member');
create type public.order_status as enum ('pending', 'paid', 'shipped', 'delivered', 'cancelled', 'refunded');
create type public.payment_status as enum ('pending', 'succeeded', 'failed', 'refunded');
create type public.payment_provider as enum ('stripe', 'hitpay', 'manual');
create type public.prayer_name as enum ('fajr', 'dhuhr', 'asr', 'maghrib', 'isha');

-- =====================================================================
-- Identity
-- =====================================================================
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique,
  display_name text,
  avatar_url text,
  bio text,
  location text,
  jersey_size text,
  phone text,
  prayer_streak_optin boolean not null default false,
  onboarded boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  created_at timestamptz not null default now(),
  unique (user_id, role)
);

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.user_roles where user_id = _user_id and role = _role
  )
$$;

-- Auto-create profile on signup
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, username)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)),
    coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1))
  )
  on conflict (id) do nothing;

  insert into public.user_roles (user_id, role) values (new.id, 'user')
  on conflict do nothing;

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Universal updated_at touch
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end;
$$;

create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- =====================================================================
-- Sports & user sports
-- =====================================================================
create table public.sports (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  icon text,
  created_at timestamptz not null default now()
);

create table public.user_sports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  sport_id uuid not null references public.sports(id) on delete cascade,
  skill_level public.skill_level not null default 'beginner',
  positions text[] default '{}',
  created_at timestamptz not null default now(),
  unique (user_id, sport_id)
);

-- =====================================================================
-- Clubs
-- =====================================================================
create table public.clubs (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  description text,
  logo_url text,
  banner_url text,
  region text,
  sport_id uuid references public.sports(id) on delete set null,
  owner_id uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger clubs_touch before update on public.clubs
  for each row execute function public.touch_updated_at();

create table public.club_members (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.club_role not null default 'member',
  joined_at timestamptz not null default now(),
  unique (club_id, user_id)
);

create or replace function public.is_club_member(_club_id uuid, _user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.club_members where club_id = _club_id and user_id = _user_id)
$$;

create or replace function public.is_club_admin(_club_id uuid, _user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.club_members
    where club_id = _club_id and user_id = _user_id and role in ('owner','admin')
  )
$$;

-- =====================================================================
-- Sessions
-- =====================================================================
create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references auth.users(id) on delete cascade,
  club_id uuid references public.clubs(id) on delete set null,
  sport_id uuid references public.sports(id) on delete set null,
  title text not null,
  description text,
  venue_name text,
  venue_address text,
  lat double precision,
  lng double precision,
  start_at timestamptz not null,
  end_at timestamptz,
  capacity integer not null default 10,
  fee_cents integer not null default 0,
  currency text not null default 'MYR',
  visibility public.session_visibility not null default 'public',
  min_skill public.skill_level,
  status public.session_status not null default 'scheduled',
  qr_token text unique default encode(gen_random_bytes(12), 'hex'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger sessions_touch before update on public.sessions
  for each row execute function public.touch_updated_at();
create index sessions_start_idx on public.sessions(start_at);
create index sessions_geo_idx on public.sessions(lat, lng);

create table public.session_participants (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status public.participant_status not null default 'joined',
  joined_at timestamptz not null default now(),
  unique (session_id, user_id)
);

create or replace function public.is_session_participant(_session_id uuid, _user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.session_participants
    where session_id = _session_id and user_id = _user_id and status = 'joined'
  )
$$;

create table public.session_chat_messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  body text,
  media_url text,
  reply_to uuid references public.session_chat_messages(id) on delete set null,
  created_at timestamptz not null default now()
);
create index chat_session_idx on public.session_chat_messages(session_id, created_at desc);

-- =====================================================================
-- Tournaments
-- =====================================================================
create table public.tournaments (
  id uuid primary key default gen_random_uuid(),
  club_id uuid references public.clubs(id) on delete set null,
  name text not null,
  description text,
  banner_url text,
  starts_at timestamptz,
  ends_at timestamptz,
  registration_closes_at timestamptz,
  fee_cents integer default 0,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger tournaments_touch before update on public.tournaments
  for each row execute function public.touch_updated_at();

create table public.tournament_matches (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  round integer not null default 1,
  home_club uuid references public.clubs(id) on delete set null,
  away_club uuid references public.clubs(id) on delete set null,
  home_score integer,
  away_score integer,
  mvp_user_id uuid references auth.users(id) on delete set null,
  scheduled_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

-- =====================================================================
-- Store
-- =====================================================================
create table public.products (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  title text not null,
  description text,
  price_cents integer not null,
  currency text not null default 'MYR',
  club_id uuid references public.clubs(id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger products_touch before update on public.products
  for each row execute function public.touch_updated_at();

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  sku text unique,
  size text,
  color text,
  stock integer not null default 0,
  price_cents integer
);

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  url text not null,
  alt text,
  position integer not null default 0
);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  body text,
  created_at timestamptz not null default now(),
  unique (product_id, user_id)
);

create table public.carts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger carts_touch before update on public.carts for each row execute function public.touch_updated_at();

create table public.cart_items (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references public.carts(id) on delete cascade,
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  quantity integer not null default 1 check (quantity > 0),
  created_at timestamptz not null default now(),
  unique (cart_id, variant_id)
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  status public.order_status not null default 'pending',
  subtotal_cents integer not null default 0,
  shipping_cents integer not null default 0,
  total_cents integer not null default 0,
  currency text not null default 'MYR',
  shipping_name text, shipping_phone text, shipping_address text,
  shipping_city text, shipping_postcode text, shipping_country text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger orders_touch before update on public.orders for each row execute function public.touch_updated_at();

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  product_title text not null,
  variant_label text,
  unit_price_cents integer not null,
  quantity integer not null check (quantity > 0)
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders(id) on delete cascade,
  session_id uuid references public.sessions(id) on delete set null,
  user_id uuid not null references auth.users(id) on delete cascade,
  provider public.payment_provider not null,
  provider_ref text,
  amount_cents integer not null,
  currency text not null default 'MYR',
  status public.payment_status not null default 'pending',
  created_at timestamptz not null default now()
);

-- =====================================================================
-- Sponsors
-- =====================================================================
create table public.sponsors (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  logo_url text,
  website text,
  tier text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.club_sponsors (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  sponsor_id uuid not null references public.sponsors(id) on delete cascade,
  unique (club_id, sponsor_id)
);

-- =====================================================================
-- Community
-- =====================================================================
create table public.whatsapp_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  region text,
  sport_id uuid references public.sports(id) on delete set null,
  invite_url text not null,
  members_estimate integer,
  verified boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.gallery_albums (
  id uuid primary key default gen_random_uuid(),
  club_id uuid references public.clubs(id) on delete cascade,
  session_id uuid references public.sessions(id) on delete cascade,
  title text not null,
  cover_url text,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.gallery_items (
  id uuid primary key default gen_random_uuid(),
  album_id uuid not null references public.gallery_albums(id) on delete cascade,
  uploader_id uuid not null references auth.users(id) on delete cascade,
  url text not null,
  caption text,
  is_video boolean not null default false,
  created_at timestamptz not null default now()
);

-- =====================================================================
-- Deen
-- =====================================================================
create table public.prayer_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  prayer_date date not null,
  prayer public.prayer_name not null,
  prayed_at timestamptz not null default now(),
  unique (user_id, prayer_date, prayer)
);
create index prayer_logs_user_date_idx on public.prayer_logs(user_id, prayer_date desc);

create table public.duas (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  title text not null,
  arabic text not null,
  transliteration text,
  meaning text,
  audio_url text,
  category text,
  created_at timestamptz not null default now()
);

create table public.quran_cards (
  id uuid primary key default gen_random_uuid(),
  ayah_ref text not null,
  arabic text not null,
  translation text not null,
  reflection text,
  theme text,
  created_at timestamptz not null default now()
);

-- =====================================================================
-- Notifications
-- =====================================================================
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null,
  title text not null,
  body text,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications(user_id, created_at desc);

-- =====================================================================
-- Enable RLS on all tables
-- =====================================================================
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.user_sports enable row level security;
alter table public.sports enable row level security;
alter table public.clubs enable row level security;
alter table public.club_members enable row level security;
alter table public.sessions enable row level security;
alter table public.session_participants enable row level security;
alter table public.session_chat_messages enable row level security;
alter table public.tournaments enable row level security;
alter table public.tournament_matches enable row level security;
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.product_images enable row level security;
alter table public.reviews enable row level security;
alter table public.carts enable row level security;
alter table public.cart_items enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payments enable row level security;
alter table public.sponsors enable row level security;
alter table public.club_sponsors enable row level security;
alter table public.whatsapp_groups enable row level security;
alter table public.gallery_albums enable row level security;
alter table public.gallery_items enable row level security;
alter table public.prayer_logs enable row level security;
alter table public.duas enable row level security;
alter table public.quran_cards enable row level security;
alter table public.notifications enable row level security;

-- =====================================================================
-- Policies
-- =====================================================================

-- Profiles: anyone authed can read; user can update own; admin can do all
create policy "profiles read" on public.profiles for select to authenticated using (true);
create policy "profiles update self" on public.profiles for update to authenticated using (auth.uid() = id);
create policy "profiles admin all" on public.profiles for all to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));

-- user_roles: user can see own; only admins manage
create policy "roles read self" on public.user_roles for select to authenticated using (user_id = auth.uid() or public.has_role(auth.uid(),'admin'));
create policy "roles admin manage" on public.user_roles for all to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));

-- user_sports
create policy "user_sports read" on public.user_sports for select to authenticated using (true);
create policy "user_sports manage own" on public.user_sports for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- sports: read all, admin write
create policy "sports read" on public.sports for select to authenticated using (true);
create policy "sports admin write" on public.sports for all to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));

-- clubs
create policy "clubs read" on public.clubs for select to authenticated using (true);
create policy "clubs insert own" on public.clubs for insert to authenticated with check (owner_id = auth.uid());
create policy "clubs update admins" on public.clubs for update to authenticated using (public.is_club_admin(id, auth.uid()) or public.has_role(auth.uid(),'admin'));
create policy "clubs delete owner" on public.clubs for delete to authenticated using (owner_id = auth.uid() or public.has_role(auth.uid(),'admin'));

-- club_members
create policy "club_members read" on public.club_members for select to authenticated using (true);
create policy "club_members self join" on public.club_members for insert to authenticated with check (user_id = auth.uid() or public.is_club_admin(club_id, auth.uid()));
create policy "club_members admins manage" on public.club_members for update to authenticated using (public.is_club_admin(club_id, auth.uid()) or public.has_role(auth.uid(),'admin'));
create policy "club_members self leave" on public.club_members for delete to authenticated using (user_id = auth.uid() or public.is_club_admin(club_id, auth.uid()));

-- sessions
create policy "sessions read public" on public.sessions for select to authenticated using (
  visibility = 'public'
  or host_id = auth.uid()
  or public.is_session_participant(id, auth.uid())
  or (club_id is not null and public.is_club_member(club_id, auth.uid()))
  or public.has_role(auth.uid(),'admin')
);
create policy "sessions insert host" on public.sessions for insert to authenticated with check (host_id = auth.uid());
create policy "sessions update host" on public.sessions for update to authenticated using (host_id = auth.uid() or public.has_role(auth.uid(),'admin'));
create policy "sessions delete host" on public.sessions for delete to authenticated using (host_id = auth.uid() or public.has_role(auth.uid(),'admin'));

-- session_participants
create policy "participants read" on public.session_participants for select to authenticated using (true);
create policy "participants self join" on public.session_participants for insert to authenticated with check (user_id = auth.uid());
create policy "participants self leave" on public.session_participants for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "participants self delete" on public.session_participants for delete to authenticated using (user_id = auth.uid());

-- session_chat: only joined participants and host can read/write
create policy "chat read participants" on public.session_chat_messages for select to authenticated using (
  public.is_session_participant(session_id, auth.uid())
  or exists (select 1 from public.sessions s where s.id = session_id and s.host_id = auth.uid())
);
create policy "chat send participants" on public.session_chat_messages for insert to authenticated with check (
  user_id = auth.uid() and (
    public.is_session_participant(session_id, auth.uid())
    or exists (select 1 from public.sessions s where s.id = session_id and s.host_id = auth.uid())
  )
);
create policy "chat delete own" on public.session_chat_messages for delete to authenticated using (user_id = auth.uid());

-- tournaments
create policy "tournaments read" on public.tournaments for select to authenticated using (true);
create policy "tournaments insert club admin" on public.tournaments for insert to authenticated with check (
  created_by = auth.uid() and (club_id is null or public.is_club_admin(club_id, auth.uid()))
);
create policy "tournaments update club admin" on public.tournaments for update to authenticated using (
  created_by = auth.uid() or (club_id is not null and public.is_club_admin(club_id, auth.uid())) or public.has_role(auth.uid(),'admin')
);
create policy "tournaments delete club admin" on public.tournaments for delete to authenticated using (
  created_by = auth.uid() or (club_id is not null and public.is_club_admin(club_id, auth.uid())) or public.has_role(auth.uid(),'admin')
);

create policy "matches read" on public.tournament_matches for select to authenticated using (true);
create policy "matches admin manage" on public.tournament_matches for all to authenticated using (
  exists (
    select 1 from public.tournaments t
    where t.id = tournament_id
      and (t.created_by = auth.uid() or (t.club_id is not null and public.is_club_admin(t.club_id, auth.uid())))
  ) or public.has_role(auth.uid(),'admin')
) with check (
  exists (
    select 1 from public.tournaments t
    where t.id = tournament_id
      and (t.created_by = auth.uid() or (t.club_id is not null and public.is_club_admin(t.club_id, auth.uid())))
  ) or public.has_role(auth.uid(),'admin')
);

-- store: read public; admin write
create policy "products read" on public.products for select to authenticated using (true);
create policy "products admin write" on public.products for all to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));
create policy "variants read" on public.product_variants for select to authenticated using (true);
create policy "variants admin write" on public.product_variants for all to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));
create policy "images read" on public.product_images for select to authenticated using (true);
create policy "images admin write" on public.product_images for all to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));

create policy "reviews read" on public.reviews for select to authenticated using (true);
create policy "reviews insert own" on public.reviews for insert to authenticated with check (user_id = auth.uid());
create policy "reviews update own" on public.reviews for update to authenticated using (user_id = auth.uid());
create policy "reviews delete own" on public.reviews for delete to authenticated using (user_id = auth.uid() or public.has_role(auth.uid(),'admin'));

-- cart/orders/payments: strictly own
create policy "cart own" on public.carts for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "cart_items own" on public.cart_items for all to authenticated using (
  exists (select 1 from public.carts c where c.id = cart_id and c.user_id = auth.uid())
) with check (
  exists (select 1 from public.carts c where c.id = cart_id and c.user_id = auth.uid())
);
create policy "orders read own" on public.orders for select to authenticated using (user_id = auth.uid() or public.has_role(auth.uid(),'admin'));
create policy "orders insert own" on public.orders for insert to authenticated with check (user_id = auth.uid());
create policy "orders update admin" on public.orders for update to authenticated using (public.has_role(auth.uid(),'admin'));
create policy "order_items read own" on public.order_items for select to authenticated using (
  exists (select 1 from public.orders o where o.id = order_id and (o.user_id = auth.uid() or public.has_role(auth.uid(),'admin')))
);
create policy "order_items insert own" on public.order_items for insert to authenticated with check (
  exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid())
);
create policy "payments read own" on public.payments for select to authenticated using (user_id = auth.uid() or public.has_role(auth.uid(),'admin'));
create policy "payments insert own" on public.payments for insert to authenticated with check (user_id = auth.uid());

-- sponsors
create policy "sponsors read" on public.sponsors for select to authenticated using (true);
create policy "sponsors admin" on public.sponsors for all to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));
create policy "club_sponsors read" on public.club_sponsors for select to authenticated using (true);
create policy "club_sponsors club admin" on public.club_sponsors for all to authenticated using (public.is_club_admin(club_id, auth.uid()) or public.has_role(auth.uid(),'admin')) with check (public.is_club_admin(club_id, auth.uid()) or public.has_role(auth.uid(),'admin'));

-- community
create policy "wa read" on public.whatsapp_groups for select to authenticated using (true);
create policy "wa insert authed" on public.whatsapp_groups for insert to authenticated with check (created_by = auth.uid());
create policy "wa update admin" on public.whatsapp_groups for update to authenticated using (public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'moderator'));
create policy "wa delete admin" on public.whatsapp_groups for delete to authenticated using (public.has_role(auth.uid(),'admin'));

create policy "albums read" on public.gallery_albums for select to authenticated using (true);
create policy "albums insert own" on public.gallery_albums for insert to authenticated with check (created_by = auth.uid());
create policy "albums update creator" on public.gallery_albums for update to authenticated using (created_by = auth.uid() or (club_id is not null and public.is_club_admin(club_id, auth.uid())));
create policy "albums delete creator" on public.gallery_albums for delete to authenticated using (created_by = auth.uid() or public.has_role(auth.uid(),'admin'));

create policy "items read" on public.gallery_items for select to authenticated using (true);
create policy "items insert own" on public.gallery_items for insert to authenticated with check (uploader_id = auth.uid());
create policy "items delete own" on public.gallery_items for delete to authenticated using (uploader_id = auth.uid() or public.has_role(auth.uid(),'admin'));

-- deen
create policy "prayer own" on public.prayer_logs for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "duas read" on public.duas for select to authenticated using (true);
create policy "duas admin" on public.duas for all to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));
create policy "quran read" on public.quran_cards for select to authenticated using (true);
create policy "quran admin" on public.quran_cards for all to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));

-- notifications: only own
create policy "notif read own" on public.notifications for select to authenticated using (user_id = auth.uid());
create policy "notif update own" on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "notif delete own" on public.notifications for delete to authenticated using (user_id = auth.uid());
-- inserts performed server-side via service role

-- =====================================================================
-- Realtime
-- =====================================================================
alter publication supabase_realtime add table public.session_chat_messages;
alter publication supabase_realtime add table public.session_participants;
alter publication supabase_realtime add table public.notifications;
alter publication supabase_realtime add table public.tournament_matches;

-- =====================================================================
-- Seed master data
-- =====================================================================
insert into public.sports (slug, name, icon) values
  ('football', 'Football', '⚽'),
  ('futsal', 'Futsal', '🥅'),
  ('basketball', 'Basketball', '🏀'),
  ('badminton', 'Badminton', '🏸'),
  ('running', 'Running', '🏃'),
  ('cycling', 'Cycling', '🚴')
on conflict (slug) do nothing;

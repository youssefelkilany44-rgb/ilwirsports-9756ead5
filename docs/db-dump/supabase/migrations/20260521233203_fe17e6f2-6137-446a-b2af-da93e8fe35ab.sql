create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end; $$;

create type public.friendship_status as enum ('pending', 'accepted', 'blocked');

create table public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users(id) on delete cascade,
  addressee_id uuid not null references auth.users(id) on delete cascade,
  status public.friendship_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint friendships_no_self check (requester_id <> addressee_id),
  constraint friendships_unique_pair unique (requester_id, addressee_id)
);
create index idx_friendships_requester on public.friendships(requester_id, status);
create index idx_friendships_addressee on public.friendships(addressee_id, status);
alter table public.friendships enable row level security;
create policy "friendships_select" on public.friendships for select
  using (auth.uid() = requester_id or auth.uid() = addressee_id);
create policy "friendships_insert" on public.friendships for insert
  with check (auth.uid() = requester_id);
create policy "friendships_update" on public.friendships for update
  using (auth.uid() = requester_id or auth.uid() = addressee_id);
create policy "friendships_delete" on public.friendships for delete
  using (auth.uid() = requester_id or auth.uid() = addressee_id);
create trigger trg_friendships_updated_at before update on public.friendships
  for each row execute function public.set_updated_at();

create table public.follows (
  follower_id uuid not null references auth.users(id) on delete cascade,
  followee_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followee_id),
  constraint follows_no_self check (follower_id <> followee_id)
);
create index idx_follows_followee on public.follows(followee_id);
alter table public.follows enable row level security;
create policy "follows_select_all" on public.follows for select using (true);
create policy "follows_insert_own" on public.follows for insert with check (auth.uid() = follower_id);
create policy "follows_delete_own" on public.follows for delete using (auth.uid() = follower_id);

create table public.user_presence (
  user_id uuid primary key references auth.users(id) on delete cascade,
  last_seen_at timestamptz not null default now(),
  status text not null default 'online',
  updated_at timestamptz not null default now()
);
create index idx_user_presence_last_seen on public.user_presence(last_seen_at desc);
alter table public.user_presence enable row level security;
create policy "presence_select_all" on public.user_presence for select using (true);
create policy "presence_insert_own" on public.user_presence for insert with check (auth.uid() = user_id);
create policy "presence_update_own" on public.user_presence for update using (auth.uid() = user_id);

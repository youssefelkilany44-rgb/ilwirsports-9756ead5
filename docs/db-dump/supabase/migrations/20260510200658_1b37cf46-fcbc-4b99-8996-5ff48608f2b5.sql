
create table if not exists public.analytics_events (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  props jsonb not null default '{}'::jsonb,
  user_id uuid references auth.users(id) on delete set null,
  session_id text,
  path text,
  created_at timestamptz not null default now()
);

create index if not exists analytics_events_name_idx on public.analytics_events(name);
create index if not exists analytics_events_user_idx on public.analytics_events(user_id);
create index if not exists analytics_events_created_idx on public.analytics_events(created_at desc);

alter table public.analytics_events enable row level security;

drop policy if exists "analytics insert anyone" on public.analytics_events;
create policy "analytics insert anyone"
  on public.analytics_events for insert
  to anon, authenticated
  with check (true);

drop policy if exists "analytics admin read" on public.analytics_events;
create policy "analytics admin read"
  on public.analytics_events for select
  to authenticated
  using (public.has_role(auth.uid(), 'admin'::public.app_role));

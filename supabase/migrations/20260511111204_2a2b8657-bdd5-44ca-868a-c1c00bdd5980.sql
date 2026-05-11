
create table if not exists public.client_errors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  session_id text,
  route text,
  source text,
  message text not null,
  stack text,
  user_agent text,
  context jsonb default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.client_errors enable row level security;

create policy "users can insert their own errors"
  on public.client_errors for insert
  to authenticated, anon
  with check (user_id is null or user_id = auth.uid());

create policy "staff can read errors"
  on public.client_errors for select
  to authenticated
  using (public.is_staff(auth.uid()));

create index if not exists idx_client_errors_created_at on public.client_errors (created_at desc);
create index if not exists idx_client_errors_user on public.client_errors (user_id);

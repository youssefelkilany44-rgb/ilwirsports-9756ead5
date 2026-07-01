
-- Feature flag row (default OFF).
insert into public.feature_flags (key, enabled, status, title, message)
values ('ai_calls', false, 'coming_soon', 'AI Confirm Calls',
        'ILWIR will call players who don''t reply, so you never chase anyone.')
on conflict (key) do nothing;

-- Singleton config table.
create table if not exists public.ai_call_config (
  id text primary key default 'default',
  voice text not null default 'maya',
  script_template text not null default
    'You are ILWIR''s friendly assistant. Start with "Assalamu alaikum {playerName}". Ask warmly: "Are you playing {sport} at {time} tonight at {venue}? Say yes, no, or running late." Wait for their answer, then say: "Come 5 minutes early — no ego, just ILWIR." Respond in the language you are spoken to (English or Malay — code-switch naturally). Keep the whole call under 45 seconds.',
  marketing_line text not null default '',
  marketing_enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id),
  constraint ai_call_config_single check (id = 'default'),
  constraint ai_call_config_marketing_len check (char_length(marketing_line) <= 140)
);

grant select, insert, update on public.ai_call_config to authenticated;
grant all on public.ai_call_config to service_role;

alter table public.ai_call_config enable row level security;

drop policy if exists "ai_call_config admin read" on public.ai_call_config;
create policy "ai_call_config admin read" on public.ai_call_config
  for select to authenticated
  using (public.has_role(auth.uid(), 'admin'));

drop policy if exists "ai_call_config admin write" on public.ai_call_config;
create policy "ai_call_config admin write" on public.ai_call_config
  for all to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

insert into public.ai_call_config (id) values ('default')
on conflict (id) do nothing;

-- Admin test call log (isolated from real session_call_attempts).
create table if not exists public.admin_test_calls (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references auth.users(id) on delete cascade,
  phone text not null,
  voice text,
  status text not null default 'calling',
  answer text,
  summary text,
  transcript text,
  bland_call_id text,
  duration_seconds integer,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists admin_test_calls_admin_id_created_at_idx
  on public.admin_test_calls (admin_id, created_at desc);
create index if not exists admin_test_calls_bland_call_id_idx
  on public.admin_test_calls (bland_call_id);

grant select, insert, update on public.admin_test_calls to authenticated;
grant all on public.admin_test_calls to service_role;

alter table public.admin_test_calls enable row level security;

drop policy if exists "admin_test_calls admin read" on public.admin_test_calls;
create policy "admin_test_calls admin read" on public.admin_test_calls
  for select to authenticated
  using (public.has_role(auth.uid(), 'admin'));

drop policy if exists "admin_test_calls admin insert" on public.admin_test_calls;
create policy "admin_test_calls admin insert" on public.admin_test_calls
  for insert to authenticated
  with check (public.has_role(auth.uid(), 'admin') and admin_id = auth.uid());

drop policy if exists "admin_test_calls admin update" on public.admin_test_calls;
create policy "admin_test_calls admin update" on public.admin_test_calls
  for update to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

create or replace function public.tg_ai_call_config_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end $$;

drop trigger if exists ai_call_config_touch on public.ai_call_config;
create trigger ai_call_config_touch before update on public.ai_call_config
  for each row execute function public.tg_ai_call_config_updated_at();

drop trigger if exists admin_test_calls_touch on public.admin_test_calls;
create trigger admin_test_calls_touch before update on public.admin_test_calls
  for each row execute function public.tg_ai_call_config_updated_at();

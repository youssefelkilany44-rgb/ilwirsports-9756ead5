-- Shared last-complete Match Centre snapshot so any Worker isolate/colo can
-- answer the /match-centre SSR loader quickly instead of racing TheSportsDB.
create table if not exists public.match_centre_snapshot (
  id text primary key,
  payload jsonb not null,
  saved_at timestamptz not null default now()
);

alter table public.match_centre_snapshot enable row level security;
revoke all on table public.match_centre_snapshot from anon, authenticated;
grant select, insert, update on table public.match_centre_snapshot to service_role;

comment on table public.match_centre_snapshot is 'Last complete Match Centre payload from TheSportsDB, shared across Worker isolates so SSR can answer fast.';

notify pgrst, 'reload schema';


alter table public.client_errors
  add column if not exists dedupe_key text,
  add column if not exists occurrences integer not null default 1,
  add column if not exists first_seen_at timestamptz not null default now(),
  add column if not exists last_seen_at timestamptz not null default now();

-- Backfill dedupe_key for existing rows
update public.client_errors
  set dedupe_key = coalesce(source, 'unknown') || '::' ||
                   substr(coalesce(message, ''), 1, 200)
  where dedupe_key is null;

create unique index if not exists client_errors_dedupe_key_uidx
  on public.client_errors (dedupe_key);

create index if not exists client_errors_route_idx on public.client_errors (route);
create index if not exists client_errors_last_seen_idx on public.client_errors (last_seen_at desc);

-- Aggregating insert: upsert on dedupe_key, bump occurrences and last_seen_at.
create or replace function public.report_client_error(
  _source text,
  _message text,
  _stack text default null,
  _route text default null,
  _user_agent text default null,
  _session_id text default null,
  _context jsonb default '{}'::jsonb,
  _dedupe_key text default null
) returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare _id uuid;
begin
  insert into public.client_errors (
    user_id, session_id, route, source, message, stack, user_agent, context,
    dedupe_key, occurrences, first_seen_at, last_seen_at
  ) values (
    auth.uid(), _session_id, _route, _source,
    left(coalesce(_message,''), 2000),
    left(coalesce(_stack,''), 8000),
    _user_agent, coalesce(_context, '{}'::jsonb),
    coalesce(_dedupe_key,
      coalesce(_source,'unknown') || '::' || substr(coalesce(_message,''),1,200)),
    1, now(), now()
  )
  on conflict (dedupe_key) do update set
    occurrences = client_errors.occurrences + 1,
    last_seen_at = now(),
    -- keep most recent stack/route/context for debugging
    stack = excluded.stack,
    route = excluded.route,
    user_agent = excluded.user_agent,
    context = excluded.context,
    user_id = coalesce(excluded.user_id, client_errors.user_id),
    session_id = coalesce(excluded.session_id, client_errors.session_id)
  returning id into _id;
  return _id;
end;
$$;

revoke all on function public.report_client_error(text, text, text, text, text, text, jsonb, text) from public;
grant execute on function public.report_client_error(text, text, text, text, text, text, jsonb, text)
  to authenticated, anon;

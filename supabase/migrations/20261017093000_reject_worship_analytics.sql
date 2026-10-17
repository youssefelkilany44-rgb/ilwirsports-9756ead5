-- 021 FR-042 — worship activity must never be instrumented.
-- Forward-only; owner applies after Phase C (OD-3), lock_timeout <= 8s.
-- The client already refuses these events before its buffer. This trigger is the
-- server-side write boundary: a direct PostgREST insert, an older client bundle
-- or a future feature cannot persist a worship path even if it tries.
set lock_timeout = '8s';

create or replace function public.reject_worship_analytics()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  normalized text;
  first_segment text;
begin
  normalized := coalesce(new.path, '');
  -- Strip a supported UI-language or registered market prefix (/ar/deen, /ar-sa/deen).
  first_segment := split_part(ltrim(normalized, '/'), '/', 1);
  if first_segment ~ '^(en|ms|ar|id|tr|ur|fr)(-[a-z]{2})?$' then
    -- Skip the leading slash AND the prefix segment: "/ar/deen" -> "/deen".
    normalized := substr(normalized, length(first_segment) + 2);
  end if;
  if normalized ~ '^/deen(/|$)' or normalized ~ '^/settings/barakah(/|$)'
     or new.name like 'prayer\_%' or new.name like 'deen.%' or new.name like 'barakah.%'
     or new.name = 'settings.barakah_toggled' then
    raise exception 'worship_analytics_forbidden' using errcode = '42501';
  end if;
  return new;
end $$;

revoke all on function public.reject_worship_analytics() from public, anon, authenticated;

drop trigger if exists reject_worship_analytics on public.analytics_events;
create trigger reject_worship_analytics
  before insert on public.analytics_events
  for each row execute function public.reject_worship_analytics();

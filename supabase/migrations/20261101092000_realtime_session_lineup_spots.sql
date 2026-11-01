set lock_timeout = '8s';

-- Under RLS, DELETE old records may contain only the primary key even with
-- full replica identity. The client reconciles the authoritative lineup.
alter table public.session_lineup_spots replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'session_lineup_spots'
  ) then
    execute 'alter publication supabase_realtime add table public.session_lineup_spots';
  end if;
end $$;

-- ============================================================================
-- Mirror of drizzle/migrations/0000_club_verification_audit_admin_read.sql
-- (Lovable bot, 2026-10-21, applied live by the platform; verified live 2026-10-22:
--  policy "Admins read club verification audit" exists, SELECT, authenticated).
--
-- The repo's migration source of truth is supabase/migrations (PGlite tests,
-- privilege baseline, Phase C apply). This file keeps that truth complete.
-- Idempotent: re-running it on the live DB is a no-op.
-- ============================================================================
set lock_timeout = '8s';

drop policy if exists "Public read club verification audit" on public.club_verification_audit;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'club_verification_audit'
      and policyname = 'Admins read club verification audit'
  ) then
    create policy "Admins read club verification audit" on public.club_verification_audit
      for select to authenticated
      using (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin'));
  end if;
end $$;

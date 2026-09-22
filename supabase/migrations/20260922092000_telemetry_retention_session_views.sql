-- ============================================================================
-- Telemetry retention: prune stale session_views (180-day retention).
--
-- POLICY (read before changing the windows below)
--
--   * Purged here — pure product telemetry, safe to age out:
--       session_views older than 180 days. Admin DAU/WAU/MAU reads a 30-day
--       window (admin-user-engagement.functions.ts); 180 days keeps a
--       generous trend buffer. No money, identity, or audit truth lost.
--   * NEVER purged by this or any sibling cleanup — legal / business /
--     security truth:
--       payment_audit_logs, payments, orders, xp_events, attendance_audit_log,
--       scan_audit_log, session_qr_scan_attempts, webhook_events,
--       membership_billing_intents, club_memberships, notifications,
--       notification_history, support_threads/messages, user_roles,
--       user_suspensions, storage_cleanup_audit.
--     Diagnostics already have their own bounded retention
--     (prune_client_error_occurrences, 60-day daily cron) — not duplicated.
--
-- WHAT THIS CHANGES
--
--   * prune_stale_session_views() — SECURITY DEFINER, deletes viewed_at older
--     than 180 days, returns the row count. EXECUTE revoked from
--     PUBLIC/anon/authenticated, granted to service_role only (same shape as
--     prune_client_error_occurrences).
--   * One-shot call at apply: clears the existing >180d backlog immediately.
--   * Daily cron (03:40) with unschedule-if-exists, guarded so the migration
--     still applies on hosts without pg_cron (CI/disposable Postgres).
--   * viewed_at-leading index so the nightly range delete (and the D30 admin
--     reads) never seq-scan. Existing composites lead with session_id/user_id
--     and cannot serve a bare viewed_at range.
--
-- SAFETY
--
--   * Deletes rows from ONE telemetry table, bounded by age. No other table
--     is named anywhere in this file (pinned by db-load-guards.test.ts).
--   * Re-runnable: the function is CREATE OR REPLACE, the index IF NOT
--     EXISTS, the cron job unscheduled before scheduling.
--   * No history edited.
-- ============================================================================

create index if not exists session_views_viewed_at_idx
  on public.session_views (viewed_at);

create or replace function public.prune_stale_session_views()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare _n integer;
begin
  delete from public.session_views
   where viewed_at < now() - interval '180 days';
  get diagnostics _n = row_count;
  return _n;
end;
$$;

revoke execute on function public.prune_stale_session_views() from public, anon, authenticated;
grant execute on function public.prune_stale_session_views() to service_role;

-- One-shot: clear the existing backlog at apply time.
select public.prune_stale_session_views();

-- Nightly: keep the table bounded from here on.
do $cron$
declare _jobid bigint;
begin
  if to_regclass('cron.job') is null then
    raise notice 'pg_cron absent — skipping prune-stale-session-views schedule (one-shot already ran)';
    return;
  end if;
  select jobid into _jobid from cron.job where jobname = 'prune-stale-session-views-daily';
  if _jobid is not null then perform cron.unschedule(_jobid); end if;
  perform cron.schedule(
    'prune-stale-session-views-daily',
    '40 3 * * *',
    $$ select public.prune_stale_session_views(); $$
  );
end $cron$;

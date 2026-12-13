-- F74 - make session status true: backfill past rows, then advance it on a clock.
--
-- WHY. 42 of 43 past sessions still read 'scheduled' (35) or 'live' (7); one reads
-- 'completed'. No player-facing live badge or list reads the column (every one is
-- clock-derived or filters on end_at), so nothing looks wrong on a session card. The
-- cost is elsewhere: the public review page's trust counts - hosted_completed and
-- venue_prior_completed in src/lib/session-review/public-matchday-facts.server.ts:65,71 -
-- count status = 'completed', so a host with 33 past games shows 1, on a page a stranger
-- reads to decide whether to trust them.
--
-- MEASURED EFFECT (production, read at 18:00 MYT on 2026-12-13):
--   sessions with status = 'completed'        1  ->  43
--   rows flipped by the backfill                 ->  42 (35 scheduled + 7 live)
--   host c4e67932 past sessions shown complete  1  ->  33
--   the other five hosts (5, 2, 1, 1, 1 past)   0  ->  their real counts
--   past rows a series cancel could still target 9 -> 0
--
-- ADMIN CHECK DONE BEFORE WRITING THIS, because 42 rows changing meaning is a surprise if
-- any report treats 'completed' as "awaiting settlement". All four read clean:
--   admin-analytics.functions.ts  - 'completed' there is profiles.onboarded, not sessions
--   admin-competitions-hub.functions.ts - completed_at is on tournaments, not sessions
--   mcp/tools/admin-sessions.ts   - status is a staff filter parameter only, no logic
--   admin-live-globe.functions.ts - status is participant and order status, not session
--
-- WHAT IS NOT CHANGED: 'cancelled' is never touched; nothing with a future end_at is
-- touched; no player-facing surface changes behaviour, because all of them are
-- clock-derived (PremiumSessionCard.tsx:500, SessionDetailParts.tsx:404, the My Sessions
-- buckets in sessions-mine.functions.ts:55-110) and discover filters end_at before status
-- (sessions.functions.ts:1657-1660). Reviews are gated on end_at, not status
-- (session-reviews.functions.ts:33,98), so this neither opens nor closes reviewing.
--
-- ROLLBACK: the snapshot table below is the only way back, because status is not
-- recoverable from the row once overwritten. Keep it.

-- 1. Snapshot first.
create table if not exists public.session_status_backfill_20261213 as
select id, status as prev_status, now() as captured_at
from public.sessions
where end_at < now() and status in ('scheduled', 'live');

-- 2. Backfill. Past rows only, the two stale statuses only.
update public.sessions
   set status = 'completed'
 where end_at < now()
   and status in ('scheduled', 'live');

-- 3. The clock, so it never drifts again.
create or replace function public.advance_session_statuses()
returns table(started integer, completed integer)
language plpgsql security definer set search_path = public
as $$
declare v_started int := 0; v_completed int := 0;
begin
  update public.sessions set status = 'live'
   where status = 'scheduled' and start_at <= now() and end_at > now();
  get diagnostics v_started = row_count;

  update public.sessions set status = 'completed'
   where status in ('scheduled', 'live') and end_at <= now();
  get diagnostics v_completed = row_count;

  return query select v_started, v_completed;
end $$;

revoke all on function public.advance_session_statuses() from public, anon, authenticated;
grant execute on function public.advance_session_statuses() to service_role;

-- 4. Schedule it. Ten minutes: no live badge reads this column, so a ten-minute lag costs
--    nothing, and the sweep stays a small, predictable write. Guarded and re-runnable in
--    the same shape as the monthly boost job.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'advance-session-statuses') then
      perform cron.unschedule('advance-session-statuses');
    end if;
    perform cron.schedule(
      'advance-session-statuses',
      '*/10 * * * *',
      $cron$ select public.advance_session_statuses(); $cron$
    );
  end if;
end $$;

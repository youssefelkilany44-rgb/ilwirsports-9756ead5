-- Referral reward settles when the friend actually plays.
--
-- Before this, redeemReferral paid the referrer's milestone ladder the moment a
-- new account redeemed a link. Nothing tied the referee to the referrer - no
-- proof of a share, no device, no phone, no payment, no activity - so ten
-- throwaway signups run through one link paid 81 days of paid membership
-- (ladder 1/3/5/10 = 7 + 30 + 14 + 30). The referee's own 7-day trial is
-- unchanged and stays immediate: startTrial gives every new account that anyway.
--
-- The signal that a referral is real is that the friend turns up to a session
-- somebody else hosts. That flip happens through several guarded paths - self QR,
-- rotating code, host scan, player code, review approval - so this settles in ONE
-- place, a trigger on the attendance write, rather than in six call sites where a
-- future path could quietly skip it.
--
-- Money is still paid by grant_membership_days(), and referral_milestone_grants
-- keeps (referrer_id, milestone) unique, so this is safe to run any number of
-- times: exactly one grant per referrer per rung, ever.
--
-- A referee attending a session they host themselves does not count, so a farmer
-- cannot self-deal a free session into a reward.

create or replace function public.settle_referral_milestones(_referee uuid)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  _referrer uuid;
  _n        int;
  _m        int;
  _tier     text;
  _days     int;
  _paid     int := 0;
begin
  select referrer_id into _referrer
    from public.referral_events
   where referee_id = _referee;

  if _referrer is null then
    return 0;
  end if;

  -- Qualification: the referee attended a session they did not host.
  if not exists (
    select 1
      from public.session_participants sp
      join public.sessions s on s.id = sp.session_id
     where sp.user_id = _referee
       and sp.status = 'attended'
       and s.host_id is distinct from _referee
  ) then
    return 0;
  end if;

  select count(*) into _n
    from public.referral_events
   where referrer_id = _referrer;

  foreach _m in array array[1, 3, 5, 10] loop
    exit when _m > _n;
    _tier := case when _m = 10 then 'pro' else 'plus' end;
    _days := case _m when 1 then 7 when 3 then 30 when 5 then 14 else 30 end;

    -- Atomic claim: only the statement that actually inserts proceeds to grant.
    insert into public.referral_milestone_grants (referrer_id, milestone)
    values (_referrer, _m)
    on conflict (referrer_id, milestone) do nothing;

    if found then
      -- Dynamic SQL on purpose: grant_membership_days' _tier parameter may be an
      -- enum rather than text, and a literal call lets Postgres coerce it exactly
      -- as PostgREST does today. The values are internal, never user input.
      execute format(
        'select public.grant_membership_days(%L::uuid, %L, %s, %L)',
        _referrer, _tier, _days, 'referral_milestone_' || _m::text
      );
      update public.referral_events
         set referrer_rewarded = true,
             milestone_paid    = _n
       where referee_id = _referee;
      _paid := _paid + 1;
    end if;
  end loop;

  return _paid;
end $$;

revoke execute on function public.settle_referral_milestones(uuid) from public, anon, authenticated;
grant execute on function public.settle_referral_milestones(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- The same gate for XP, because XP is the same leak in a different currency.
--
-- `record_share_referral` paid the sharer 5 XP the moment any signed-in account
-- called it with a share token, plus a 10 XP community-builder bonus every third
-- join. The joiner never had to join the session, be new, or turn up: one account
-- calling ten times with ten throwaway accounts was 50 XP plus bonuses, and those
-- joins also drive the soc_seed / soc_network / soc_viral / soc_leader badges.
-- A farmed profile is a credibility problem even when no money moves.
--
-- So the join row is still recorded at redeem (it is the referral record), and the
-- XP is paid here, on the attendance flip, for the joins that became real players.
-- award_xp() is idempotent on (user_id, reason, ref_type, ref_id), and the ref_id
-- is the share_referral_joins row, so re-running is safe.
-- ---------------------------------------------------------------------------

create or replace function public.record_share_referral(_token text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  _uid uuid := auth.uid();
  _share record;
  _inserted boolean := false;
  _ref_id uuid;
begin
  if _uid is null then raise exception 'Not authenticated'; end if;
  if _token is null or length(_token) < 8 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_token');
  end if;

  select id, sharer_user_id, session_id into _share
    from public.player_shares where token = _token limit 1;
  if _share.id is null then
    return jsonb_build_object('ok', false, 'reason', 'unknown_token');
  end if;
  if _share.sharer_user_id = _uid then
    return jsonb_build_object('ok', true, 'self', true, 'session_id', _share.session_id);
  end if;

  -- Share links from players who left or were removed no longer earn rewards.
  if exists (
    select 1 from public.session_participants sp
     where sp.session_id = _share.session_id
       and sp.user_id = _share.sharer_user_id
       and sp.status::text in ('left', 'kicked')
  ) then
    return jsonb_build_object('ok', true, 'recorded', false, 'reason', 'sharer_inactive', 'session_id', _share.session_id);
  end if;

  insert into public.share_referral_joins(share_id, sharer_user_id, joined_user_id, session_id)
  values (_share.id, _share.sharer_user_id, _uid, _share.session_id)
  on conflict (share_id, joined_user_id) do nothing
  returning id into _ref_id;

  _inserted := _ref_id is not null;

  -- XP is deliberately NOT awarded here. settle_share_referral_xp() pays it when
  -- this player is marked attended at the shared session.
  return jsonb_build_object('ok', true, 'recorded', _inserted, 'session_id', _share.session_id);
end;
$function$;

create or replace function public.settle_share_referral_xp(_joined_user uuid)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  _row   record;
  _paid  int := 0;
  _total int;
begin
  for _row in
    select j.id, j.sharer_user_id, j.session_id, j.created_at
      from public.share_referral_joins j
      join public.session_participants sp
        on sp.session_id = j.session_id and sp.user_id = j.joined_user_id
      join public.sessions s on s.id = j.session_id
     where j.joined_user_id = _joined_user
       and sp.status = 'attended'
       and s.host_id is distinct from j.joined_user_id
  loop
    perform public.award_xp(
      _row.sharer_user_id, 5, 'share_referral_join'::xp_reason,
      'share_referral', _row.id,
      jsonb_build_object('share_session', _row.session_id, 'joined_user', _joined_user)
    );
    _paid := _paid + 1;

    -- Community-builder bonus every third PLAYED referral, not every third signup.
    -- The rank is this row's position among the sharer's attended joins, so exactly
    -- one row per multiple of three pays the bonus. A plain "count % 3 = 0" test
    -- would pay again for every other row settled while the count sits on a
    -- multiple, which is an over-payment the original never had.
    select count(*) into _total
      from public.share_referral_joins j2
      join public.session_participants sp2
        on sp2.session_id = j2.session_id and sp2.user_id = j2.joined_user_id
     where j2.sharer_user_id = _row.sharer_user_id
       and sp2.status = 'attended'
       and (j2.created_at, j2.id) <= (_row.created_at, _row.id);
    if _total > 0 and _total % 3 = 0 then
      perform public.award_xp(
        _row.sharer_user_id, 10, 'community_builder_bonus'::xp_reason,
        'community_builder', _row.id,
        jsonb_build_object('referrals', _total)
      );
    end if;
  end loop;

  return _paid;
end $$;

revoke execute on function public.settle_share_referral_xp(uuid) from public, anon, authenticated;
grant execute on function public.settle_share_referral_xp(uuid) to service_role;

create or replace function public.trg_settle_referral_on_attendance()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.status = 'attended' and old.status is distinct from 'attended' then
    begin
      perform public.settle_referral_milestones(new.user_id);
      perform public.settle_share_referral_xp(new.user_id);
    exception when others then
      -- A referral reward must never block an attendance write. But a failure that
      -- leaves no trace is indistinguishable from "no reward yet", which is the kind
      -- of silence that sits unnoticed for weeks - so the failure writes an admin
      -- audit row carrying the referee, the session and the error.
      raise warning 'settle_referral_milestones failed for %: %', new.user_id, sqlerrm;
      begin
        insert into public.admin_audit_log
          (actor_id, action, resource_type, resource_id, target_table, metadata)
        values
          ('00000000-0000-0000-0000-000000000000',
           'referral.settle_failed',
           'referral_events',
           new.user_id,
           'session_participants',
           jsonb_build_object(
             'referee_id', new.user_id,
             'session_id', new.session_id,
             'sqlstate',   sqlstate,
             'error',      sqlerrm));
      exception when others then
        -- Even the alert must never block attendance.
        raise warning 'referral settle alert could not be written: %', sqlerrm;
      end;
    end;
  end if;
  return new;
end $$;

drop trigger if exists trg_settle_referral_on_attendance on public.session_participants;
create trigger trg_settle_referral_on_attendance
  after update of status on public.session_participants
  for each row execute function public.trg_settle_referral_on_attendance();

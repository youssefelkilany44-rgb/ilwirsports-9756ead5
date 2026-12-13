-- The referral ladder must count friends who PLAYED, not friends who signed up.
--
-- 20261213131500 settled the ladder from a trigger on attendance, but the rung
-- it paid was chosen by counting every referral_events row for the referrer.
-- Live proof from the payout test on 2026-12-13: referrer 416366b3 had two
-- signups, only one of whom ever attended (the other, 7aa300e5, has no
-- attendance proof at all), and referral_events.milestone_paid came back 2.
-- With three signups the same line pays milestone 3 (30 days) on the strength
-- of one played friend, which is the 81-day signup farm this migration series
-- was written to close.
--
-- Only the counting query changes. The qualification gate above it, the ladder
-- values, the atomic (referrer_id, milestone) claim and grant_membership_days
-- are untouched, so this is safe to re-run: exactly one grant per rung, ever.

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

  -- Count the friends who actually turned up and played, not the signups.
  -- Signup count let one played friend cash every rung the referrer's signups
  -- had reached: three throwaway signups plus one real game paid milestone 3.
  select count(distinct re.referee_id) into _n
    from public.referral_events re
    join public.session_participants sp
      on sp.user_id = re.referee_id
     and sp.status = 'attended'
    join public.sessions s
      on s.id = sp.session_id
     and s.host_id is distinct from re.referee_id
   where re.referrer_id = _referrer;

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

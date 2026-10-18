-- 021 T029 / FR-015 — exact admin KPI aggregates (forward-only, idempotent).
-- Owner applies this after a catalog precheck (ADM-G5). The repo never applies it.
-- Server callers use the service role, where auth.uid() is NULL, so the verified admin is passed
-- explicitly as p_actor and re-checked here with the canonical has_role superset (admin + super_admin).
-- Both functions are executable by service_role only.
set lock_timeout = '8s';

-- Account truth: the cohort, its onboarding split and the observed-event count are computed in SQL,
-- never from a capped sample. Classification is applied in SQL too (`real` only unless the toggle is on).
create or replace function public.admin_account_truth(
  p_actor uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_include_internal boolean,
  p_recent_limit integer
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if p_actor is null or not public.has_role(p_actor, 'admin') then
    raise exception 'admin authority required' using errcode = '42501';
  end if;

  return (
    with window_profiles as (
      select p.id, p.display_name, p.username, p.created_at, p.onboarded, p.updated_at,
             c.account_kind::text as account_kind
      from public.profiles p
      left join public.account_classifications c on c.user_id = p.id
      where (p_from is null or p.created_at >= p_from)
        and (p_to is null or p.created_at <= p_to)
    ),
    cohort as (
      select * from window_profiles
      where p_include_internal or account_kind = 'real'
    ),
    observed as (
      select distinct e.user_id
      from public.analytics_events e
      where e.name = 'onboarding_completed'
        and (p_from is null or e.created_at >= p_from)
        and (p_to is null or e.created_at <= p_to)
        and e.user_id in (select id from cohort)
    ),
    recent as (
      select c.id, c.display_name, c.username, c.onboarded, c.created_at, c.updated_at,
             (c.id in (select user_id from observed)) as observed_event
      from cohort c
      order by c.created_at desc, c.id desc
      limit greatest(coalesce(p_recent_limit, 0), 0)
    )
    select jsonb_build_object(
      'total_in_window', (select count(*) from window_profiles),
      'accounts_created', (select count(*) from cohort),
      'onboarding_complete', (select count(*) from cohort where onboarded),
      'observed_onboarding_users', (select count(*) from observed),
      'unclassified_in_window', (select count(*) from window_profiles where account_kind is null),
      'recent', coalesce(
        (select jsonb_agg(to_jsonb(r) order by r.created_at desc, r.id desc) from recent r),
        '[]'::jsonb
      )
    )
  );
end;
$$;

-- Store overview totals: exact product breakdown and exact order count/gross over every row, never a
-- sample. The product predicates mirror summariseOverviewProducts (admin-store-overview.ts) exactly.
-- Staff set matches STORE_ROLES (admin, super_admin via the superset, store_manager).
create or replace function public.staff_store_overview_totals(p_actor uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if p_actor is null
     or not (public.has_role(p_actor, 'admin') or public.has_role(p_actor, 'store_manager')) then
    raise exception 'staff authority required' using errcode = '42501';
  end if;

  return (
    with p as (
      select
        count(*) as total,
        count(*) filter (where is_active is true
          and lower(coalesce(status, '')) = 'published' and archived_at is null) as live,
        count(*) filter (where lower(coalesce(status, '')) = 'published'
          and archived_at is null) as published,
        count(*) filter (where lower(coalesce(status, '')) = 'draft'
          and archived_at is null) as draft,
        count(*) filter (where archived_at is not null
          or lower(coalesce(status, '')) = 'archived') as archived
      from public.products
    ),
    o as (
      select count(*) as count, coalesce(sum(total_cents), 0) as gross_cents
      from public.orders
    )
    select jsonb_build_object(
      'products', jsonb_build_object(
        'total', p.total, 'live', p.live, 'published', p.published,
        'draft', p.draft, 'archived', p.archived
      ),
      'orders', jsonb_build_object('count', o.count, 'gross_cents', o.gross_cents)
    )
    from p, o
  );
end;
$$;

revoke all on function public.admin_account_truth(uuid, timestamptz, timestamptz, boolean, integer)
  from public, anon, authenticated;
grant execute on function public.admin_account_truth(uuid, timestamptz, timestamptz, boolean, integer)
  to service_role;

revoke all on function public.staff_store_overview_totals(uuid) from public, anon, authenticated;
grant execute on function public.staff_store_overview_totals(uuid) to service_role;

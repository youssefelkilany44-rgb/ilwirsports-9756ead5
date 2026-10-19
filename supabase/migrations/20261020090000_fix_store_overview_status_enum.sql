-- ============================================================================
-- Phase C follow-up (2026-10-20) — staff_store_overview_totals crashed live.
--
-- Defect: 20261017091000 wrote `lower(coalesce(status, ''))` against
-- public.products.status, which is the ENUM public.store_entity_status
-- (draft, scheduled, published, archived), not text. Postgres resolves the
-- coalesce to the enum type and casts '' to it:
--   ERROR 22P02 invalid input value for enum store_entity_status: ""
-- so the MCP admin_store_overview tool returned [overview_failed] for every
-- caller. The PGlite proof modelled status as text and missed it.
--
-- Fix: compare status::text. Same signature, same authority check, same
-- grants (service_role only). Forward-only; 20261017091000 is already applied.
-- ============================================================================
set lock_timeout = '8s';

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
          and lower(coalesce(status::text, '')) = 'published' and archived_at is null) as live,
        count(*) filter (where lower(coalesce(status::text, '')) = 'published'
          and archived_at is null) as published,
        count(*) filter (where lower(coalesce(status::text, '')) = 'draft'
          and archived_at is null) as draft,
        count(*) filter (where archived_at is not null
          or lower(coalesce(status::text, '')) = 'archived') as archived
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

revoke all on function public.staff_store_overview_totals(uuid) from public, anon, authenticated;
grant execute on function public.staff_store_overview_totals(uuid) to service_role;

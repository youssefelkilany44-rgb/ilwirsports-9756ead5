-- 021 FR-011 / FR-014: the database admin check must also be true for super_admin holders.
-- Forward-only. Signature, SECURITY DEFINER, search_path and the net grants are unchanged.
-- Scoped roles (store_manager, tournament_manager, moderator) keep exact-match semantics.
-- Owner applies this after Phase C with lock_timeout ≤ 8s (OD-3). Catalog ACL is read first (ADM-G1).
set lock_timeout = '8s';

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = _user_id
      and (
        role = _role
        or (_role = 'admin'::public.app_role and role = 'super_admin'::public.app_role)
      )
  )
$$;

-- Net grants re-asserted so the SECURITY DEFINER change carries an explicit revoke (review-diff R11).
revoke all on function public.has_role(uuid, public.app_role) from public;
grant execute on function public.has_role(uuid, public.app_role) to anon, authenticated;

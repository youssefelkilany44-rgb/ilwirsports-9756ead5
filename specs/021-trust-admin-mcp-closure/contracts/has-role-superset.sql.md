# Contract — `has_role` admin superset (FR-011, FR-014) · file `supabase/migrations/20261017090000_has_role_admin_superset.sql`

Current body (`20260510100008_38c3c6cc-…sql:44-51`): exact match `where user_id = _user_id and role = _role`.
Grants in force per repo: `grant execute on function public.has_role(uuid, public.app_role) to anon, authenticated;` (`20260813010000_store_prod_repair.sql:27`, after an earlier revoke in `20260510164804…sql:5`). Live ACL is **UNVERIFIED** (ADM-G1) — owner reads catalog before apply.

```sql
-- 021 FR-011: super_admin inherits admin in the DB role check. Other roles unchanged. Forward-only.
set lock_timeout = '8s';
begin;
create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = _user_id
      and (role = _role or (_role = 'admin'::public.app_role and role = 'super_admin'::public.app_role))
  )
$$;
-- Net grants unchanged (re-asserted so review-diff R11 sees an explicit revoke on a SECURITY DEFINER change).
revoke all on function public.has_role(uuid, public.app_role) from public;
grant execute on function public.has_role(uuid, public.app_role) to anon, authenticated;
commit;
```

Truth table the test must assert (role held → `has_role(uid, arg)`):
| held \ arg | admin | super_admin | store_manager | tournament_manager | moderator | user |
|---|---|---|---|---|---|---|
| admin | T | F | F | F | F | F |
| super_admin | **T** | T | F | F | F | F |
| store_manager | F | F | T | F | F | F |
| tournament_manager | F | F | F | T | F | F |
| moderator | F | F | F | F | T | F |
| user | F | F | F | F | F | T |

Rollback: re-create the exact-match body (copy of `20260510100008` lines 44-51) in a new forward migration.

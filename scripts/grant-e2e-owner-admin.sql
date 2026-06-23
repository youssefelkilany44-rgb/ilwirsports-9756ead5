-- One-time grant: promote the bell-badge E2E owner to the admin role so
-- the e2e-fixtures.functions.ts gate (`has_role(auth.uid(), 'admin')`)
-- passes for that user.
--
-- Usage:
--   1. Replace REPLACE_WITH_E2E_OWNER_EMAIL with the value stored in the
--      GitHub secret E2E_OWNER_EMAIL.
--   2. Run in the Supabase SQL editor OR via psql:
--        psql "$DATABASE_URL" -f scripts/grant-e2e-owner-admin.sql \
--          -v owner_email="'owner@example.com'"
--
-- Idempotent: re-running does nothing thanks to ON CONFLICT.

\set owner_email :owner_email

insert into public.user_roles (user_id, role)
select id, 'admin'::app_role
  from auth.users
 where email = :owner_email
on conflict (user_id, role) do nothing;

-- Verify
select u.email, r.role, r.id as role_row_id
  from auth.users u
  join public.user_roles r on r.user_id = u.id
 where u.email = :owner_email;

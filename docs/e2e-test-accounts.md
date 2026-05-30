# E2E Test Accounts for `npm run verify:data-access`

The verification script signs in as two real Supabase Auth users and exercises
read/write paths through RLS as both a normal user and an admin. You need to
create these accounts **once per environment** (local, staging, production
mirror) and store their credentials as CI secrets.

## Required env vars

| Variable | Used for |
|---|---|
| `VITE_SUPABASE_URL` / `SUPABASE_URL` | Supabase project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` / `SUPABASE_PUBLISHABLE_KEY` | Anon/publishable key |
| `NON_STAFF_E2E_EMAIL` | Normal user login |
| `NON_STAFF_E2E_PASSWORD` | Normal user password |
| `ADMIN_E2E_EMAIL` | Admin user login |
| `ADMIN_E2E_PASSWORD` | Admin user password |

Use **dedicated, non-personal emails** (e.g. `e2e-user@ilwirsports.app`,
`e2e-admin@ilwirsports.app`). Never reuse a real user's account.

---

## Step 1 — Create both auth users

Open **Lovable Cloud → Users → Add user** (or use the Supabase dashboard) and
create:

1. `e2e-user@ilwirsports.app` — strong random password, **Auto Confirm User: ON**
2. `e2e-admin@ilwirsports.app` — strong random password, **Auto Confirm User: ON**

Auto-confirm bypasses the email verification step so the script can sign in
immediately. Save both passwords in your password manager.

## Step 2 — Promote the admin account

Roles live in `public.user_roles` (never on `profiles`). Run this migration to
grant the admin role to the admin test account. Replace the email if you used
a different one.

```sql
-- Promote the E2E admin test user to the 'admin' role
insert into public.user_roles (user_id, role)
select u.id, 'admin'::public.app_role
from auth.users u
where u.email = 'e2e-admin@ilwirsports.app'
on conflict (user_id, role) do nothing;

-- Sanity check: the normal user must NOT have admin
delete from public.user_roles
where role = 'admin'
  and user_id = (select id from auth.users where email = 'e2e-user@ilwirsports.app');
```

> Run via the migration tool, not raw SQL in production. The `e2e-user`
> account intentionally has **no row** in `user_roles` so the verifier can
> confirm that admin-only endpoints reject normal users.

## Step 3 — Ensure profile rows exist

If your app requires a `public.profiles` row per user (most ILWIR tables FK to
it), the `handle_new_user` trigger should create one automatically when each
account was created in Step 1. Verify:

```sql
select u.email, p.id is not null as has_profile
from auth.users u
left join public.profiles p on p.user_id = u.id
where u.email in ('e2e-user@ilwirsports.app', 'e2e-admin@ilwirsports.app');
```

Both rows must show `has_profile = true`. If not, insert manually:

```sql
insert into public.profiles (user_id, display_name)
select id, split_part(email, '@', 1)
from auth.users
where email in ('e2e-user@ilwirsports.app', 'e2e-admin@ilwirsports.app')
on conflict (user_id) do nothing;
```

## Step 4 — Store credentials as secrets

### Locally (`.env.local`, gitignored)

```bash
NON_STAFF_E2E_EMAIL=e2e-user@ilwirsports.app
NON_STAFF_E2E_PASSWORD=...
ADMIN_E2E_EMAIL=e2e-admin@ilwirsports.app
ADMIN_E2E_PASSWORD=...
```

### In GitHub Actions

Add each variable as a **repository secret** (Settings → Secrets and variables
→ Actions). The `db-access-guard.yml` workflow reads them automatically.

## Step 5 — Run the verifier

```bash
npm run verify:data-access
```

Expected output: JSON report with one block per check, exit code `0`. Any
non-zero exit means a read/write path that should work for one role is
failing — inspect the failed check's table name and re-check its RLS policy
and grants.

## Rotating credentials

1. Update the password in Lovable Cloud → Users.
2. Update `NON_STAFF_E2E_PASSWORD` / `ADMIN_E2E_PASSWORD` in GitHub secrets.
3. Re-run the workflow to confirm.

Do **not** rotate by deleting and recreating the user — that changes the
`user_id` and breaks the role row and profile linkage.

# Database Access Recovery & Verification

This is the operating checklist for the current user/admin access incident.

## Current audit result

The latest generated audit in `/mnt/documents` found:

- **82 tables** with RLS enabled and **zero policies**.
- **0 tables** missing expected `authenticated` / `service_role` Data API grants.

That means the broad “permission denied” layer has mostly been repaired, but many user/admin flows can still fail because RLS has no rule allowing the logged-in user (or admin role) to read/write those tables.

Downloadable reports from this run:

- `db-rls-grants-audit-20260530T211132Z.html`
- `db-rls-grants-audit-20260530T211132Z.json`
- `db-rls-grants-audit-20260530T211132Z.csv`

## Why user/admin broke

A previous database recreation left many public tables with:

1. RLS enabled.
2. Data API grants repaired.
3. Original per-table RLS policies missing.

With RLS enabled and no policies, logged-in users are denied by default. Admin logic that depends on `user_roles`, admin audit tables, payments, support tables, store tables, or user-private tables can also fail unless those policies are restored.

## Safe recovery plan

The safest recovery is **not** to invent replacement policies table-by-table. Restore the last known-good History snapshot, then re-apply only the migrations that happened after that snapshot.

Checklist:

1. Open History and identify the last version where normal user flows and admin access both worked.
2. Restore that version to recover the original schema, grants, and RLS policies.
3. Re-apply only the later intentional changes:
   - admin redirect tracing tests/workflows/scripts,
   - current CI database guard scripts,
   - any app code changes after the snapshot that are not database policy rewrites.
4. Run the RLS/grants audit:

   ```bash
   node scripts/audit-db-rls-grants.mjs --out=db-audit-results
   ```

5. Run the user/admin access smoke checks:

   ```bash
   VITE_SUPABASE_URL=... \
   VITE_SUPABASE_PUBLISHABLE_KEY=... \
   NON_STAFF_E2E_EMAIL=... \
   NON_STAFF_E2E_PASSWORD=... \
   ADMIN_E2E_EMAIL=... \
   ADMIN_E2E_PASSWORD=... \
   node scripts/verify-user-admin-data-access.mjs
   ```

6. Run the admin redirect Playwright suite with `DEBUG_AUTH_REDIRECTS=1`.

## Quick verification checklist

### Normal user must pass

- Can sign in.
- Can read their own public profile.
- Can read/update their own private profile/preferences.
- Can create/delete a prayer log or equivalent self-owned row.
- Cannot see admin audit data.
- Does not get redirected to `/login` from admin flows; non-staff admin attempts end at `/admin/login` or a denied admin view.

### Admin/staff must pass

- Can sign in.
- `has_role(admin)` returns true for the seeded admin.
- Can read `user_roles` and admin diagnostics.
- Can read admin audit/support/payment/store admin signals expected by the app.
- Can access every `/admin` route without redirecting to `/admin/login`.

## CI guard

`.github/workflows/db-access-guard.yml` runs `scripts/audit-db-rls-grants.mjs` and fails when any public table has RLS enabled with zero policies or lacks expected effective grants for `authenticated` / `service_role`.

Configure the workflow with database connection secrets (`PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD`, or `DATABASE_URL`) so CI can query the schema.

# Runbook: `verify:data-access`

This runbook explains how to read the output of `npm run verify:data-access`,
how to compare local results with CI, and how to troubleshoot the most common
failures — missing env vars and service-role permission errors.

It pairs with:

- `scripts/verify-user-admin-data-access.mjs` — the verifier itself
- `scripts/provision-e2e-accounts.mjs` — creates / repairs the two test accounts
- `scripts/provision-and-verify.mjs` — one-shot wrapper (`npm run e2e:provision-and-verify`)
- `.github/workflows/db-access-guard.yml` — schema-side audit (RLS + grants)
- `.github/workflows/e2e-data-access.yml` — CI version of the provision+verify flow

---

## 1. Expected role checks output

`verify:data-access` runs two suites against the live database. Both must pass
for the script to exit `0`.

### NON_STAFF_E2E account (no admin role)

| Check                                                  | Expected |
| ------------------------------------------------------ | -------- |
| read own `profiles` row                                | ✅ pass  |
| read / update own `user_sport_prefs`                   | ✅ pass  |
| read public community feed                             | ✅ pass  |
| `select` from `admin_audit_log`                        | ❌ DENY  |
| `update` another user's `profiles` row                 | ❌ DENY  |
| `insert` into admin-only tables (announcements, …)     | ❌ DENY  |
| call `has_role(auth.uid(), 'admin')` → `false`         | ✅ pass  |

A NON_STAFF account that can read `admin_audit_log` or write to admin tables
is a **hard failure** — RLS or grants have regressed.

### ADMIN_E2E account (`user_roles.role = 'admin'`)

| Check                                                  | Expected |
| ------------------------------------------------------ | -------- |
| every NON_STAFF "must pass" check                      | ✅ pass  |
| `select` from `admin_audit_log`                        | ✅ pass  |
| `insert` / `update` on admin-managed tables            | ✅ pass  |
| call `has_role(auth.uid(), 'admin')` → `true`          | ✅ pass  |

An ADMIN account that gets DENIED on these admin paths means the admin role
binding or the policy's `has_role(...)` predicate has regressed.

### Reading the script output

Each line is formatted as:

```
[NON_STAFF] read own profile               PASS
[NON_STAFF] select admin_audit_log         PASS (denied as expected)
[ADMIN]     select admin_audit_log         PASS
[ADMIN]     update announcements           FAIL  reason=permission denied for table announcements
```

- `PASS` — the row-level outcome matched the expected matrix above.
- `FAIL` — the outcome did NOT match. The trailing `reason=` is the raw
  Postgres / PostgREST error so you can grep `pg_policies` or `\dp` for the
  offending object.

The script exits non-zero on any `FAIL`. CI uploads the captured stdout as
the `e2e-data-access-log` artifact.

---

## 2. Compare pass/fail locally vs CI

The local one-shot:

```bash
export SUPABASE_URL=...                 # https://<ref>.supabase.co
export SUPABASE_SERVICE_ROLE_KEY=...    # service role key (NEVER commit)
npm run e2e:provision-and-verify
```

This is the **same command CI runs** in `.github/workflows/e2e-data-access.yml`.
If the local exit code is `0` and CI fails (or vice versa), check in this
order:

1. **Schema drift.** Local DB may be on a different migration than CI's target.
   Run `npm run audit:db-access` locally and diff the JSON against the
   `db-access-guard-report` artifact from the failing CI run.
2. **Stale test accounts.** If you previously ran the provision script with a
   different password, your local env vars may be out of sync. Re-run
   `npm run provision:e2e-accounts` to reset both passwords and re-print the
   exact `export` lines.
3. **Different `SUPABASE_URL`.** Local pointing at a branch DB while CI hits
   production. Print both and compare:
   `echo "$SUPABASE_URL"` vs the CI step env block.

---

## 3. Migration-to-types checklist

Use this checklist any time a migration adds, removes, renames, or changes a
public table, view, materialized view, enum, RPC function, or grant/policy that
application code depends on. It prevents the schema drift that causes strict TS
errors like `TS2769` / `TS2345` when `src/integrations/supabase/types.ts` is
older than the live database schema.

1. **Apply migrations to the same database CI will test.** Confirm every pending
   migration has run before generating types; do not generate from an older or
   branch-only schema.
2. **Regenerate database types from the current schema.** Use the project type
   generation flow so `src/integrations/supabase/types.ts` reflects the live
   database objects.
3. **Review the type diff before committing.** The diff should correspond only
   to intentional migration changes. If tables/functions disappear from the
   generated types, stop and check whether a restore migration or grant/policy
   migration is missing.
4. **Run the schema-side audit.**
   ```bash
   npm run audit:db-access
   ```
   Fix any missing RLS, grants, view exposure, or `security_definer` findings
   before running the E2E verifier.
5. **Run the account verifier against fresh credentials.**
   ```bash
   npm run e2e:provision-and-verify
   ```
6. **Commit migrations and regenerated types together.** A PR that changes
   `supabase/migrations/**` without the matching `src/integrations/supabase/types.ts`
   update should fail CI.

CI enforces this checklist in `.github/workflows/typecheck.yml`: it regenerates
types from the current database schema and fails if they differ from the repo's
expected `src/integrations/supabase/types.ts`.

---

## 4. Troubleshooting

### Missing env vars

Symptom:

```
❌ SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set
```

Or, from the verifier itself:

```
❌ NON_STAFF_E2E_EMAIL / NON_STAFF_E2E_PASSWORD not set
```

Fix:

1. Service-role flow (recommended):
   ```bash
   export SUPABASE_URL=https://<ref>.supabase.co
   export SUPABASE_SERVICE_ROLE_KEY=<service-role-key>
   npm run e2e:provision-and-verify
   ```
   The wrapper will provision the accounts and forward
   `NON_STAFF_E2E_*` / `ADMIN_E2E_*` into the verifier automatically.

2. Manual flow:
   ```bash
   npm run provision:e2e-accounts                 # prints `export …` lines
   eval "$(npm run -s provision:e2e-accounts | grep ^export)"
   npm run verify:data-access
   ```

In CI, set these as repo secrets and they will be picked up by
`e2e-data-access.yml`:

- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` — required
- `NON_STAFF_E2E_EMAIL`, `NON_STAFF_E2E_PASSWORD` — optional override
- `ADMIN_E2E_EMAIL`, `ADMIN_E2E_PASSWORD` — optional override

### Service-role permission errors

Symptom:

```
provisioning failed (exit 1)
… code: '42501', message: 'permission denied for schema auth'
… code: '401',   message: 'Invalid API key'
… code: 'P0001', message: 'new row violates row-level security policy for table "user_roles"'
```

Fix by error:

| Error                                       | Cause                                                   | Fix                                                                                              |
| ------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `Invalid API key` / `JWSError`              | Pasted anon key instead of service-role key             | Re-copy the `service_role` key from project settings; never use `anon`/publishable here.         |
| `permission denied for schema auth`         | Key is correct but lacks admin scope (rotated/expired?) | Rotate the service-role key and re-export.                                                       |
| `violates RLS on user_roles`                | Service-role bypass not in effect — wrong client used   | Confirm `SUPABASE_SERVICE_ROLE_KEY` is set in the same shell; `provision-e2e-accounts.mjs` uses it directly. |
| `duplicate key value violates "users_email_key"` | Account exists in a half-broken state                | Re-run provision; the script reuses + resets the password. If it persists, delete the row in `auth.users` and retry. |
| `permission denied for table admin_audit_log` (ADMIN suite) | Admin role missing / `has_role()` broken     | Run `npm run audit:db-access` — fix any missing policy on `user_roles` or `admin_*` tables.       |

### Verifier passes locally, CI fails

- Inspect the `e2e-data-access-log` artifact uploaded by `e2e-data-access.yml`.
- Cross-reference with the `db-access-guard-report` artifact from the
  `Database Access Guard` workflow — schema-level findings (missing RLS,
  missing grants) almost always explain a downstream `verify:data-access`
  regression.

---

## 5. Quick reference

```bash
# One-shot (provision + verify):
npm run e2e:provision-and-verify

# Provision only (prints export lines + role matrix):
npm run provision:e2e-accounts

# Verify only (env vars must already be exported):
npm run verify:data-access

# Schema-side audit (RLS + grants + views + functions):
npm run audit:db-access
```

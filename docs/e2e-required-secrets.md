# E2E Required Secrets

These secrets must be configured in **GitHub → Settings → Secrets and variables → Actions**
for the `Grants + Playwright` workflow (`.github/workflows/grants-and-e2e.yml`).
Each auth-gated spec **self-skips** when its required vars are missing — so CI
will pass green while silently skipping coverage. Audit this page whenever you
add a new spec that depends on a Supabase session.

## Always required (verifier + every spec)

| Secret | Used by | Purpose |
|---|---|---|
| `VITE_SUPABASE_URL` | `scripts/verify-onboarding-grants.mjs`, all specs | Supabase project URL used to probe Data-API GRANTs and to sign in test users. |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | verifier + all specs | Anon/publishable key for the same project. Never use the service-role key here. |

If either of these is missing the `verify-grants` job fails immediately and
the Playwright job is skipped — that's intentional, treat it as a red build.

## `NON_STAFF_E2E_*` — onboarded normal user

| Secret | Purpose |
|---|---|
| `NON_STAFF_E2E_EMAIL` | Sign-in email for a fully **onboarded** standard user (no admin role). |
| `NON_STAFF_E2E_PASSWORD` | Password for that account. |

Used by:
- `e2e/user-sport-prefs-rls.spec.ts` — confirms a signed-in user can upsert
  their own `user_sport_prefs` row without hitting RLS.
- `e2e/onboarded-no-redirect.spec.ts` — confirms an onboarded user lands on
  `/` and stays there after a hard refresh (never bounces to `/onboarding`).
- Reused by `scripts/verify-user-admin-data-access.mjs` if present.

Provisioning: see `docs/e2e-test-accounts.md`. Account must have
`profiles.onboarded = true` and **no** row in `user_roles`.

## `INCOMPLETE_E2E_*` — partially onboarded user

| Secret | Purpose |
|---|---|
| `INCOMPLETE_E2E_EMAIL` | Sign-in email for a user whose `profiles.onboarded = false`. |
| `INCOMPLETE_E2E_PASSWORD` | Password for that account. |

Used by:
- `e2e/onboarded-no-redirect.spec.ts` — negative case: confirms an
  incomplete user **is** redirected from `/` to `/onboarding`. Without this
  pair the negative assertion is skipped and a regression that breaks the
  onboarding redirect for everyone would slip past CI.

Provisioning: create a dedicated `e2e-incomplete@ilwirsports.app` account,
auto-confirm it, then run `UPDATE public.profiles SET onboarded = false
WHERE id = '<user_id>';`. Do **not** add any `user_roles` row.

## `ADMIN_E2E_*` — admin / staff user

| Secret | Purpose |
|---|---|
| `ADMIN_E2E_EMAIL` | Sign-in email for the seeded admin/super-admin. |
| `ADMIN_E2E_PASSWORD` | Password for that account. |

Used by:
- `e2e/admin-auth.spec.ts`, `e2e/admin-auth-hardening.spec.ts`,
  `e2e/admin-auth-roles.spec.ts`, `e2e/admin-authenticated-access.spec.ts`,
  `e2e/admin-analytics-cards.spec.ts`, `e2e/login-vs-admin-login.spec.ts`,
  `e2e/admin-reauth-activity-timeline.spec.ts`,
  `e2e/admin-redirect-chain.spec.ts` — full admin login, role-check,
  and `/admin` analytics coverage.

Provisioning: see `docs/e2e-test-accounts.md` (Step 2 promotes the account
to the `admin` role via `public.user_roles`).

## How to spot a silent skip

1. Open the failing PR's `Grants + Playwright` workflow run.
2. Download the `playwright-report` artifact.
3. Look at the test report — any spec listed as **skipped** with a reason
   containing "Missing … env vars" means a secret is missing in CI. Add it
   and re-run the workflow.

## Artifacts on failure

`playwright.config.ts` is configured to retain on failure:
- `trace: "retain-on-failure"` — full timeline, replayable with
  `bunx playwright show-trace path/to/trace.zip`.
- `screenshot: "only-on-failure"` — last visible frame.
- `video: "retain-on-failure"` — `.webm` of the failing test.

All three land in `test-results/` and are uploaded as the
`playwright-report` artifact by the workflow.

## LEVEL6_E2E_*

| Variable                | Purpose                                              |
|-------------------------|------------------------------------------------------|
| `LEVEL6_E2E_EMAIL`      | Account at level 6 or higher.                        |
| `LEVEL6_E2E_PASSWORD`   | Password for the above account.                      |

Consumed by `e2e/level-persistence.spec.ts`. Asserts the level chip on
`/profile` and `/rewards` never drops below 6 across hard refreshes and
cross-page navigation — the regression that caused the silent XP "reset".

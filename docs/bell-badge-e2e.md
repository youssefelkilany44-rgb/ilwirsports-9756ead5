# Bell-Badge E2E (`club_competition_published`)

End-to-end coverage that publishing a league or tournament under a club
fans out a `club_competition_published` notification row to every member,
and that the member's bell-badge counter increments accordingly.

Spec: `e2e/club-competition-published-bell-badge.spec.ts`
Workflow: `.github/workflows/bell-badge-e2e.yml`
Fixtures: `src/lib/e2e-fixtures.functions.ts`

---

## Required GitHub secrets

All values are repository **Actions secrets** (Settings → Secrets and
variables → Actions). The job auto-skips if any are missing.

| Secret | Format | Notes |
|---|---|---|
| `E2E_OWNER_EMAIL` | `user@domain.tld` | Pre-created auth user. MUST have `admin` role in `public.user_roles` (see grant script below). |
| `E2E_OWNER_PASS` | plain string, ≥ 8 chars | Password for the owner account. |
| `E2E_MEMBER_EMAIL` | `user@domain.tld` | Pre-created auth user. Non-admin. |
| `E2E_MEMBER_PASS` | plain string, ≥ 8 chars | Password for the member account. |
| `E2E_MEMBER_USER_ID` | UUID `xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx` | `auth.users.id` of the member. |
| `PLAYWRIGHT_BASE_URL` | `https://…` (no trailing slash) | Deployed preview URL the test drives. |

`E2E_FIXTURES_ENABLED=1` is set inline in the workflow — do **not** add it
as a secret; it gates fixture endpoints server-side and must never be `1`
in production deployments.

---

## One-time admin grant for the owner account

The fixtures call `has_role(auth.uid(), 'admin')`. Run this SQL **once**
after creating `E2E_OWNER_EMAIL`:

```sql
-- supabase SQL editor / migration / psql
insert into public.user_roles (user_id, role)
select id, 'admin'::app_role
from auth.users
where email = 'REPLACE_WITH_E2E_OWNER_EMAIL'
on conflict (user_id, role) do nothing;
```

Verify:

```sql
select u.email, r.role
from auth.users u
join public.user_roles r on r.user_id = u.id
where u.email = 'REPLACE_WITH_E2E_OWNER_EMAIL';
```

Expected: one row with `role = admin`.

---

## Running locally

```bash
# 1. Install
bun install
bunx playwright install chromium

# 2. Export env (use the same values as the GitHub secrets above)
export E2E_FIXTURES_ENABLED=1
export E2E_OWNER_EMAIL='…'
export E2E_OWNER_PASS='…'
export E2E_MEMBER_EMAIL='…'
export E2E_MEMBER_PASS='…'
export E2E_MEMBER_USER_ID='…'
export PLAYWRIGHT_BASE_URL='https://id-preview--<id>.lovable.app'

# 3. Run (headed for debugging)
bunx playwright test e2e/club-competition-published-bell-badge.spec.ts \
  --project=chromium --headed --debug
```

The deployed target must also have `E2E_FIXTURES_ENABLED=1` set as a
server-side env var, otherwise every fixture call returns `403 Disabled`.
For local Vite (`bun run dev`) set it in `.env.local` and restart the
dev server before pointing `PLAYWRIGHT_BASE_URL=http://localhost:8080`.

### Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| All steps skip | One of the `E2E_*` env vars is unset | Re-export, confirm with `env | grep E2E_` |
| `403 Disabled` on every fixture call | Server missing `E2E_FIXTURES_ENABLED=1` | Set on the deployment, redeploy |
| `403 Forbidden` after sign-in | Owner lacks `admin` role | Re-run the grant SQL above |
| `Unauthorized` on first fixture call | `attachSupabaseAuth` not registered in `src/start.ts` | Already wired — verify file unchanged |
| Bell count stays at baseline | Publish trigger missing | Confirm `trg_leagues_publish_notify` exists in latest migration |

---

## What the spec asserts

1. Owner signs in via `/auth`.
2. Owner creates a fresh club + adds the member.
3. Baseline `club_competition_published` count is captured.
4. Owner publishes a league → count is `baseline + 1` **and** the newest
   notification row for that user has
   `type = 'club_competition_published'` and `data.club_id` matching the
   freshly-created club.
5. Owner publishes a tournament → count is `baseline + 2` with the same
   row-shape assertion.
6. `afterEach` calls `e2eResetClub` which cascades league, tournament,
   memberships, notifications, and the club itself.

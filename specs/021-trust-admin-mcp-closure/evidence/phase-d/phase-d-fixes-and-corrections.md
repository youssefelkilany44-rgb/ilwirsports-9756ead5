# Phase D — fixes applied and corrections (2026-10-21)

Owner approved applying migrations through the Lovable connector and using the live credential
audit. This file records what was **changed in production**, what was **fixed in code**, and two
**corrections** to earlier findings.

---

## 1. Migration applied — D4-F1 CLOSED

`20260904030500_clubs_verified_and_audit.sql` was applied to the live database
(`mcp__lovable__query_database`, with `SET lock_timeout = '8s'`):

```sql
ALTER TABLE public.clubs ADD COLUMN IF NOT EXISTS verified boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS public.club_verification_audit (...);
CREATE INDEX IF NOT EXISTS idx_club_verification_audit_club ...;
ALTER TABLE public.club_verification_audit ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read club verification audit" ... FOR SELECT USING (true);
REVOKE INSERT, UPDATE, DELETE ON public.club_verification_audit FROM anon, authenticated;
```

Verified after apply:

```
to_regclass('public.club_verification_audit') = club_verification_audit
information_schema.columns (clubs, 'verified') = 1
pg_class.relrowsecurity (club_verification_audit) = true
```

**Live re-test of `/admin/clubs` as `qa-admin`:** the list renders (Penang Swimming Club, Penang
Volleyball Club, … each with "Flip to Directory" / "Flip to Community" controls), **zero console
errors**, and the `column clubs.verified does not exist` error no longer appears. **D4-F1 is closed.**

## 2. Code fixed — D12-F1 (the notifications audit page)

`src/routes/admin.notifications.audit.tsx` queried three columns that do not exist on
`mcp_tool_calls`. The live table has `user_id` and `tool`, and no `input`:

| Was | Now |
| --- | --- |
| `tool_name.ilike.%…%` | `tool.ilike.%…%` |
| `.select("…,actor_id,tool_name,…,input")` | `.select("…,user_id,tool,…,duration_ms")` |
| `{r.tool_name}` | `{r.tool}` |
| `{r.actor_id ? … }` | `{r.user_id ? … }` |

Proven against the live API with the `qa-admin` JWT — the corrected select + `or=(tool.ilike…)`
returns **HTTP 200 with rows**. The page will work after the next deploy; it cannot be fixed live
because the deployed bundle still carries the old query.

## 3. Corrections to earlier findings

**D13-F1 — WITHDRAWN (my earlier claim was wrong).** Sign-out **exists**: `/profile` renders a
`SIGN OUT` control near the bottom of the page (after "Help & support"), verified live on
`qa-member@ilwirsports.app`. My earlier scan only looked at the header and at `/settings/account`
(which shows Edit profile / Change password / Login sessions / Connected accounts but no sign-out).
The honest finding is a **discoverability** observation, not a missing control: sign-out is two taps
below the fold on the profile page and absent from the header and the account-settings page.

**D4-F2 — partially diagnosed, NOT fixed.** The seven `/admin/notifications*` routes still fail with
`Cannot read properties of undefined (reading 'rest')`. I checked the data path behind one of them
(`listMonitoring` → `push_campaigns`): **every column it selects exists** (`deep_link_target`,
`cancelled_at`, `is_test`, the counters…), and `notification_history` exists too. So this is not the
same column-drift class as D12-F1 — it is a runtime failure inside the server function that the
client then deserializes as `undefined`. It needs a deploy-time trace, not a schema fix.

## 4. Live credential audit — verified against the database

The owner's audit document was checked row by row. **Two entries are wrong:**

| Email | Audit says | Live DB says | Verdict |
| --- | --- | --- | --- |
| `qa-admin@ilwirsports.app` | admin, ELITE | `admin,user` · `elite` + `pro` rows | ✓ correct |
| `e2e_tester_0924@example.com` | user, PLUS | `user` · `plus` (period ended 2026-10-01) | ✓ tier correct, **period expired** |
| **`e2e-accept-20260923-user2@ilwirsports.app`** | **ADMIN** | **`user` only** | ✗ **NOT an admin** |
| **`qa-member@ilwirsports.app`** | **Free / none** | **`elite` (cancelled) + `pro` (active) + `plus` (active)** | ✗ **holds two active memberships** |
| `E2E-ACCEPT-20260923-test@ilwirsports.app` | user, free | not matched — the stored address is lower-case | case difference, not a role issue |
| `tariq.ibrahim.qa.20260909@gmail.com` | user, free | `user` · `free` | ✓ correct |

**`e2e-accept-20260923-user2` must not be used as an admin account** — any admin test run with it
will fail (correctly) at the role guard.

## 5. New finding from the credential run

**D8-F2 (P2) — `/profile` shows a cancelled membership as "Active".**
`qa-member` holds three membership rows: `elite` **status = cancelled** (period ends 2026-11-06),
`pro` active, `plus` active. The profile page renders **"ILWIR+ membership — Elite · Active"**. The
badge picks the highest tier and ignores `status`, so a cancelled upgrade is presented as the
current active plan. A member who cancels Elite would still be told they are on Elite. Fix: resolve
the badge from the active row (or show "Elite · Cancels 6 Nov").

## 6. Status delta after this pass

| Was | Now |
| --- | --- |
| D4-F1 P1 open | **CLOSED** (migration applied, live re-test green) |
| D12-F1 P2 open | **code fixed**, pending deploy |
| D13-F1 P3 open | **withdrawn** — sign-out exists (discoverability note only) |
| D4-F2 P1 open | still open, narrowed (not schema drift; runtime failure) |
| D8-F2 | **new P2** (cancelled tier shown as active) |

Net P1 count: **4 open** (D3-F4, D3-F6, D4-F2, D8-F1) — down from 5.

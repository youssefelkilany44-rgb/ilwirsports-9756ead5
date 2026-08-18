# ILWIR Security Review — 2026-08-18

Reviewer: Claude (code + migration audit). Repo HEAD at review time: `e5c9c98 "Locked league payment data"`.
Scope: the 4 Lovable-scan findings + a sweep for still-open issues and unguarded columns.

> **Method note.** Enforcement was verified at the **database layer** (RLS policies + `BEFORE UPDATE`
> triggers in `supabase/migrations/`), which is authoritative — it holds regardless of what any UI or
> API client does. A live enumeration of every column's guard state requires `npm run audit:rls-mapping`
> with `PGHOST`/`DATABASE_URL` set (prod DB creds), which are **not** available in this session. Items
> that need that live probe are marked **[LIVE-PROBE NEEDED]** with the exact command.

---

## Part 1 — The 4 scan findings: all FIXED (migration `20260818013401`)

All three affected tables are confirmed **RLS-enabled** (grep of `supabase/migrations/`, case-insensitive):
`league_teams` and `tournament_registrations` (enabled + policies), `session_participants`
(enabled since `20260510100008`, tightened `20260603053807`). The new migration adds
`SECURITY DEFINER` `BEFORE UPDATE` triggers that fire on **every** write — defense independent of RLS.

| # | Finding | Fix | Verdict |
|---|---|---|---|
| 1 (Critical) | League team **payment refs readable by any signed-in user** | Blanket `SELECT` policy dropped; captains read only their **own** row; public listing routed through `list_public_league_teams()` which returns a **whitelisted column set with no financial columns** | ✅ Fixed |
| 2 (Critical) | **Captains self-approve** league registrations / bypass payment review | `guard_league_team_update`: only league **organizer or admin** may UPDATE; `season_id/captain_user_id/id/created_at` frozen; captains cannot self-approve | ✅ Fixed |
| 3 (Critical) | Users **self-approve their own tournament registration + alter payment** | `guard_tournament_registration_update`: non-manager may only touch their **own** row; only `status/payment_method/payment_ref/cancel*` mutable; payment fields editable **only while `pending_payment`**; status transition limited to `→ withdrawn`. Self-approval impossible | ✅ Fixed |
| 4 (Warning) | Participants **modify their own moderation/confirmation state** | `guard_session_participant_update`: moderation/confirmation/attendance/payment are **host-only**; self may change RSVP fields only; status transition limited to `→ left` | ✅ Fixed |

**Player + captain cannot edit team money or self-approve** — confirmed by the trigger logic above
(the enforcement layer). A UI-level E2E as those two roles needs seeded credentials; per standing policy
Claude does not type passwords into login forms, so that confirmation is available via a seeded-cred
TestSprite run on request. The DB-trigger proof is strictly stronger than a UI click-through (a UI test
can't see past RLS/triggers anyway).

---

## Part 2 — Still-open security issues

1. **16 "ignored" issues in the Lovable scan** — not enumerable from the repo; they live in the Lovable
   Security dashboard. *"Ignored" ≠ "safe."* **Action (Youssef):** open Security → "Show ignored issues (16)"
   and confirm each is genuinely a false positive or accepted risk.
2. **70 known dependency vulnerabilities across 95 packages** (Lovable "Project dependencies" panel).
   Still open. **Action:** run `npm audit` / review the panel; triage transitive/dev-only vs runtime-reachable.
   Not blocking, but should be on the record.
3. **"Reached prod?" verification** — the fix lives in a migration; migrations do not always auto-apply to
   the live DB. Lovable's commit *"Locked league payment data"* indicates Lovable applied it, but confirm
   with the account-proof probe: as a non-manager user, attempt `UPDATE tournament_registrations SET status='approved'`
   — a live trigger returns **`42501`** (forbidden); a successful update means the trigger is **not** applied.
   **[LIVE-PROBE NEEDED]**
4. **`league_teams` organizer/admin read path** — the migration left only a *"captain reads own"* direct
   `SELECT` policy. Organizer/admin reads now depend on `SECURITY DEFINER` functions / service-role server
   functions (`leagues.functions.ts`, `league-analytics.functions.ts`, `staff-surfaces.functions.ts`).
   Not a security hole; verify no admin surface relied on a **direct** user-client read of `league_teams`
   (would now return empty). Possible UX regression, not a leak.
5. **`reconfirmed_at` self-settable on `session_participants`** — reviewed and **accepted**: grep confirms it
   does **not** feed reputation/trust/XP scoring, so a user setting their own re-RSVP timestamp is harmless.
   Re-open only if reconfirmation later becomes a trust signal.

---

## Part 3 — Columns not protected by a row-level guard

**Static posture (from `rls_enabled.txt`, generated 2026-07-18, + `scripts/rls-allowlist.json`):**
- 106 tables have RLS enabled. All money/registration tables verified enabled: `participant_payments`,
  `payment_audit_logs`, `payment_message_reports`, `payment_messages`, `payment_refund_events`,
  `payment_scan_analytics`, `preview_orders`, `preview_order_items`, `reward_points_ledger`,
  `tournament_teams`, plus the three fixed this cycle.
- **Intentional, reviewed exceptions (allowlist):**
  - `app_secrets` — deny-all; must never be client-readable. Correct.
  - `user_suspensions` — a user may `SELECT` their **own** suspension row (self-transparency: renders
    "suspended until {date}" instead of a mystery failure). Correct — do not "tighten" to admin-only.

**[LIVE-PROBE NEEDED]** A per-column enumeration of every table lacking a row-level guard is only
authoritative against the live DB. Run, with prod DB env set:
```bash
PGHOST=… PGUSER=… PGDATABASE=… npm run audit:rls-mapping   # → db-audit-results/
npm run audit:db-access                                    # RLS grants
npm run verify:data-access                                 # user vs admin data access
```
`rls_enabled.txt` (2026-07-18) predates recent tables, so treat it as a floor, not a current census —
regenerate it via the probe above before signing off "every column is guarded."

---

## Bottom line
The four scan findings are **fixed at the enforcement layer** and payment/self-approval abuse is closed.
Remaining work is **operational, not code**: confirm the migration reached prod (probe #3), clear the 16
ignored issues + 70 dep vulns off the board, and regenerate the live RLS census. No new code change is
required from this review.

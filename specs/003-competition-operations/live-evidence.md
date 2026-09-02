# Spec 003 Competition Operations — Live Evidence Ledger

**Generated**: 2026-09-03
**Worktree**: `feat/agent2-admin-lane` (`ilwir-a2-admin`)
**Main Worktree**: `workspace-move-recovery`
**Deployed Production**: `https://ilwirsports.app/version.json` -> `{"build": "4733fd9e8", "timestamp": 1788316570, "branch": "__orphan__"}`

---

## 1. Boundary Status: `in main` vs `live for customers`

| Subsystem | In Branch (`feat/agent2-admin-lane`) | In `main` | Live for Customers (`4733fd9e8`) | Gated / Blocker |
| :--- | :--- | :--- | :--- | :--- |
| **Season Dispatch & Bracket Generation** | `COMPLETED` (T003-001..005) | Pending PR merge | Not live | Production migration `20260904030300_season_close_cron.sql` is owner-gated |
| **Tournament Progression & Dispute Audit** | `COMPLETED` (T003-010..015) | Pending PR merge | Not live | Migration `20260904030400_tournament_match_disputes.sql` owner-gated |
| **Session Cancellation & Staff Recovery** | `COMPLETED` (T003-020..024) | Pending PR merge | Not live | Direct staff recovery routes wired; no DB access needed |
| **Scheduler & Notification Retry** | `COMPLETED` (T003-030..033) | Pending PR merge | Not live | pg_cron and vault secrets require owner execution |
| **Sandbox Payment & Real-Device Quiet Hours** | `OWNER-GATED` (T003-034) | N/A | N/A | Owner-gated sandbox payment and real-device test per user mandate |

---

## 2. Empirical Verification Evidence

### A. Source Code & Typing (T003-041)
- **Command**: `npx tsc --noEmit`
- **Result**: Exit code `0`, 0 errors.

### B. Unit & Contract Test Suite (T003-040)
- **Command**:
  ```bash
  npx vitest run --project unit     src/test/tournament-origin-contract.test.ts     src/test/tournament-bracket-idempotency.test.ts     src/test/tournament-progression.test.ts     src/test/tournament-dispute-audit.test.ts     src/test/tournament-operations-reachability.test.ts     src/test/staff-cancellation-permission.test.ts     src/test/staff-action-preview.test.ts     src/test/staff-audit-readback.test.ts     src/test/staff-refund-state.test.ts     src/test/staff-recovery-reachability.test.ts     src/test/notification-quiet-hours-dedupe.test.ts     src/test/season-close-notification-contract.test.ts     src/test/scheduler-server-boundary.test.ts     src/test/notification-retry-state.test.ts     src/test/hitpay-webhook-contract.test.ts     src/test/hitpay-webhook-retry.test.ts     src/test/notification-failure-reasons.test.ts
  ```
- **Result**: 17 passed (17 files), 57 passed (57 tests).

### C. Database & Migrations Evidence
- `supabase/migrations/20260904030100_tournament_origin_reference.sql`: Static origin link schema.
- `supabase/migrations/20260904030400_tournament_match_disputes.sql`: Competitor dispute schema and status enum.
- `supabase/migrations/20260823150000_notification_quiet_hours_kl_default.sql`: Quiet hours Asia/Kuala_Lumpur fallback and dedupe logic.
- *Status*: Documented and tested in migrations; pending owner migration push to production Supabase.

### D. Deployed Browser & Payment Evidence
- **Deployed Build**: `https://ilwirsports.app/version.json` returns build `4733fd9e8`.
- **HitPay Mode**: STRICT SANDBOX. No live credentials, no real customer charges.
- **T003-034 Status**: OPEN / OWNER-GATED. Replay/refund cycle on live device requires owner staging token and hardware push receiver.

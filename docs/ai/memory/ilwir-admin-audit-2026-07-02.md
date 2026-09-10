---
name: ilwir-admin-audit-2026-07-02
description: "Full admin-panel + staff-chip audit results (2026-07-02) — what's dead/fake, real-time verdicts, top fixes. Covers ~70 of 92 admin routes + all staff components."
metadata:
  node_type: memory
  type: project
  originSessionId: 81301192-50ae-4260-b4b1-f8c154933d31
---

# ILWIR admin panel audit — findings (2026-07-02)

Ran via 5 parallel subagents (some spawned their own children) against `very last after bland` source. Two scopes (remaining core-ops diagnostics pages, store/memberships/shipping/sponsors sub-routes) were left unaudited when subagents hit an account session limit (reset 6:30am MYT) — audited the highest-risk pieces (payments/payouts/orders) directly instead of re-dispatching, per user's "don't waste token" instruction. See [[ilwir-master-backlog]] for how these fixes slot into the overall roadmap.

## Verdict on the founder's top worry: is push "not working"?
**Mostly wrong, partly right.** 15/16 transactional push events (DM, club activity, payments, matches, MVP, etc.) fire **synchronously/instantly** via `notifyUsers()` inline in the same request — confirmed via `dm-notify.functions.ts`/`clubs.functions.ts`. Session reminders ARE cron-based by design (every 5min, ±5min tolerance) — that part of the worry is correct, but reminders are inherently schedule-based. **Real bug found**: the dedicated 1-min cron (`ilwir-fcm-dispatch`) meant to be the fast path for admin broadcast campaigns has been sending push-dispatch requests with NO Authorization Bearer since `requireCronAuth` became mandatory — silently 401ing on every run. Campaigns still go out only because a second, unrelated cron (`dispatch-scheduled-campaigns`) coincidentally covers for it.

## Feature-flags kill switch (admin.features.tsx) — founder's other top worry
**Confirmed genuinely real-time**, not cache/poll: toggle → `feature_flags.upsert()` → every client subscribed via `postgres_changes` (shared `createSafeChannel`/`safeSubscribe`), bypasses the 60s staleTime cache. Solid, no fix needed. (Contrast: the Staff Lens kill-switch and Arena golden-flag DO have ~60s soft propagation delay via query staleTime — lower stakes, but inconsistent with the features-flag pattern.)

## Dead / fake findings (real, confirmed by reading code)
1. **`admin.security-findings.tsx` is 100% fake** — despite looking like a live vulnerability-scan dashboard with "Latest scan" status, "Refresh scan", "Mark scan" buttons, everything (findings, linter warnings, scan status) is stored in `window.localStorage` only. No DB, no scanner integration. "Refresh scan" just re-reads the same browser's local storage. Only real part: page-view access logging (`logSecurityFindingsAccess`). HIGH priority — this is exactly the "looks alive, isn't" pattern the founder keeps catching.
2. **`admin.notifications.tsx` (legacy) is dead weight** — bypasses the real, audit-logged `campaigns.functions.ts` layer entirely with raw client inserts; shows a wrong subscriber count from an orphaned `push_subscriptions` table nothing ever writes to (real token table is `fcm_tokens`).
3. **`ilwir-fcm-dispatch` cron job is broken** — see push verdict above.
4. **`dispatchCampaignNow`'s ping** (admin "Send now" button) also sends no Bearer, same bug — silently 401s, relies on the redundant cron.

## Nav-orphan findings (real, functional, just unreachable from sidebar)
- `admin.organizers.tsx`, `admin.competitions-queue.tsx` — both fully live (Organizer Model Batch 2 schema CONFIRMED real: `review_status`/`organizer_user_id` columns exist in `supabase/migrations` — a stale `docs\db-dump\supabase\migrations` folder in the repo does NOT have them, don't be fooled by that folder).
- `admin.authorization-outcomes.tsx`, `admin.permission-denied-analytics.tsx` — both live, properly server-gated, just missing from `NAV_SECTIONS` in admin.tsx.

## VerifiedTick coverage gap (biggest staff-surface finding)
Only rendered on: profile page (`u.$handle.tsx`), `admin.organizers.tsx`, `SupportPinnedRow`, `StaffUserChip`, `VerificationCelebration`. **Missing from**: chat bubbles, leaderboard rows, session rosters (incl. `StaffSessionChip`'s own roster list), search results, notification sender names. All the other Staff*Chip components (Club/FlexMatch/League/Order/Session) ARE correctly mounted and gated via `StaffOnly`/`useStaffLens()` — no dead staff components found.

## Money/store panels (payments/payouts/orders audited directly — all clean)
`admin.payments.tsx`, `admin.payouts.tsx`, `admin.orders.tsx` are all LIVE, server-gated (`assertAdmin`/`assertStaff` on every mutation in `admin.functions.ts`/`payouts.functions.ts`), real `writeAdminAudit` on mark-paid/mark-failed/bank-reveal, real notify-on-outcome, **no client-trusted amounts** (`markOrganizerPayoutPaid` only accepts a reference string; the paid amount is always the server-computed `net_cents`). Minor: audit-log writes are wrapped in bare `try{}catch{}` — a failed audit insert doesn't block the money action but also doesn't alert anyone. NOT audited: memberships/shipping/sponsors/admin.store.* (13 sub-routes) — deferred as lower-risk than payments/payouts.

## Money/store panels (memberships/shipping/sponsors/store.* — full subagent audit, 2nd pass)
`admin.memberships.tsx` (SECURITY DEFINER RPCs, cancels HitPay subscription on revoke — safe), `admin.shipping.tsx` (never trusts client shipping amount), `admin.store.tsx` shell + products/collections/homepage/versions/audit/analytics/preview.* (all LIVE, permission-gated via `assertPerm`, real audit trail via `store_audit_log`, preview routes genuinely mirror live/draft DB state with server-computed pricing) — all clean.
**CRITICAL FINDING: `src/lib/play-page.functions.ts` `updateSponsorPlayPage`/`updatePlayPageConfig` (~lines 150-192) have NO admin/staff role check** — only `requireSupabaseAuth` (any logged-in user), and they write via the RLS-bypassing `supabaseAdmin` service-role client. Any authenticated user could currently call these directly to alter sponsor visibility/order on the public `/play` page or rewrite the Adsterra ad config (`ad_script_id`/`ad_enabled`/`ad_position`). This is a real, live authorization hole on a public revenue-adjacent surface — top fix priority.

## Core-ops diagnostics remainder — FULLY AUDITED 2026-07-02 (2nd pass)
Dominant failure pattern here is **invisibility, not fakery** — no fake/mock dashboards found in this batch. Findings:
- **`admin.sandbox-checklist.tsx`** — DEAD/orphaned: fully wired, zero inbound links anywhere (not in nav, not in Mission Control, not linked from any other page). It's also the ONLY link into `admin.webhook-logs.tsx`, making that one practically undiscoverable too.
- **`admin.webhook-logs.tsx`** — LIVE, real `postgres_changes` subscription code exists, BUT the backing tables (`webhook_events`/`payment_audit_logs`) were removed from the realtime publication per the code's own comment — so the "Realtime connected" badge can show forever while the real data actually comes from a 20s poll. Misleading badge, not fake data.
- **`admin.dm-security.tsx`** — weak guard (`requireAuthClient()` = any logged-in user, only safe today because the parent `/admin` route double-gates first) + its "spike detection" is 100% browser-tab-local (localStorage config/history, webhook URL also in localStorage, POSTed straight from the browser) — presented as live security monitoring but stops working the moment the tab closes. No data leak (reads are RLS-gated correctly) but the "monitoring" framing is misleading.
- **`admin.monitoring.tsx`** — pure redirect stub to `/admin/notifications/monitoring`, dead weight but harmless.
- **`admin.control-center.tsx`** — confirmed thin duplicate of `admin.index.tsx` (Mission Control): a static 5-tile link grid with zero data-fetching, real overlap, no distinct purpose. IS in nav (not orphaned), just redundant.
- **`admin.legacy.tsx`** — the ACTUAL real KPI dashboard (live analytics, recent activity, per-card refresh) — but NOT in nav, only reachable via a "Dashboard" tile inside Mission Control. Combined with control-center, founder now has 3 "home" surfaces and only 1 is in the sidebar.
- **`admin.invite-analytics.tsx`** — LIVE, RLS-gated correctly, but orphaned from nav.
- **`admin.personal-motivation-errors.tsx`** — LIVE, correctly admin-gated, but its "recent errors" buffer is in-memory only (`MOTIVATION_ISSUE_BUFFER_MAX=100`) and silently empties on every redeploy — exactly when errors are most likely to matter.
- `admin.debug.tsx`, `admin.diagnostics.tsx`, `admin.errors.tsx`, `admin.perf.tsx`, `admin.installs.tsx`, all auth pages (login/forgot/reset/invite.$token/invite-tokens) — all confirmed LIVE and correctly gated, no issues.
- Confirmed clean from earlier passes: `admin.audit.tsx`/`admin.audit-log.tsx` (LIVE, proper gating), `admin.venues.tsx`+coverage pages (no false "live" claims, accurate cron-refresh copy).

## Top fixes to prioritize (across all scopes) — FIX PROMPT DELIVERED 2026-07-02
Sent to the user as one bundled Lovable prompt (CHANGE 1-7) covering:
1. **CRITICAL** — gate `play-page.functions.ts`'s sponsor/ad-config writers with `assertAdmin` (see above).
2. **CRITICAL** — fix/unschedule the broken `ilwir-fcm-dispatch` cron (missing Bearer auth) + fix `dispatchCampaignNow`'s same missing-Bearer bug.
3. Wire `admin.security-findings.tsx` to a real DB table instead of localStorage-only (new `security_findings`/`security_linter_warnings` tables, admin-gated server fns) + soften "scan" button copy so it doesn't imply automation that doesn't exist.
4. Retire legacy `admin.notifications.tsx` (redirect to the real campaign center) + drop orphaned `push_subscriptions` table.
5. Add `admin.organizers.tsx` + `admin.competitions-queue.tsx` + `admin.authorization-outcomes.tsx` + `admin.permission-denied-analytics.tsx` to the admin nav sidebar (all fully built, just invisible).
6. Spread VerifiedTick to chat bubbles, leaderboard rows, session rosters (incl. host roster + StaffSessionChip's own roster), search results, notification sender names.
7. Make the Staff Lens kill-switch + Arena golden-flag reads truly instant via `postgres_changes` (currently ~60s soft delay via staleTime), matching the already-correct `admin.features.tsx` pattern.

**Status as of this save: CHANGE 1-7 prompt delivered to user, awaiting Lovable's reply.** Once pasted and a reply comes back, verify each CHANGE actually shipped (don't trust "done" claims — check per [[feedback-lovable-execution-contract]]) and update [[ilwir-master-backlog]].

## ✅ CHANGE 1-7 (the original fix prompt) — ALL CONFIRMED SHIPPED 2026-07-03
1. `updatePlayPageConfig`/`updateSponsorPlayPage` now gated by `assertPlayPageAdmin` (`has_role='admin'`) + `recordAdminAudit`. CRITICAL gap closed.
2. Broken `ilwir-fcm-dispatch` cron unscheduled via migration; `dispatchCampaignNow` now sends a real `Authorization: Bearer` via `getCronSecret()`.
3. `admin.security-findings.tsx` is now genuinely real — new DB tables (`admin_security_findings`, `admin_linter_warnings`, `admin_security_scan_meta`, admin-only RLS+grants) + `admin-security-findings.functions.ts` (assertAdmin-gated CRUD), localStorage fully removed, copy softened ("Reload from DB"/"Mark scan reviewed"). Later hardened with server-side pagination/sort/filter.
4. Legacy `admin.notifications.tsx` is now a pure redirect to the real campaign center; orphaned `push_subscriptions` table dropped.
5. `admin.tsx` NAV_SECTIONS now surfaces Organizers, Competitions Queue, Authorization Outcomes, Permission Denied Analytics.
6. VerifiedTick spread confirmed across chat bubbles/DMs, leaderboards, session roster (host+participant), StaffSessionChip, and the friend-requests card — all via widened SELECTs, no new components.
7. `useStaffLens` and the Arena route now both subscribe to real `postgres_changes` (feature_flags + sessions.is_golden) — kill-switch and golden-flag are now genuinely instant, matching the already-correct `admin.features.tsx` pattern.
Bonus additions along the way: a real Test-FCM-dispatch card with HTTP status/body on push diagnostics, pagination/sort/filter on the new security-findings tables.

## ✅ CHANGE 8-13 (second fix pass) — ALL CONFIRMED SHIPPED 2026-07-03/04
8. `admin.sandbox-checklist.tsx`, `admin.webhook-logs.tsx` added to nav (Revenue section); `admin.invite-analytics.tsx` was already present.
9. `admin.dm-security.tsx` guard replaced with real `requireAdminSession` (was `requireAuthClient` = any signed-in user). Kept the browser-local spike detection but relabeled honestly + added a live status banner (spike count, unacked count, last webhook dispatch status).
10. `admin.webhook-logs.tsx`'s fake "Realtime connected" badge removed entirely (tables aren't in the realtime publication) — replaced with an honest "Auto-refreshing every 20s" + manual "Refresh now".
11. 3-way admin-home duplication resolved: `admin.legacy.tsx` and `admin.control-center.tsx` deleted, their real KPI cards + activity feed folded directly into `admin.index.tsx` (now the one canonical home).
12. `admin.personal-motivation-errors.tsx` buffer now persisted to a new `personal_motivation_errors` table (admin-only RLS, 30-day/500-row retention via a prune function) instead of in-memory-only; added search/filter/pagination on top.
13. `admin.monitoring.tsx` redirect-stub deleted; nav links straight to `/admin/notifications/monitoring`.
14. ✅ SHIPPED 2026-07-04 — `seedFlexE2EUsers` server fn + `E2ESeedPanel` component deleted entirely; Mission Control no longer renders it. Verified twice: repo-wide grep for seed/fake/dummy/demo-data across admin.index.tsx + all lib functions turned up nothing else (the one real hit, `quickSeedClubs`, is a legitimate real-data backfill tool on a different, non-Mission-Control page, not a fake-data seeder). Typecheck + production build both clean.

**Full H10 admin+staff audit (both passes, all 14 items) is now 100% closed and verified.**

**How to apply:** this is a point-in-time audit of `very last after bland`. Before acting on any specific file:line claim, verify it still holds against the current source dump.

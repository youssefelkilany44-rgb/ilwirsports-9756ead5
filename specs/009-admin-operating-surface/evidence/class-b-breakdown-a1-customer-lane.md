# T035 — 27 class-B tabs reconciled (Agent 1, customer lane)

Source: W0 `inventory/README.md` @ `6ba3ff3db` (A=62 B=27 C=1 D=1), per-domain
inventories @ `d2b1d7a46`. Method: source audit of each tab's data reads
(server fn / table / endpoint) against W0's runtime signal. Control applied:
for the customer-visible tab the query was confirmed to project every field
the component reads.

## Scope rule

Every `/admin/*` except `/admin/login`, `/admin/forgot-password`,
`/admin/reset-password` is staff-guarded in `src/routes/admin.tsx`
(`ADMIN_PUBLIC` set + `requireAdminSession`). So the ONLY customer-visible
class-B tab is **`admin.login`**. The other 26 are reconciled below into
fixable work owned by the admin lane (A2) — this lane does not edit admin
surfaces (one-writer-per-file rule).

## Customer-visible: admin.login — CLEAN, no projection gap

- Reads: `getStaffRole()` (`src/lib/admin.functions.ts:84`, via `getRoles`
  `user_roles.select("role").eq("user_id", …)` on `supabaseAdmin`) returns
  `{ roles, isStaff }`. Component reads exactly `res.isStaff`, `res.roles`.
  **Every field read is projected. No "One×30" gap.**
- `recordAdminLoginAttempt()` is a write (`admin_audit_log` insert); its
  `{ ok: true }` is ignored by the component. No read-projection question.
- W0 signal (`final=/`, home-page content, console=3, failed=2) is a
  **routing/auth behavior at stale SHA `d2b1d7a46`**, not an under-projection:
  `ADMIN_PUBLIC` exemption for `/admin/login` and the file's staff-verify
  effect are both present at that SHA (verified by `git show`), and
  `AuthBootGate` does not redirect. Root cause of the `/` landing is
  unprovable from source — **no code change justified; needs T037 re-stamp**
  on a frozen published SHA before any fix is claimed.

## Redirect cluster — routing behavior, zero failed requests (admin lane)

All render `final=/admin/notifications/campaigns` with `failed=0`:

| Tab | Failing read | Projection gap | Fix |
|---|---|---|---|
| admin.notifications.audit | none observed (failed=0); reads `mcp_tool_calls` directly | n/a — redirect, not a read | A2: decide index redirect vs direct render; clear the 5 console errors |
| admin.notifications.campaigns.$campaignId | none observed; `listCampaignDeliveries` | n/a | same |
| admin.notifications.campaigns.status | none observed; reads `push_campaigns` directly | n/a | same |
| admin.notifications.campaigns | none observed; `getFcmStatus` + campaign CRUD fns | n/a | same (this is the redirect TARGET — its own console=5 is the real defect) |
| admin.notifications.monitoring | none observed; `listMonitoring`/`listRecentFailures`/`getFcmStatus` | n/a | same |
| admin.notifications.sw-failures | none observed; reads `fcm_sw_failures` directly | n/a | same |
| admin.notifications | none observed (own beforeLoad) | n/a | A2: this index's beforeLoad IS the redirect source — confirm intentional |
| admin.seo-findings | none observed (navigation-timeout, 0 failed); 8 server fns incl `triggerCiSeoAudit` | n/a — slowness, not projection | A2: perf or paging, not a read fix |
| admin.leagues.$leagueId | none observed; `adminGetLeague`; `final=/admin/login` = probe had no staff session on the dynamic route | n/a — harness artifact | re-probe with seeded session (T024a pattern) |

## Failed-request rows — real broken reads (admin lane, per-tab fix)

| Tab | Failing read (W0 console/failed) | Projection gap | Fix |
|---|---|---|---|
| admin.authorization-outcomes (2/1) | `listAuthorizationOutcomes` | unchecked — needs per-field audit | A2 |
| admin.diagnostics (1/1) | `getStaffDiagnostics` / `verifyAdminAccess` / `getDataAccessChecks` | unchecked | A2 |
| admin.import-audit (2/1) | direct `supabase` count/data reads; renders "Admin unavailable", 0 tables | likely throw-before-paint, not projection | A2: name the throwing call, fix or honest empty state |
| admin.leagues.index (1/1) | `adminListLeagues` (+ seed/create fns) | unchecked | A2 |
| admin.mosque-metrics (2/1) | `getMosqueMetrics`; renders "Admin unavailable", 0 tables | likely throw-before-paint | A2, same as import-audit |
| admin.permissions-test (2/1) | direct client probes (`profiles`, `analytics_events`, `sponsors`, `notifications`, `user_roles`) | client-side probes by design (T004 control) — failures may BE the finding | A2: confirm each refusal is the expected denial |

## Empty-state rows, zero failed requests — B rests on judgment, not a failing read (admin lane)

No failing request observed; "empty" may be honestly-empty (data gap) rather
than a code bug. Do NOT "fix" without seeded-data re-stamp:

| Tab | Read | Status |
|---|---|---|
| admin.auth-emails | `listAuthEmailSendLog` | empty = no sends logged; verify against real send volume |
| admin.email-health | `fetch /api/public/hooks/session-reminders-test` | endpoint probe; check the endpoint, not the tab |
| admin.errors | `client_errors` + `getErrorOccurrences` + `getErrorPipelineHealth` | empty pipeline tables plausible; reconcile one number vs table (T008 control) |
| admin.operations-coverage | read path unresolved from route source | A2: trace first |
| admin.push-diagnostics | `listUserFcmTokens`/`listPushDispatchAttempts`/`probeFcmTokens`/… | empty = no tokens/attempts; needs prod-config (FCM owner-gated) |
| admin.qr | `getDuitnowQrUrl`/`getDuitnowQrUploadUrl` | empty = no QR configured; data, not code |
| admin.venue-signals | `listVenueSignalsRunsFn`/`refreshVenueSignalsFn`/`previewVenueRerankFn`/`listVenueSignalsAlertsFn` | empty = no runs yet; seed or honest empty state |
| admin.flex-disputes.$matchId | `getFlexMatchDisputeTimeline` (+void/force-confirm) | opened with missing id — honest empty expected |
| admin.competitions | read path unresolved from route source | A2: trace first |
| admin.auth-email-diagnostics | read path unresolved from route source | A2: trace first |
| admin.orders_.$id.slip | `getOrderDetailAdmin` | opened with missing id — honest empty expected |

## Bottom line

- Fixed this round: nothing to fix on the customer-visible tab (verified CLEAN).
- 9 redirect/harness rows need routing decisions, not read fixes. 6 failed-request
  rows are the real broken reads (A2). 11 empty-state rows must not be "fixed"
  until a seeded-data re-stamp proves they are broken (else A2 will ship fake
  fixes for honest emptiness). All 27 need T037 re-stamp on one frozen SHA.

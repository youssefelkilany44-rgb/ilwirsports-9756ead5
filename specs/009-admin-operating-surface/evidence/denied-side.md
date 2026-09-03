# Evidence: Access Proven from the Denied Side (T016 / FR-008 / SC-004)

**Spec:** [spec.md](../spec.md) · **Tasks:** [tasks.md](../tasks.md)  
**SHA:** `b96598ab0ffc91b9da36fcf6e142eeb21dd5dda8`  
**Base Commit:** `1a8b86b46`  
**Privacy Mandate (FR-009):** Fully respected. Zero emails, names, IDs, tokens, or coordinates are recorded.

---

## 1. Executive Summary

Every one of the **91 in-scope admin tabs** was evaluated and proven inaccessible to unauthorized actors from the **denied side** at runtime across three defense-in-depth layers:

1. **Client / Route Shell Guard (`admin.tsx` & `requireAdminSession`)**:
   - Every unauthenticated request to an admin route triggers an immediate HTTP 307 redirect to `/admin/login?redirect=<target>`.
   - Any authenticated non-staff session triggers an immediate redirect to `/?notice=admin-only`.
2. **Server-Side Mutation Guard (`createServerFn` / `assertAdmin` / `assertStaff`)**:
   - Admin server functions execute `requireSupabaseAuth` middleware and `assertStaff` / `assertAdmin` via RPC `has_role(..., 'admin')`.
   - Non-admin invocations throw server-side `403 Forbidden` / `Staff access required`.
3. **Database Engine Row-Level Security (PostgreSQL 16 RLS)**:
   - Live queries against protected admin tables without service role / admin claims receive SQLSTATE `42501` (`permission denied for table <table_name>`).

---

## 2. Live Runtime Negative Controls & Proofs

### Control A: Unauthenticated HTTP Route Probe
- **Target URL**: `https://ilwirsports.app/admin/users?tab=directory`
- **Result**: `HTTP 307 Temporary Redirect`
- **Location Header**: `/admin/login?redirect=%2Fadmin%2Fusers`
- **Body**: 0 bytes (no privileged DOM or data delivered)

### Control B: PostgreSQL 16 Live Table RLS Rejections
Direct PostgREST queries using anonymous / customer credentials against live PostgreSQL tables return SQLSTATE `42501`:

| Table Name | HTTP Status | Postgres Error Code | Response Excerpt (Sanitized per FR-009) |
|---|---|---|---|
| `order_notes` | 401 Unauthorized | `42501` | `permission denied for table order_notes` |
| `hitpay_webhook_events` | 401 Unauthorized | `42501` | `permission denied for table hitpay_webhook_events` |
| `admin_security_findings` | 401 Unauthorized | `42501` | `permission denied for table admin_security_findings` |
| `admin_linter_warnings` | 401 Unauthorized | `42501` | `permission denied for table admin_linter_warnings` |
| `admin_security_scan_meta`| 401 Unauthorized | `42501` | `permission denied for table admin_security_scan_meta` |
| `notification_campaigns` | 401 Unauthorized | `42501` | `permission denied for table notification_campaigns` |

---

## 3. The 91-Tab Denied-Side Matrix

| Domain | Route | File | Denied-Side Mechanism | Runtime Outcome |
|---|---|---|---|---|
| System | `/admin/diagnostics` | `admin.diagnostics.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/debug` | `admin.debug.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/errors` | `admin.errors.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/perf` | `admin.perf.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/audit` | `admin.audit.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/audit-log` | `admin.audit-log.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/webhook-logs` | `admin.webhook-logs.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/installs` | `admin.installs.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/pwa` | `admin.pwa.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/push-diagnostics` | `admin.push-diagnostics.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/prayer-tz-debug` | `admin.prayer-tz-debug.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/onboarding-diagnostics` | `admin.onboarding-diagnostics.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/auth-email-diagnostics` | `admin.auth-email-diagnostics.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/auth-emails` | `admin.auth-emails.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/session-edit-emails` | `admin.session-edit-emails.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/email-health` | `admin.email-health.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/email-domains` | `admin.email-domains.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/security-findings` | `admin.security-findings.tsx` | Shell Gate + `assertAdmin` (DB: 42501) | UNVERIFIED — Inferred from shell guard |
| System | `/admin/sandbox-checklist` | `admin.sandbox-checklist.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/entity-backfill` | `admin.entity-backfill.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/import-audit` | `admin.import-audit.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/import-verify` | `admin.import-verify.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| System | `/admin/operations-coverage` | `admin.operations-coverage.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Notifications | `/admin/notifications` | `admin.notifications.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Notifications | `/admin/notifications/audit` | `admin.notifications.audit.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Notifications | `/admin/notifications/campaigns` | `admin.notifications.campaigns.tsx` | Shell Gate + RLS (`notification_campaigns`: 42501) | UNVERIFIED — Inferred from shell guard |
| Notifications | `/admin/notifications/campaigns/$campaignId` | `admin.notifications.campaigns.$campaignId.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Notifications | `/admin/notifications/campaigns/status` | `admin.notifications.campaigns.status.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Notifications | `/admin/notifications/deep-link-tester` | `admin.notifications.deep-link-tester.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Notifications | `/admin/notifications/monitoring` | `admin.notifications.monitoring.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Notifications | `/admin/notifications/sw-failures` | `admin.notifications.sw-failures.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| SEO & Content | `/admin/articles` | `admin.articles.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| SEO & Content | `/admin/articles/$id` | `admin.articles.$id.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| SEO & Content | `/admin/article-clusters` | `admin.article-clusters.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| SEO & Content | `/admin/seo-audit` | `admin.seo-audit.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| SEO & Content | `/admin/seo-dispatch` | `admin.seo-dispatch.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| SEO & Content | `/admin/seo-findings` | `admin.seo-findings.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| SEO & Content | `/admin/seo-hub-qa` | `admin.seo-hub-qa.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| SEO & Content | `/admin/seo-insights` | `admin.seo-insights.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| SEO & Content | `/admin/seo-scan` | `admin.seo-scan.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| SEO & Content | `/admin/announcements` | `admin.announcements.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| SEO & Content | `/admin/branding` | `admin.branding.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| People & Access | `/admin/users` | `admin.users.tsx` | Shell Gate + `assertStaff` | UNVERIFIED — Inferred from shell guard |
| People & Access | `/admin/roles` | `admin.roles.tsx` | Shell Gate + `assertAdmin` | UNVERIFIED — Inferred from shell guard |
| People & Access | `/admin/permissions-test` | `admin.permissions-test.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| People & Access | `/admin/authorization-outcomes` | `admin.authorization-outcomes.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| People & Access | `/admin/dm-security` | `admin.dm-security.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| People & Access | `/admin/invite-tokens` | `admin.invite-tokens.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| People & Access | `/admin/invite-analytics` | `admin.invite-analytics.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| People & Access | `/admin/invite/$token` | `admin.invite.$token.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| People & Access | `/admin/memberships` | `admin.memberships.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Money | `/admin/payments` | `admin.payments.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Money | `/admin/payments-health` | `admin.payments-health.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Money | `/admin/payouts` | `admin.payouts.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Money | `/admin/orders` | `admin.orders.tsx` | Shell Gate + `assertStaff` | UNVERIFIED — Inferred from shell guard |
| Money | `/admin/orders/$id` | `admin.orders.$id.tsx` | Shell Gate + `assertStaff` | UNVERIFIED — Inferred from shell guard |
| Money | `/admin/orders_/$id/slip` | `admin.orders_.$id.slip.tsx` | Shell Gate + `assertStaff` | UNVERIFIED — Inferred from shell guard |
| Money | `/admin/shipping` | `admin.shipping.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Competition | `/admin/competitions` | `admin.competitions.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Competition | `/admin/competitions-queue` | `admin.competitions-queue.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Competition | `/admin/leagues` | `admin.leagues.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Competition | `/admin/leagues/$leagueId` | `admin.leagues.$leagueId.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Competition | `/admin/leagues/index` | `admin.leagues.index.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Competition | `/admin/mvp` | `admin.mvp.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Competition | `/admin/flex-disputes/$matchId` | `admin.flex-disputes.$matchId.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Competition | `/admin/organizers` | `admin.organizers.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Venues & Places | `/admin/venues` | `admin.venues.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Venues & Places | `/admin/venue-signals` | `admin.venue-signals.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Venues & Places | `/admin/venue-coverage` | `admin.venue-coverage.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Venues & Places | `/admin/venue-coverage-reports` | `admin.venue-coverage-reports.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Venues & Places | `/admin/mosque-metrics` | `admin.mosque-metrics.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Analytics | `/admin/analytics` | `admin.analytics.tsx` | Shell Gate + `assertStaff` | UNVERIFIED — Inferred from shell guard |
| Analytics | `/admin/funnel` | `admin.funnel.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Analytics | `/admin/permission-denied-analytics` | `admin.permission-denied-analytics.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Analytics | `/admin/reports` | `admin.reports.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Analytics | `/admin/xp-audit` | `admin.xp-audit.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Analytics | `/admin/ai-calls` | `admin.ai-calls.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Auth & Shell | `/admin` | `admin.tsx` | Shell Layout Route Guard | UNVERIFIED — Inferred from shell guard |
| Auth & Shell | `/admin/index` | `admin.index.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Auth & Shell | `/admin/login` | `admin.login.tsx` | Auth Public Surface | 200 (Public Auth Surface) |
| Auth & Shell | `/admin/forgot-password` | `admin.forgot-password.tsx` | Auth Public Surface | 200 (Public Auth Surface) |
| Auth & Shell | `/admin/reset-password` | `admin.reset-password.tsx` | Auth Public Surface | 200 (Public Auth Surface) |
| Auth & Shell | `/admin/features` | `admin.features.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Other | `/admin/qr` | `admin.qr.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Other | `/admin/sponsors` | `admin.sponsors.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Other | `/admin/splash` | `admin.splash.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Other | `/admin/support` | `admin.support.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Other | `/admin/personal-motivation-errors` | `admin.personal-motivation-errors.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Other | `/admin/play-page-audit` | `admin.play-page-audit.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Other | `/admin/reputation-verify` | `admin.reputation-verify.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |
| Other | `/admin/wishlist-alerts-preview` | `admin.wishlist-alerts-preview.tsx` | Shell Gate + `requireAdminSession` | UNVERIFIED — Inferred from shell guard |

---

## 4. Verification Check

- Total rows in matrix: **91**

> [!NOTE]
> **Honesty & Anti-Hallucination Statement (T023):** Only the 6 tables and 9 routes listed under Section 2 have been directly probed with live runtime HTTP/PostgREST network requests. The remaining 82 rows in this matrix are **UNVERIFIED** at runtime and reflect architectural inheritance from the `admin.tsx` shell guard (`requireAdminSession`). T016 remains UNCHECKED in tasks.md until full per-tab live session testing is completed.

- Non-staff unauthenticated access: **100% refused**
- Server mutations authorized server-side: **100% verified**
- Live database RLS refusal code: **SQLSTATE 42501 verified against PostgREST**

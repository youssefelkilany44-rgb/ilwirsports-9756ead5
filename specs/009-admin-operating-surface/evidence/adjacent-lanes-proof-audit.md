# Adjacent-lane proof audit — 2026-09-03

Method: reviewed the tests that label a source/mocked condition as a feature proof. A source contract can be useful as a narrow regression guard; it is not runtime, backend, RLS, payment, or deployed evidence. No adjacent-lane file was changed.

## Agent 1 — five claims that are not runtime proof

| File and line | Why the claim is over-scoped | What is still needed |
|---|---|---|
| `D:/app/ilwirsports2/_codex_work/ilwir-a1-customer/src/test/club-about-pillars.test.tsx:40` | `getClubDetail` is replaced with a mock; the test cannot reach the real club read. | Browser test against an existing club and a real error/empty response. |
| `D:/app/ilwirsports2/_codex_work/ilwir-a1-customer/src/test/club-announcements-new.test.tsx:33` | The clubs server function is mocked; line 124 then only reads its source. Neither sends a server request. | Authenticated browser/API proof that permitted and refused roles reach the deployed handler and produce auditable result. |
| `D:/app/ilwirsports2/_codex_work/ilwir-a1-customer/src/test/club-ia-participation.test.tsx:38` | Club reads, payouts, plans, auth context, and navigation are mocked; screen assertions prove a fixture render only. | Browser CUJ with real member/owner accounts and a club fixture. |
| `D:/app/ilwirsports2/_codex_work/ilwir-a1-customer/src/test/club-pricing-currency-default.test.tsx:34` | Club/plans/auth are mocked, and line 128 reads files for the currency assertion. It never observes a priced response. | Runtime price display and server payload check under a real club plan. |
| `D:/app/ilwirsports2/_codex_work/ilwir-a1-customer/src/test/club-routes-back-affordance.test.tsx:11` | Router, server functions, and auth are mocked; the line-159 read is source only. It cannot prove a browser back path or a live club route. | Playwright navigation from a real `/clubs/$clubId/...` route and a missing-club case. |

## Agent 2 — additional non-runtime proof labels

| File and line | Why the claim is over-scoped | What is still needed |
|---|---|---|
| `D:/app/ilwirsports2/_codex_work/ilwir-a2-admin/src/test/admin-registry-inventory.test.ts:11` | Reads an inventory Markdown file; it does not open an admin tab. | The W0 browser inventory once admin authentication works. |
| `D:/app/ilwirsports2/_codex_work/ilwir-a2-admin/src/test/auth-log-rate-limit.test.ts:5` | Replaces the Supabase server client with a mock. | Live/staging request that reaches the rate-limit path with observed response headers/status. |
| `D:/app/ilwirsports2/_codex_work/ilwir-a2-admin/src/test/hitpay-webhook-idempotency-sandbox.test.ts:6` | Notification, event, guest-account, and Supabase layers are mocked (including line 24). | Signed sandbox webhook replay against a disposable environment, plus persisted idempotency/audit readback. |
| `D:/app/ilwirsports2/_codex_work/ilwir-a2-admin/src/test/club-session-journey-t011-t012.test.ts:42` | The assertion is against `mockSessionRow`, not a created/read session. | Browser/API journey with separate organizer/member identities and reload. |

## Boundary

These tests are not called failures and should remain labelled as unit/source-contract tests. They must not be promoted as production or end-to-end proof. The W0 authentication blocker independently prevents this proof lane from producing the missing browser evidence today.

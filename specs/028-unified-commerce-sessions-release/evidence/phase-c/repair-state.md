# Spec 028 scoped repair state

updated: 2026-11-01 MYT
coordinator: Codex gpt-6.1-sol
phase: REOPENED / RELEASE_BLOCKED
branch: codex/028-repair-integrate
baseline: 586c1b18e5b5718688febefc06f6d10e9fb7c5d4
verified_code_commit: 63815cc46cd4263ea609ad49d2451196f9155be1
workers: GPT-6.1 Terra, max effort

## 2026-11-01 continuation — active, not release-ready

The preceding R028-01..07 results remain historical local evidence; they do not cover newly discovered session defects or the full regression suite. Independent GPT-6.1 Sol review found four session issues: fabricated anonymous scores; obsolete fixture teams and departed players; stale open team sheets; and read failures presented as an empty roster. A focused two-file payment regression run reported 6 failed / 22 passed: four assertions target the removed inline fulfilment boundary. Luna reproduced the other two credential-error failures identically at baseline `586c1b18e`, where rail denial occurs before the intended credential check; test setup or source must be investigated without weakening the checks.

Assignments, each on its own worktree: `sessions_cfix` (GPT-6.1 Terra max, session source and focused tests), `regression_cfix` (GPT-6 Luna max, existing payment regression tests and baseline triage), `spec028_sol_review` (GPT-6.1 Sol high, read-only store/admin/MCP review). Test/compiler runs are serialized by the coordinator. Further reviewed carry-over integration and independent review are pending.

`spec028_sol_review` completed its first expanded changed-hunk pass; `money_cfix` (GPT-6.1 Terra max) now owns the refund-transition and verified-QR repair slice in `w-028-cfix-money`. Session RED evidence: 3 test files, 14 failed / 3 passed on unchanged source; GREEN and session-core results follow below. Regression baseline evidence: the two credential tests fail identically at `586c1b18e` because rail denial occurs before credential resolution.

Coordinator integration: session repair committed `3df884e59`; regression repair committed `ceb182e29`. The coordinator reran 10 files / 118 tests, all passed; serialized TypeScript exited 0; session-core PGlite script passed 39 assertions. The session worker also observed 9/9 session-core Vitest tests and targeted session component/test ESLint exit 0. These are local results, not deployment proof. The open-drawer two-second polling fallback adds read load and needs deployed performance observation.

Active work: `money_cfix` owns refund/QR and MCP QR writer; `store_cfix` owns guest card, broadcast mapping and truthful copy; `league_cfix` owns the p2-03 staff-RPC slice. The league worker reports that scheduler and staff paths share the close engine, and v2 standings can contain an unresolved tie without an identified persisted staff ranking decision. Do not invent a winner or bypass readiness; this remains under investigation.

Further RED evidence: money/QR tests initially 17 failed / 4 passed; MCP QR writer tests 2 failed / 1 passed. Worker GREEN reports 35/35 focused tests and 111/111 existing regressions; independent candidate integration/review and TypeScript remain pending. The league fixture RPC tests produced 2 failed / 5 passed against carried SQL, demonstrating that cross-season and pending-payment teams were accepted. No production migrations were applied.

New review queue (P1, awaiting assigned repair and behavioral tests): `admin-broadcast-product-launch.ts:241` persists audience variants rejected by `AudienceSchema` and `api.public.push-dispatch.ts:136-175` therefore selects no recipients; check advertised non-push channel claims against actual dispatch. `admin-create-advanced-product.ts:160` stores tier restrictions in metadata while `commerce-quote.server.ts:146-159` checks early access but does not consume that restriction; verify and enforce the existing product rule on all purchase/claim paths or safely reject unsupported configurations.

New money-state blocker (P1, root source-confirmed): `store-admin.functions.ts:1708-1709` permits generic transitions to `refunded`, then directly updates the order without the canonical provider refund, payment settlement, commission reversal or restock. `admin.functions.ts:2592-2601` already forbids that shortcut. This must be refused in the alternate server function and covered by direct server negative tests before release.

New guest journey blockers (P2, root source-confirmed): `DigitalDeliveryCard.tsx:80-82` encodes `/orders?id=...&token=...` although the guest receipt consumes `/checkout/success?order_id=...&token=...`; a signed-out second device cannot use that QR to recover the receipt. Its account CTA at lines 335-338 targets nonexistent `/auth/signup?claim_order=...`, while the existing receipt has a `resendGuestSignInLink` flow. Repair using established guest receipt/account-link authority and verify guest versus signed-in behavior without exposing tokens to logs or claiming automatic linking.

New payment-destination blocker (P1, root source-confirmed): QR confirmation stores a verified URL in `hitpay-settings.functions.ts:515-517,543-546`, while `getDuitnowQrPublicUrl` in `orders.functions.ts:77-79` always returns the legacy `duitnow-qr.png`. Checkout, Flex and league registration call that getter, so they can display a different payment destination. Use the verified active authority for all callers and fail closed on missing/unavailable QR; test update, restore, disabled and retrieval-failure behavior. Sol additionally reports restore/remove writes may ignore Supabase errors and show false success; this requires source verification and negative tests.

Related QR verification bypass (P1, root source-confirmed): the generic manual-rail setter accepts an arbitrary QR URL at `hitpay-settings.functions.ts:207-212,237-247`, while M4 readiness trusts `duitnow_qr_verified_at`. A replacement URL must not inherit a prior image's verification. Preserve the dedicated verified activation path, prevent or invalidate generic replacement, and test the direct server/RPC boundary as well as the UI.

Additional P2 review queue: `TransactionStream.tsx:65-67` infers historical payment mode from the current global setting or opaque provider reference; use persisted order mode or an honest unknown state. `store-admin.functions.ts:884-902` excludes refunded orders from GMV and then subtracts them again; reconcile the equivalent MCP analytics computation against real payment/refund truth. `admin-generate-pillar-copy.ts:17-35` invents material, construction and durability claims in its fallback; return only supported specifications or an honest unavailable state.

Inventory at the frozen candidate: `review-coverage.md` lists 1,431 files changed since first-parent commit `5054f5d6` (2026-10-24 19:43 MYT), including the 407-file candidate-vs-main diff. Within that candidate diff, Sol reports changed-hunk review of 41 files, 19 have partial review and 347 remain pending; earlier weekly changes in those same files still need review. `cross-spec-open-tasks.md` captures 364 unchecked rows across 22 task files as untriaged; checkboxes are not proof of incompletion or permission to rewrite earlier work.

Separate-connection PostgreSQL proof remains BLOCKED locally: this continuation found no `postgres`, `psql`, `pg_ctl`, `docker` or `podman` on PATH, no Windows service matching `*postgres*`, and no PostgreSQL or Docker install at the checked conventional paths. This does not establish absence everywhere on the machine. The existing PGlite checks are not a substitute for independent PostgreSQL connections.

Production SQL and main release remain gated by the exact owner phrases. No SQL write, push, publish or deployed proof has occurred in this continuation.

| Task | Final source/local acceptance |
|---|---|
| R028-01 | Required order, item, variant, product and configuration failures deny checkout; public discovery/free paths retain focused controls. |
| R028-02 | Atomic paid competition RPC; shared webhook/manual helper; explicit actor-bound admin and MCP recovery; rollback and historical retry controls. |
| R028-03 | Authorized idempotent WhatsApp claim precedes chat; truthful pending/error/fallback; existing HitPay resume remains available only for a definite existing-attempt refusal. |
| R028-04 | Server-resolved product methods, realtime/poll fallback, accessible loading/error/unavailable states. |
| R028-05 | Separate forward enum migration before RPCs; no production application. |
| R028-06 | Checkout uses the owner/valid-guest order resolver, not an empty public discovery request. |
| R028-07 | Verified quote and item identities/prices/delivery semantics drive existing orders; current product switches remain effective. |

Root independently observed: 124 tests passed / 5 skipped across 16 files; skipped Docker-backed tests did not prove concurrency or live behavior. Final snapshot-control file passed 5/5 including its added product-switch assertion. Session disposable SQL contract passed 39 assertions. Final serialized TypeScript exit 0. Narrow ESLint on both new production modules exit 0; other changed legacy files were not globally lint-cleaned. Formatting-only final copies had identical emitted JavaScript ASTs (ignoring parentheses). Static review 0 blocking / 0 non-blocking; full origin/main diff whitespace clean; repo-info verifier passed. No local production build.

Read-only convergence audit found the delivery-classification defect, reproduced it, and verified the repair. No further scoped source defect was observed in that bounded audit. This is not an exhaustive no-bugs guarantee or deployed proof.

Release blockers: production migrations (including three new repair files) unapplied; exact APPLY PRODUCTION SQL absent. MERGE MAIN absent; no push, Publish or deployment. Unsafe/conditional p2 source branches excluded, with concrete dispositions in carryover-review.md. Separate-connection PostgreSQL proof and deployed Phase D remain unrun. Original eight lane merges are preserved, not repeated.

Coordination is file-based/asynchronous. Worker snapshots remain in their isolated worktrees; the committed integration branch is authoritative for these repairs. Source acceptance is 7/7; overall Phase C/D release acceptance remains NO-GO.

# Plan 034 — Phases A/B/C/D
## A — audit and architecture
Baseline commit 3a9225eab; preserve latest bot commits. Read Spec 033 and main guards. Standalone staff route is React local state, session Arena has server state: never coalesce. MDN: CSS orientation reflows; screen.orientation.lock is limited. Existing SW offline.html fallback cannot reload Arena fully offline.
Design choice updated by owner 8 Nov: restore the original seven primary tabs; Arena remains accessible from the Home entry and public /arena URL, not the bottom bar. Preserve >=44px targets. Store connector is currently internally failing; leave prices untouched. Weather uses venue Open-Meteo hourly values; mosque data must come from verified provider.
## B — implementation
Public standalone component/route plus staff alias and Home-only entry (owner override 8 Nov; no primary Arena tab), responsive scoreboard and offline cache. Active companion topic actions and useful voice errors. Two-letter visual team names with full accessible name. Dimensional mosque marker and timestamped journey/session rain UI. Canonical session names and permissions, local vs synced bookkeeping.
## B2 — 8 Nov annotations, risk-ordered live-safe patch
1. Prefer read-only provenance and pure helpers before UI edits. For My Sessions isolate history entitlement failures without weakening history access; render grouped-query error/retry, test hosting/active.
2. For avatars compare original versus Supabase transformed pixel framing and rendered container sizes. Preserve original uploads and all membership effects; scope any image fix to the proven rendering boundary.
3. Wind direction comes only from current Open-Meteo wind_direction_10m, an optional nullable field, with 0..360 validation. Keep existing speed and unavailable state.
4. Phone contact is a privacy review gate: host-only payment access ≠ permission to share player phone numbers. Require evidenced opt-in to direct host contact rather than recycling consent to platform transactional WhatsApp. Existing Chat remains available.
5. Existing mosque source and map stay unchanged unless a reproducible provider bug is established. Manage Sheet fixes stay local to menu/editor, no universal modal redesign.
6. Unit + source contracts, explicit negative controls, 375px browser, strict release guard, no live money/roster/profile mutations and no local production build.

## B3 — 8 Nov Arena + chat polish, dependency and ownership plan
- Sync Lovable bot main first, and restore auth broker revision gate removed by bot in previewAuthStorage.ts. No production writes or manual rewrites of generated routeTree.
- Navigation lane: main-nav.ts + matching nav source contract. Remove only Arena item, keep Home entry and public route.
- Arena lane: StandaloneArenaPage.tsx plus a pure arena-local-event/clock helper for tests. Correct the existing paused-clock duration-reset effect before visual changes. Decrement foul and red cards directly and record corrections in local history. Preserve offline localStorage, announcer, buzzer, resets and session/server Arena isolation.
- UI lane (same Arena owner): make header semantic/compact with existing brand asset and safe-area; explicit contrasting z-index over ambient background, crisp opaque game-length footer, tighter mobile layout. Use screenshot evidence instead of glassmorphic blur.
- Chat avatar lane: ChatBubble.tsx uses the already-fixed shared PlayerAvatar rendering with a more visible 40px face and existing tier ring, preserving existing chat actor permissions.
- Data/privacy lane: no WhatsApp button until explicit host-contact disclosure grant exists. The existing platform transactional consent is not a substitute. Store MCP still blocked.
- Focused tests first; stop and report blockers on failed security guard. Keep 7-Nov and 8-Nov verified changes intact; no local production builds, no force push.

## B4 — 8 November annotated browser follow-up
Phase A evidence: My Sessions stale Trending subfilter and missing host row; GK pitch Move may be clipped by overflow-hidden; DEMO tools unexplained; mobile Arena footer blocked actions; native buzzer select unreadable; store MCP tools fail before telemetry. The existing host session is live with capacity 28/fee RM18 and must not be mutated for testing.
Phase B: isolated standalone Arena offline snapshot ledger, game navigation, editable names, completed-game standings, local archive/finalize/new series, high-contrast buzzer buttons and /play QR. No official session Arena server writes. Sessions: actor-scoped host union, clear query failures, filter normalization. Lineup: on-pitch Move relocation and host-only fallback. Payments: DEMO explanation/confirmation; direct WhatsApp still requires independent opt-in.
Phase C: pure tests for 4 teams, same-name/incomplete game, local storage, My Sessions host visibility, lineup move guard and payments DEMO; TypeScript, source/diff review, session-core; real 320/375/493/landscape guest and authorized host click checks.
Phase D: guarded commit and fast-forward push preserving bot auth guard, publish with Lovable connector, custom-domain feature fingerprint/route smoke, truthful NO-GO if P0/P1 unresolved. No schema changes or live transaction/roster edits.
Research: Shopify browser WebMCP and UCP shopper tools are distinct from permissioned Admin GraphQL product variant/discount/refund workflows. Follow least privilege; no unconstrained payment gateway writes.

## B4 — explicit host WhatsApp contact consent (8 Nov web-researched)
WhatsApp official Help Center wa.me URLs support mobile/desktop click-to-chat and editable prefilled text, not automatic sending. Malaysia PDPA disclosure principle applies; existing WhatsApp opt-in only covers ILWIR's review-link messages. DO NOT reuse it to disclose player profile.phone. Implement service-only per-session consent and contact audit tables, player-controlled opt-in off by default, verified E.164 phone requirement, host ownership and active unblocked session participant re-check on EVERY host click. Keep numbers out of the payment listing and MCP host roster. Two-step host UI is intentional for mobile popup gesture compatibility: check and audit first, then user taps actual external wa.me link. When no permission, route to existing private session Chat; no auto-send. New tables only, forward migration with lock_timeout 8s; first dry-run and check locks, never apply unreviewed DDL under busy traffic. Tests must cover unauthorized access, opted-out revocation, host transfer, blocked player and verified-phone guard with isolated authenticated accounts. Price changes remain MCP ONLY.

## C — integration QA
TDD source tests, TypeScript, session-core-contract 39 assertions if touched, responsive Chrome 320/375/493/1280 portrait+landscape, offline boot/reload, real mobile audio where available; isolated account deep-link and host/staff sandbox workflows; no customer financial mutations. Diff review and normal pre-push guard; never local production build unless specifically requested.
## D — release
Fetch origin/main, preserve bot migrations, fast-forward only, guarded GitHub push/PR. Explicit Lovable deploy_project, compare editor/main/custom domain SHA, probe root/store/sessions/about 10x each under 5 sec, run live-smoke and evidence matrix. No complete claim while P0 unverified.

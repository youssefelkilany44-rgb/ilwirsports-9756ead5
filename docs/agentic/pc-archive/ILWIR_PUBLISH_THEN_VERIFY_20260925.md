# ILWIR SPORTS — source closure, owner Publish, live-URL acceptance

Status: execution amendment to existing Spec 014, not a new specification.
Owner workflow: finish coding with essential source checks; owner publishes through Lovable; perform full browser acceptance on https://ilwirsports.app with HitPay SANDBOX; decide live-money readiness separately.

## 1. Immediate override: stop the local-runtime detour

This instruction supersedes earlier requirements to stand up a complete local candidate/backend or finish browser E2E before Publish. It does not remove essential build, type, authorization, payment, or migration checks.

Use the existing branch `repair/runtime-0924` and PR15 in `youssefelkilany44-rgb/ilwirsports-9756ead5`. Keep one integration owner and the existing Spec 014 task ledger. Do not create another architecture phase, clone the app, reinstall all skills, or rewrite working commerce.

Inspect the current task-owned processes once. The screenshot showed Wrangler started with `dev --local --ip 127.0.0.1 --port 4185`, PID 40148 at capture time, with redirected output. Do not assume that historical PID still identifies the same process. Verify executable, command line, creation time/ancestry and task ownership before stopping only this local server and its descendants. Do not kill every Node, Bun, Chrome, Docker, or agent process. Preserve edits and logs needed to explain the stop. Do not launch a replacement local server.

The uploaded transcript records:
- Migration/fixture corrections checkpoint pushed as `1ea1c6290b64ce641da7cf3fb446e33b7cdae46c`.
- Later local code commit `04961b3011bcca2117ab997f2c8852330a3536a6`: admin hydration/entry-path repair and nested order-detail Outlet; 37/37 affected tests reported.
- Isolated `tsc --noEmit` EXIT=0 and Nitro BUILD_EXIT=0 at the later snapshot.
- Target-shaped PostgreSQL 17 migration replay previously reported 33/33. This is not a full production-schema or browser replay.
- At this review's GitHub read, PR15 remote remained `1ea1c629…`; Lovable editor/main baseline was `1b62140d…`. Refresh; do not overwrite newer work.

Do not repeat the old claim that typecheck is still timed out. Inspect final artifacts and update the ledger. Reuse valid evidence when source, dependency and configuration inputs are unchanged. A documentation-only change does not justify repeating every unrelated test. A material code/schema change does require the relevant regression tests.

## 2. Roles and stopping rules

Implementer: current OpenCode/Codex session, current branch. Finish code, focused regression, typecheck/build and migration review; commit/push normally, update PR15. No forced pushes.

Reviewer: bounded independent review of changed code and affected contracts. No second writer changing shared files simultaneously. A reviewer must distinguish a new defect from an already-fixed or superseded finding.

Browser tester: existing Antigravity/Chrome/Playwright after owner Publish. No application source writes. Return reproducible failures and evidence to the implementer. Retest repaired and affected paths after the next authorized Publish.

Lovable: synchronized build/publish target. Do not start parallel security-fix or redesign jobs during integration. The owner clicks Publish. Read-only connector calls are preferable to new agent turns because previous Lovable turns generated metadata commits even when asked not to edit source.

Keep at most one heavy local validation command running on this PC. Reuse the existing lockfile-correct dependency environment. Do not create another worktree per gate. For a stalled command, inspect its progress/log once; record an exact blocker rather than cycling through package managers, shells and server launchers indefinitely. Capture final evidence once per frozen code snapshot.

## 3. Source closure: priority order

Priority 1: customer Store and merchant administration; HitPay; order lifecycle; chat-first support; admin unread, push and email delivery paths.

Priority 2: sessions, admission/capacity, payment where applicable, host controls, check-in/QR and XP.

Priority 3: memberships, paid-club activation, community clubs, Flex League and Team League. Trace cross-domain dependencies even when implementing in this order. A shared payment toggle cannot silently enable an unverified billing surface.

Priority 4: remaining seven-tab navigation, account/profile/deen, visual polish and low-risk nonblocking improvements. Do not sacrifice readable forms or an operable order screen for additional animation or decoration.

For each existing requirement, record: IMPLEMENTED_WITH_SOURCE_EVIDENCE, FIX_REQUIRED, POST_PUBLISH_VERIFICATION, or BLOCKED_WITH_EXACT_CAUSE. Do not relabel a missing browser result as a source defect or a passed unit suite as a completed customer journey.

Fix demonstrated release-critical defects. Do not use the request for future extensibility to introduce microservices, a new commerce engine, a new payment integration, or a new UI framework. Preserve the established stack and real product media.

## 4. Store and money contracts

Reuse current canonical pricing, checkout, inventory, payment, order, refund and entitlement services. UI components must not become a second authority for financial state.

A. Catalog and administration
- Admin can create/edit a draft, upload real media, manage variants, set price/availability/inventory policy and publish/archive intentionally.
- Store, PDP, cart, checkout and active feeds agree on variant, price, availability and purchasability.
- Preserve flagship media; do not regenerate or silently discard real images/video.
- Separate physical finite-stock, preorder, free, digital, power-up/entitlement and membership behavior where supported by the existing catalog contract. Do not display unsupported choices as functional.
- Validate server-side; errors stay linked to input fields and preserve entered values. Draft products must not leak as purchasable inventory.

B. Checkout and authoritative payment
- Server computes currency, variant prices, discount eligibility, shipping and total from canonical data.
- Reserve/decrement finite stock atomically under the existing inventory policy. Preorder proof is not finite-stock proof.
- Distinguish order submitted/pending, payment verified, failed, expired, cancelled, fulfilled and refunded. Never tell an admin an unpaid order is a paid sale.
- Verify the actual configured HitPay webhook version, signature and payment/order/mode/currency/amount binding. Do not paste a generic handler for a different webhook format.
- Duplicate clicks, callbacks and webhook deliveries must not duplicate charges, financial effects, inventory changes or entitlements. Persist event identity and reconcile ambiguous outcomes.
- Browser redirect is not payment authority. A customer closing the browser must not prevent backend confirmation.
- Do not loosen authorization, invent payment success, or mark an order paid through SQL to make a journey pass.

C. Merchant operations
- Order list, direct detail URL, refresh, email/push deep link and client navigation work for an authorized operator. Member and signed-out controls remain denied or directed to sign-in appropriately.
- Detail shows human customer identity, order reference, purchased variant/quantity, totals/currency, payment mode/status/reference, shipping contact/address, fulfilment/tracking, timeline and the next valid actions.
- Packing/shipping/delivery actions validate current state. Tracking updates persist and customer-visible status follows authoritative state.
- Cancellation, refund and restock are distinct decisions. Preserve the existing opt-in restock behavior; do not turn every refund into inventory restoration.
- Full/partial refunds cannot exceed the valid refundable amount. Retry, replay and out-of-order provider snapshots do not repeat financial or stock effects.
- Digital/entitlement reversals follow the actual product contract, not physical shipping logic.

D. Admin order alerts
Logical event names below describe the contract; map them to existing code constants rather than creating duplicate infrastructure.
- Order submitted: accurately labelled pending/order-created alert if the product contract requests it.
- Verified order paid: durable event -> correct admin recipient set -> admin inbox/unread -> FCM + internal email -> exact admin order deep link.
- Keep payment success separate from notification success. A mail/push failure must not undo a settled payment or falsely claim notification delivery.
- Reuse existing durable queue/event/retry mechanisms. Add only the smallest missing reliability seam when necessary.
- Separate queued, provider accepted, device/inbox received, opened and clicked evidence. Never call FCM-send success a device-delivery pass.

## 5. Chat-first support: every relevant membership persona

Customer support stays in-app chat-first. Internal admin email is an alert/fallback, not a replacement for the support conversation.

Persisted user message -> correct support thread -> admin unread state -> admin push + internal email -> deep link to that thread -> authorized reply -> user sees the reply and unread state settles correctly.

Verify free and each paid tier under the current entitlement contract. Include a downgraded/expired subscriber where applicable. Support access must not disappear just because a premium subscription expired, unless an explicit existing policy says otherwise.

Test refresh, reconnect, duplicate send/retry, multiple open tabs, attachments if supported, denied cross-user thread access, internal-note privacy, unread count reconciliation and notification failure recovery. Preserve message text on send errors. Do not expose sensitive message bodies, full addresses or secrets on a lock screen/email merely to make alerts informative.

Do not confuse customer-visible conversation messages with internal operator notes. Admin-to-user reply must not generate a false new-customer-message loop. Define clear notification deduplication and anti-spam behavior without silently dropping the first actionable alert.

## 6. Sessions, clubs and competition journeys

Use the repository's current roles, fees, membership matrix, sport rules and lifecycle definitions. External products are references, not permission to replace ILWIR policy.

Sessions: discovery/filter/map -> real session detail/deep link -> eligibility and price -> join/request/payment -> confirmed/waitlisted state -> host roster -> check-in window -> authorized QR issuance/consumption -> attendance -> idempotent XP -> result/history. Include full capacity, last-place contention, duplicate join, closed/private visibility, cancellation/refund where applicable, rescheduling, no-show, revoked membership, Asia/Kuala_Lumpur date boundaries and refresh/deep-link behavior. Do not equate RSVP or self-attestation with verified attendance.

Clubs: create -> owner role -> join policy open/request/closed -> application/approval -> member/manager permissions -> roster/chat -> sessions/competitions -> optional paid-club entitlement -> leave/expiry/ownership transfer. Keep directory hubs distinct from community clubs under the established contract; no accidental club-limit or paid-membership treatment for hubs.

Flex League: registration/eligibility -> entry fee if configured -> singles/doubles identity -> season/division placement -> challenge -> accept/decline -> schedule/venue -> token/expiry/rotation -> side-aware scans -> score submission -> opponent confirmation or dispute -> organizer resolution -> standings/history -> season close/playoffs only as implemented and specified. Test cancelled/void matches, repeated opponents, missing opponent action, expired QR, partners, invalid score, replay and role denial.

KOTAM is a useful visible reference for singles/doubles seasons, results, rankings and playoffs. Do not copy its current fee, points or winner-only reporting rule into ILWIR unless already specified. Sport-specific rules must be validated and versioned per competition so a future sport does not inherit tennis-only assumptions.

Team League: team/captain registration -> roster invitations/eligibility -> fee/approval -> roster lock -> fixtures/venue/byes/conflict handling -> lineup/attendance -> score sheet -> opposing captain confirmation/dispute -> authorized correction -> standings/tiebreaks -> playoffs/champion/archive where supported. Include withdrawal, postponement, forfeits, score correction, membership changes and appropriate communication. Do not fabricate results or mutate real standings during QA.

## 7. Minimal pre-Publish gate and coordinated rollout

Keep these BEFORE production changes:
- Diff/secrets review and actual final source SHA.
- Focused regression for changed high-risk code and relevant consumers.
- Exit-zero authoritative typecheck and production build, reusing matching valid evidence where appropriate.
- Exact pending migration reviewed against current target metadata: types, grants, policy names, trigger bindings, RPC signatures and deploy compatibility.
- Existing real PostgreSQL regression for changed permission/concurrency SQL. This is not a full local app server requirement.
- One bounded independent review, and explicit known-blocker list.

Do not require a second local complete Supabase/HitPay/FCM runtime or local browser E2E before presenting the source-ready packet.

Owner packet: current main and repair SHA, code diff scope, gate evidence, exact pending migrations/checksums, backup/recovery prerequisites, current-live compatibility, necessary feature/maintenance controls, desired final deployed identity and post-Publish smoke checklist. Check whether merging main triggers another deployment; never assume Lovable Publish is the only trigger.

New scanner depends on an RPC and stricter permissions may affect old clients. Choose an evidenced expand/compatibility sequence or an approved controlled maintenance window. Do not blindly apply SQL then leave incompatible old code running. Do not publish new code before required RPCs exist. Retain authorization throughout. Rollback must account for changed schema and pending events, not just switch the frontend SHA.

Merge and production SQL keep their existing explicit approval boundaries. The owner clicks Publish after the agreed source/schema sequence. This packet does not itself perform or authorize a live payment-mode switch.

After Publish verify the actual built deployment, not just the editor SHA or a manually changed JSON file. Identify source SHA, relevant migration versions and payment mode. A stale or unknown identity is a release-observation failure to fix; do not hide it by stamping unrelated source.

## 8. Post-Publish acceptance: published URL, sandbox money

Target: https://ilwirsports.app. Never silently substitute localhost, editor preview or an older deployment for this acceptance stage.

Use owned test products, orders, sessions, clubs, competitions and dedicated personas. Use verified test-only recipient/device sets. Sandbox money does not make the production database disposable: orders, email, push, inventory, standings and analytics can still be real. No live-user broadcasts, load tests, destructive security fuzzing, customer-record changes or real-money purchases without separate scope/approval.

First smoke:
1. Identity and sandbox mode.
2. Public Store/PDP/cart and session detail.
3. Real supported admin login -> direct Orders -> exact order -> refresh; member/signed-out denial; preserve intended destination after sign-in.
4. Support customer/admin opening and authorized visibility.
5. No new fatal console/network or leaked private-data response.

If smoke fails, halt dependent journeys and return one reproducible patch set. Continue independent safe checks. Never run the whole matrix repeatedly against a known broken deployment.

Full acceptance order:
1. Finite-stock purchase with actual sandbox provider completion; callback recovery; exact admin order; email and device push; fulfilment/customer status; full/partial refund and explicit stock handling.
2. Same process for supported product-kind differences; guest/new/returning/free/paid/expired-member distinctions.
3. Customer support send, admin unread/email/FCM, deep link, reply, reconnect and cross-user denial.
4. Recurring memberships: activation, repeat callback, renewal, failed renewal/recovery, upgrade/downgrade/cancel/expiry under existing rules. Simulated time/unit evidence is labelled; do not claim months of real provider operation from one payment.
5. Session lifecycle; clubs/optional paid-club; two-user Flex and Team League.
6. Seven-tab navigation, mobile input/keyboard/Back/deep links, accessibility, performance, analytics and PWA/service-worker update recovery.

For every tested control record:
actor + precondition + URL + entered input/action + expected result + actual DOM/UI + backend outcome + notification/provider outcome + refresh/retry result + build identity + evidence + disposition.

A route count, screenshot, accessible button, HTTP 200 or successful API request is not proof the user's goal completed. Identify disabled controls with their valid reason. Do not click every destructive button on a real account just to achieve a coverage percentage.

## 9. Browser tools and artifact limits

Reuse existing system Chrome and Playwright. A browser driver running on the PC and opening the public website is NOT hosting another copy of the app. Do not start an app webServer from Playwright config for deployed acceptance.

Use Chrome DevTools MCP for interactive console/network/performance diagnosis if already available. Use existing Playwright tests/scripts for reproducible multi-persona journeys. A new MCP installation is optional, not a release dependency; verify installed versions and documentation before adding one. Keep one controller per browser/context. Never share an admin context with a member control test or let parallel agents control the same page.

Use role/label-based locators, bounded waits for the relevant state or response, and web-first assertions. Do not wait for networkidle on constantly connected realtime pages or for a dev server to exit. Do not hide races with blanket sleep/retry loops. Keep screenshots for key states/failures, traces on failure, and sanitized result summaries. Avoid continuous full-session video, many duplicate browser downloads or captures containing authentication material.

Use real visible browser/device testing for OS push permissions, background notifications, taps, installation, camera scanning and platform-specific behavior. Headless smoke is not equivalent evidence. A device controlled only by the owner needs an explicit small human checkpoint, not a fabricated pass.

## 10. Product grading — proposal, not a current score

Track functional coverage separately from quality scores. For each category report tested/required scenarios, PASS/FAIL/BLOCKED/NOT_RUN, evidence and score if assessable.

Proposed weights:
- UI/UX and accessibility: 20.
- Store, payment, order and membership correctness: 30.
- Sessions, clubs and competition correctness: 20.
- Authorization/privacy/data integrity: 20.
- Notifications, recovery, observability and measured performance: 10.

Do not renormalize a small tested subset to a flattering whole-app score. Show provisional earned points and missing coverage. Withhold an overall grade when critical areas remain untested. A severe payment/auth/data-loss defect blocks release even with attractive visual scores. An engineer's self-score is not a product-readiness grade.

Premium UI standard: clear hierarchy, strong typography, restrained ILWIR obsidian/emerald/gold, consistent spacing, readable contrast, useful empty/error/loading states, accessible forms, keyboard-safe chat and unobstructed primary actions. Distinguish mockup/style critique from actual operator task completion. No invented users, sales, urgency, stock or performance measurements.

## 11. Future-feature contract for any implementing agent

Amend the existing AGENTS/runbook/architecture guidance rather than adding a conflicting framework. Keep business modules in the current app; improve boundaries incrementally, not via a prelaunch rewrite.

For EVERY change, write a short impact record in the existing task/PR:
- Goal and existing contract being extended; relevant files and consumers.
- Actor, ownership, eligibility and server/DB authorization.
- Validated input, money/time units, optional/null semantics and output schema.
- Legal old->new states and authoritative durable write/transaction boundary.
- External side effects: payment, email, FCM, inventory, entitlements, XP, standings.
- Duplicate/concurrent/retry/timeout/out-of-order behavior and recovery.
- Affected frontend views, query keys/cache invalidation, events and consumers.
- Schema/API compatibility, migration ordering, rollback and old-client support.
- Small behavior/contract/security tests and the post-Publish journey delta.

Implementation discipline:
1. Read the existing task, service and caller before adding a parallel implementation.
2. Keep presentation separate from authoritative business decisions.
3. Use explicit safe projections and typed contracts; do not select sensitive columns or assume the target database contains an unverified column.
4. Reuse pricing, role, entitlement and transition helpers. UI visibility never replaces authorization.
5. Commit durable state before reporting success. Use existing idempotent event/notification mechanisms; capture retries without duplicating business effects.
6. Add fields/contracts compatibly where possible. Do not edit an applied migration, reclassify historical orders using current mutable catalog data, or break old payment callbacks.
7. Test the smallest changed boundary plus affected integration paths. Run broader checks at defined checkpoints, not after every sentence in HANDOFF.
8. Record source-ready and deployed-verified separately. Keep one concise current status at the top and archive history instead of repeatedly rereading thousands of stale handoff lines.

No process can guarantee zero future defects. The objective is changes with understood impact, early regression detection, contained failures and a reliable recovery path.

## 12. Safe PC cleanup — do not turn release work into data recovery

The transcript lists many worktrees. A Git branch reference is not a full project copy; worktree files, independent dependency installs, build outputs, traces and container storage need actual size measurement.

Start with a bounded read-only inventory: path, size, git-common-dir, active process, dirty/staged/untracked files, unique/unpushed commits, lock status and junction/reparse target. Do not traverse shared/junctioned node_modules and count or delete the target as though each link were an independent copy.

Keep the active repair worktree, its valid dependency installation, current regression source, minimum latest evidence, credentials outside Git and any unique unfinished work. The common Git directory was historically inside workspace-move-recovery; verify with git rev-parse --git-common-dir before any cleanup. Never delete its host as an apparently old checkout.

Within the owner's cleanup request, remove only positively identified inactive, disposable task-owned temp/build/cache files after preserving useful evidence. For actual historical worktree removal, first prove it is clean, unused and contains no unique work, then present exact paths/bytes for approval and use Git's normal worktree commands. Dirty/locked/detached/unmerged paths need explicit disposition. A bundle saves committed objects, not unstaged/untracked files.

No blanket Stop-Process node, git clean -fdx, forced worktree/branch deletion, Docker volume prune, deletion of QA vaults or indiscriminate Downloads cleanup. Removing branch labels alone will not solve gigabytes of duplicated dependencies. Report measured reclaimed bytes, not guessed savings.

## 13. Final output and payment cutover

Return ONE current ledger:
SOURCE_SHA / PUSHED_SHA / SOURCE_GATES / PENDING_MIGRATION_PLAN /
READY_FOR_OWNER_PUBLISH / DEPLOYED_IDENTITY / PAYMENT_MODE /
POST_PUBLISH_COVERAGE / STORE_LIVE_READINESS / GLOBAL_LIVE_READINESS /
P0_P1_BLOCKERS / EXACT_OWNER_ACTION.

Store readiness is not automatically whole-app readiness. Verify what the payment-mode switch enables; do not activate unverified recurring/league billing through a global switch. No automatic production key switch. After relevant sandbox gates pass, the owner approves a small controlled live transaction with defined amount, method, recipient and recovery procedure; reconcile its outcome before broader selling. Do not promise a calendar deadline as proof of correctness.

## Research references (patterns, not replacements for ILWIR requirements)

- Cloudflare Workers local development: https://developers.cloudflare.com/workers/local-development/
- PowerShell Start-Process: https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.management/start-process
- Chrome DevTools MCP: https://github.com/ChromeDevTools/chrome-devtools-mcp
- Playwright MCP: https://github.com/microsoft/playwright-mcp
- Playwright test practices: https://playwright.dev/docs/best-practices
- Firebase web receive/foreground/background behavior: https://firebase.google.com/docs/cloud-messaging/web/receive-messages
- Git worktree safety and shared repository: https://git-scm.com/docs/git-worktree
- Shopify modular design experience: https://shopify.engineering/shopify-monolith
- Google SRE release engineering: https://sre.google/workbook/canarying-releases/
- Shopify refunds and optional restocking: https://help.shopify.com/en/manual/orders/refund-cancel-order
- Shopify staff/customer event notifications: https://help.shopify.com/en/manual/fulfillment/setup/notifications
- HitPay sandbox testing: https://hitpayapp.com/sg/blog/hitpay-sandbox
- KOTAM visible competition reference: https://www.kotamleague.com/
- TeamSnap tournament roster/schedule/standings settings: https://helpme-admin.teamsnap.com/article/2391-manage-tournament-event-settings

Primary local evidence: uploaded ILWIR execution transcript, through the final Wrangler launch. Live connector observations made for this review do not prove untested browser or provider outcomes.

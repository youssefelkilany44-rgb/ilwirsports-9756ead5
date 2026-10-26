# ILWIR SPORTS — Reconciled Release Execution

Prepared 25 September 2026. This is an execution handoff, not a claim that its remaining tasks have been performed.

**Objective:** Finish the existing release through one reconciled candidate, actual customer/operator acceptance and a defensible HitPay cutover decision. Continue Spec 014. No new Phase A, Spec 015, commerce replacement, or general redesign.

## 1. Refresh the baseline before any write

Repository: `youssefelkilany44-rgb/ilwirsports-9756ead5`

Lovable project: `30f83fcd-12f5-4c50-9ee3-df47d5332543`

Live application: `https://ilwirsports.app`

Observed source main / Lovable editor: `b090c71999d010d8cfb848740e4a83409b2b3a20`

PR15 repair branch: `repair/runtime-0924`

PR15 observed head: `0ba9ff7cabf8a2d901fcfb76bbbb070105b6e648`

Observed comparison: **1 ahead / 11 behind**, merge base `548ab7caceedb43f0cef48e4a17023ed53094e64`.

This supersedes both the old zero-behind handoff and the intermediate three-behind snapshot. Lovable continued editing during the review. Never hard-code these as future truth.

Read the reconciliation comment:
https://github.com/youssefelkilany44-rgb/ilwirsports-9756ead5/pull/15#issuecomment-5822404037

The latest public frontend SHA was not independently retrieved in the review. Editor SHA and `is_published=true` do not establish the currently served build. The database changes below were inspected directly and are already live.

### Worktree and writer safety

Locate the actual checkout by its Git remote and worktree metadata. Historical paths such as `D:\app\ilwirsports2`, `extracted_app`, and `_codex_work/workspace-move-recovery` are hints, not authority. Do not write in an extracted or stale tree merely because a previous agent used it.

Read the active `AGENTS.md`, relevant HANDOFF, current Spec014 tasks/evidence, and skill manifest. Do not load all historical transcripts or hundreds of skills into the active context.

Fetch remote refs, record `git status`, `git worktree list --porcelain`, current HEAD, main, and ahead/behind. Reuse the owned repair branch where safe. Preserve other writers' uncommitted work.

Let any already-started Lovable edit finish. Do not start additional independent Lovable code or database repair jobs during integration. Merge fresh main INTO the repair branch deliberately, preserving PR15 and subsequent Lovable work. No force-push, reset-hard, blanket ours/theirs, old PR10 merge, or historical-worktree cleanup.

Keep PR15 as the integration vehicle while it remains open and appropriate. If someone has already merged it, continue from the resulting current main rather than recreating its changes.

## 2. One integrator, bounded specialists

OpenCode remains the sole canonical writer and integrator. Use up to four independent specialists when the installed harness genuinely supports them. Each receives a bounded task, file ownership, fixture namespace, relevant source, acceptance criteria and at most 1–3 relevant skills. Shared database fixtures, source files and browser accounts must not be edited concurrently.

| Lane | Deliverable | Skill routing, only when actually available |
|---|---|---|
| Security and database | Reconciled policy/projection/QR integrity patch and role tests | security-review, postgres-patterns, database-migrations; systematic-debugging as needed |
| Commerce and operations | Real merchant/customer/order/refund/member evidence | existing HitPay skill, ILWIR admin-store/orders skills, webapp-testing |
| Sports and realtime | Session/QR/Flex/Team two-user state transitions | existing sports rules, webapp-testing, behavior-focused testing |
| Product experience | Measured UI/state/accessibility/performance repairs | ui-ux-pro-max; Impeccable critique/audit/harden/polish if installed; existing accessibility/performance skill |

Use ECC for the existing rules/hooks/context conventions, Superpowers for debugging/testing/review discipline, and Ruflo only as the existing coordinator where it is already working. Do not layer competing orchestration engines, reinstall the whole PC, overwrite MCP settings, or download 900 skills to begin work. Verify actual skill paths and invoke/read their content before claiming use. A missing optional skill must not stop an otherwise executable task.

The approved product/spec already supplies the plan. Use implementation and convergence, not a new open-ended brainstorming phase. An independent reviewer checks the combined diff before release.

## 3. Establish a reproducible test environment immediately

The previous repair run used junctioned dependencies with missing PGlite and a mismatched Vitest/Chai surface. It reported 7,764 passing tests, one failing assertion and six failed test files. Its three type errors were baseline-unchanged, not a clean typecheck.

Create an isolated validation checkout/dependency directory at the reconciled SHA. Do not recursively remove a shared node_modules junction target. Read the repository's package-manager, runtime, lockfile and installation conventions. Use the corresponding frozen install (`npm.cmd ci` when package-lock/npm is authoritative); do not upgrade dependencies or rewrite the lockfile merely to obtain green output.

Run the exact focused release suites, typecheck, the full configured unit suite, relevant real PostgreSQL tests, diff check and production build. Run memory-heavy commands sequentially. Save command, SHA, exit status and machine-readable result.

If an error remains, compare only the relevant failure against the same base environment and classify it. Fix real regressions. Do not delete tests, add blanket skips, raise all timeouts, or turn unresolved imports/offline requests into success. Isolation-green flakes remain reliability findings, not proof that a full run was clean.

A skipped Cloudflare branch preview does not explain every GitHub check. Inspect actual job/step evidence when available. A 403 is UNKNOWN; no executed steps is infrastructure evidence. Never promise unavailable CI will supply the missing last mile. Do not repeatedly trigger dead workflows.

## 4. Preserve PR15's verified intent

`src/lib/sessions.functions.ts` must use the production-supported, consumer-complete projection. Preserve `fee_cents`, remove nonexistent `price_cents`, and exclude attendance secrets. The PR14 wildcard issue was historical; PR15 addresses the later schema mismatch too.

Test the actual application server function and routes as well as a direct database projection: session feed to detail, direct slug/legacy link, anonymous preview, login return, ordinary member, host and relevant private/club cases. Preserve payment/venue/team/participant fields legitimately consumed by those screens. Do not weaken RLS or expose QR secrets to make the page work.

Support identity hydration already exists. Preserve the batch profile fetch and display-name/username fallback; reproduce any remaining UI issue instead of implementing a duplicate system.

The earlier guest success errors used a synthetic nil token; they are not a demonstrated ordinary guest-checkout regression. Preserve denial of invalid tokens and prove a genuine issued-token return/refresh/recovery journey when running commerce acceptance. Do not make guest lookup accept fabricated tokens.

## 5. Reconcile the newer Lovable security work

### Already-applied migrations — inspect, do not blindly reapply

- `20260924205805_8246f300-4b6f-47a2-8daa-64cc4fce0e6c.sql`
- `20260924211019_b29c730d-1638-42f0-bf29-ef2e54ed0400.sql`

The first scopes reads of session team sides, Flex attendance and Flex reactions. The second revokes general Flex table SELECT, grants non-secret columns and creates `get_flex_match_qr_token`.

The production catalog after the second migration showed authenticated direct SELECT of `flex_matches.qr_token` is false. Do not report the original broad token read as still untouched.

### Remaining attendance-integrity boundary

Read-only inspection found:

- Authenticated UPDATE privilege on Flex scan timestamps and match status, with a participant/organizer row policy.
- An attendance INSERT policy allowing a row when `user_id = auth.uid()` or the caller is an organizer/admin.
- No non-internal attendance-table triggers. The match trigger inspected is a BEFORE INSERT anti-grinding check, not UPDATE scan verification.
- The new QR RPC returns the shared token to match participants/admins. Hiding it from unrelated users does not alone establish that an attendance claim passed the approved check-in ceremony.

These are source/catalog findings. No production bypass write was performed by the reviewer. Reproduce on disposable/owned fixtures; do not use real matches to demonstrate an exploit.

Audit the whole chain: who issues/displays a challenge; who can read it; who consumes it; which actor/side/match it binds; validity window; direct table INSERT/UPDATE; replay; concurrent scans; attendance rows; status; XP; audit and retry recovery.

A valid fix must prevent unverified direct writes from becoming authoritative attendance or rewards, while preserving legitimate player proposals/results and organizer operations. Reuse existing safe challenge/RPC patterns where compatible; do not assume the session mechanism exactly matches Flex. Scope privileged code narrowly and authorize before mutation. Do not change every call to a service-role client.

Test ordinary outsider, the two players, doubles partners where supported, organizer, admin, super-admin-only, revoked participant, replay, expiry, wrong match, duplicate/concurrent scan and reward retry. Follow actual singles/doubles rules; record unsupported combinations rather than inventing them.

Inspect every affected Flex reader and INSERT/UPDATE returning projection after column-grant changes. A remaining `select('*')`, nonexistent column or unhandled RPC denial must not silently blank a screen. Test ordinary authorized reads as well as denied reads.

`has_role(uid, 'admin')` is an exact role check, not an automatic super-admin superset. Derive intended authority from canonical project policy and test positive/negative roles without granting every staff member every action.

### Review the other new patches narrowly

The later Lovable source changes also touch weekly mission XP, invite-export escaping, push tracking, private rank cards, schema diagnostics and MCP message origins.

Verify rather than assume:
- Mission XP is authoritative only if the stored plan cannot itself be tampered with by the caller; preserve legitimate mission/retry/idempotency behavior.
- Push delivery/open/click telemetry must be authorized or use an appropriately scoped recipient capability. Write-once/recent-only is not equivalent to recipient verification. Preserve real service-worker reporting.
- Exported HTML treats user-controlled values as text; regression-test adversarial names/titles without executing hostile scripts.
- Private profile share cards disclose no private rank/score and public profiles still work.
- Public diagnostics do not leak raw sensitive errors, while private logs remain usable.
- MCP popup origin/source handling rejects unrelated messages without breaking legitimate authorization.

The reviewer has not demonstrated exploits for these follow-up checks. Only fix confirmed current gaps, and retain useful existing changes.

### Classify security findings by operation

Obtain the actual remaining scanner findings if the connector supports them. Preserve identifiers and ignored reasons. Classify CONFIRMED_CURRENT, INTENDED_PUBLIC_READ, SUPERSEDED, NEEDS_PROOF or NON_BLOCKING with table/bucket, command, role and evidence.

Public catalog prices, public photos and public league results can be intended. Public readability is not permission for arbitrary modification, publication, private-profile access or financial writes. The inspected storage writes generally had owner-folder/admin checks; do not blanket-privatize public assets or declare all ignored storage safe without mapping them.

Prioritize money, credentials, authorization, private data and irreversible writes. The scanner count is not a proven vulnerability count. No security issue becomes resolved merely by ignoring it.

## 6. Preflight real test access before the browser run

Resolve existing authorized, owned QA accounts and separate browser contexts for customer A, customer B, host, organizer and admin. Add a scoped store-manager/super-admin-only test persona where role coverage requires it and authorization exists.

Use the approved QA mechanism. Do not search arbitrary files for passwords, reuse another person's session, elevate real users or paste tokens into prompts/logs. If staff browser access cannot be obtained, name that exact blocker immediately and continue other independent work; do not substitute unit tests for an admin journey.

Namespace new records `E2E-ILWIR-RELEASE-20260925-<lane>-<id>`. Each lane owns its fixtures. Use safe inventory/products and sandbox payments only. Do not alter genuine customer orders, broadcast to real users, or delete evidence. Clean only safe records created by this run.

## 7. Commerce and merchant acceptance — finish real operations

### Evidence already retained

Sandbox order `198b5947-2df1-4ccc-baab-cd6194e66bdc` is paid, MYR81.10. The owner received both ILWIR New sale and HitPay sandbox receipts. Its stored inventory policy is **preorder**; the discount was a welcome rule. Payment was **DuitNow QR**, not card. Do not treat it as finite-stock, membership-discount, card, fulfilment, refund or all-admin delivery proof.

### Required merchant/customer chains

Use the actual Admin Store interface to create/edit a disposable physical product: title, real test media, variant/SKU, price, inventory, preview and staged/published behavior. Show that draft changes do not accidentally mutate unrelated live catalog state. Test invalid fields, duplicate save, upload failure/retry and a role without write permission.

Test the current `power_up` product separately: no physical shipping/stock, correct purchase entitlement/duration, expiry and duplicate-event behavior. General digital downloads are not automatically implemented merely because older specs envisioned them; classify any absent capability honestly.

For a finite-stock test SKU, run two shoppers racing the last unit and verify the inventory/reservation authority. Cover cancellation, failed/abandoned payment, reservation expiry and retry. No negative stock, double decrement or leaked reservation.

Complete a configured sandbox card flow using current official HitPay test instructions, plus a genuine guest checkout. Preserve the existing QR success evidence rather than repeatedly paying the same scenario. Record the provider method actually exercised.

Use the same new paid TEST order across customer confirmation, admin notification, exact order deep link, operator order search and order detail. In the admin UI exercise Paid → Packed → Shipped (tracking) → Delivered, refresh persistence, customer status and audit. Refuse illegal transitions and duplicate actions safely.

Use appropriate separate TEST orders for partial refund, second partial, cumulative full refund, duplicate/out-of-order events and inventory policy. Verify provider confirmation, accounting/reversal and exactly-once restock where physically applicable. Do not simulate a provider refund by manually marking a real order refunded.

Verify actual membership discount separately from welcome discount, including no unintended stacking. Test recurring activation, supported tier change/cancel, failed payment/retry, duplicate/late event, lost-response recovery and no duplicate chargeable subscription. Do not change production clocks to simulate renewal.

For emails, correlate the exact order/reference and current event to owner inbox plus eligible-recipient dispatch evidence. Other mailbox acceptance is not other inbox delivery. Do not send a Gmail-composed message and label it app-generated email proof.

## 8. Sports, membership and communication acceptance

Preserve the prior full acceptance matrix as the coverage ledger. Resume the uncovered cases rather than recounting every loaded route as tested.

- Sessions: host creates; player opens/joins/leaves/rejoins; other browser sees occupancy; permitted host/cohost scans; outsider/revoked/expired/replay denied; attendance and XP once; private/club links and auth return preserved. Test paid-session behavior actually implemented, not an invented provider flow.
- Flex: owned league/season; two users enter with sandbox fee when configured; paid entitlement required; proposal/acceptance; intended presence ceremony; report/confirm/dispute/organizer resolution; standings and notifications agree. Test the new RLS as authorized players and outsiders.
- Team League: team creation/invite/acceptance, captain vs member authority, roster constraints, entry/payment where supported, fixture/result/standings/withdrawal.
- Paid clubs: sandbox successful fee → active entitlement → roster access; pending payment never grants paid access; duplicates/reverification safe.
- Chat/support: two real contexts, send/receive/read/unread/reconnect, customer→admin→customer reply with human identity, exact notification links and no sensitive external preview.
- FCM: backend-triggered test send, foreground receipt, background/service-worker notification and click destination. Token registration or synthetic DevTools push alone is not E2E proof.
- Analytics: explain date window/timezone and sandbox inclusion/exclusion before expecting KPI deltas. Verify purchase/refund identity/dedupe and consent behavior; no ad spend. Keep AdSense/AdMob separate from commerce cutover.
- Deen/Profile/Rewards: all five prayers and date boundary, settings, auth/empty/error recovery, relevant XP and entitlement consumers; no re-awards on retry.

If one missing dependency blocks a chain, record the exact failed boundary, owner action and resume condition. Continue other lanes. Do not end the session after the first fixed defect.

## 9. Premium product experience is measured behavior

Preserve ILWIR's existing obsidian/emerald/gold, actual crest/media, seven first-class destinations and exact slogan `NO EGO. JUST ILWIR.` Five pillars: IMAN · LEADERSHIP · WORKRATE · IKHLAS · RESPECT. No unrelated design-system rewrite, fake reviews/assets, generic gradient-card multiplication or Shopify visual clone.

The merchant should see customer identity, immutable line items, amount/payment truth, shipping/tracking, chronological audit and a clear valid next action in one coherent order workspace. Diagnostic pages must be labeled as diagnostics; normal operations should not require database terminology.

Audit representative high-risk screens first: Store/PDP/cart/checkout, product editor, admin orders/detail, session create/detail, Flex match and chat composer. Retain the rest in the full coverage ledger. Fix confusing navigation, tiny labels, unreadable contrast, excessive ornament, obstructed actions, ambiguous saving and indefinite skeletons based on actual evidence.

At 320/360/375/390/430/tablet/desktop test keyboard-open forms/composers, safe areas, back/browser-back, modal focus/escape, long content, text resize, reduced motion, RTL where supported, offline/retry, slow responses and repeated actions. No-overflow alone is not an accessibility pass.

Measure cold/warm route and interaction performance, layout shift, main-thread work, request counts and repeated subscriptions. Use the existing project performance budgets and report lab measurements as lab results, not field percentile evidence. Do not increase timeouts to disguise slow queries or cache personalized financial/private data at a public edge.

The screenshot's “Cloud instance needs attention” needs actual resource/error inspection. Do not authorize a paid resize from that banner alone.

## 10. Evidence and completion rules

Each task records: ID, owner, files/route, skill path actually used, invariant, input/action, authority response, persistent effect, cross-surface effect, test/negative control, SHA, evidence reference and status.

Statuses: NOT_STARTED, IN_PROGRESS, SOURCE_VERIFIED, ENGINE_VERIFIED, DEPLOYED_VERIFIED, PROVIDER_VERIFIED, DEVICE_VERIFIED, BLOCKED or NOT_APPLICABLE. Never promote one class into another. A source route census is not a controls-tested count. Test fixture failures and schema errors are not authorization denials.

Keep logs/screenshots bounded and redact tokens, signed URLs, customer PII and payment secrets. Correct invalidated evidence instead of repeating its old PASS. No universal 91/100 or completion percentage without defined coverage.

After each coherent patch: focused tests → inspect diff → commit → update same PR/evidence. Final combined candidate: clean install, typecheck, required unit/engine suites, build and independent review. Continue existing Spec014 implement/converge until no source-executable release blocker remains.

## 11. Release authority and cutover

This handoff does not replace existing explicit approval boundaries for production schema changes, merge/publish or real-money operations. Do all permitted source/testing work without asking permission per task. Batch genuinely owner-only actions into ONE exact release packet, not repeated generic “ready” messages.

For any new migration, test forward application and compatibility first; compare live history before apply. Do not reapply already-applied files or roll back history. Coordinate schema/code rollout so neither existing frontend nor new frontend is stranded by grants. Never restore broad secret access as a shortcut.

After authorized merge, prove the repair and later Lovable changes are contained in resulting main. Confirm Lovable source equals that SHA, publish that candidate, retrieve live build identity, then run affected critical flows and remaining deployed acceptance. Preserve a tested recovery plan, including payment/webhook mode binding and pending sandbox/live events.

Before considering HitPay LIVE, require the applicable security, authorization, money, operator and provider gates to pass. A same-day deadline is a scheduling target, not a test result. Keep unsupported/unproven payment lanes disabled only through an explicit, effective product decision; do not silently call an incomplete full-app launch complete.

Do not paste keys into Git/chat. Use approved server-side secrets and current official provider configuration. Any first live payment/refund requires explicit owner approval of the method, amount and scope. Keep checkout-disable/rollback and provider monitoring ready.

Final compact ledger:

```
MAIN_SHA=
REPAIR_SHA=
RECONCILED_SHA=
DEPLOYED_SHA=
PR15_STATUS=
BEHIND_MAIN=
CLEAN_INSTALL=
TYPECHECK_EXIT=
UNIT_PASS_FAIL_SKIP=
FAILED_FILES=
POSTGRES=
BUILD=
LOVABLE_SECURITY_DELTA=
FLEX_READ_BOUNDARY=
FLEX_WRITE_BOUNDARY=
ROLE_MATRIX=
SESSION_DETAIL=
PHYSICAL_STOCK_REFUND=
POWER_UP=
MEMBERSHIP_RECURRING=
PAID_CLUB=
ADMIN_PRODUCT_ORDER_JOURNEYS=
SESSION_QR_XP=
FLEX_TWO_USER=
TEAM_LEAGUE=
CHAT_SUPPORT=
FCM_E2E=
OWNER_EMAIL=
OTHER_ADMIN_DELIVERY_SCOPE=
ANALYTICS=
UI_ACCESSIBILITY_PERFORMANCE=
P0_P1_OPEN=
NOT_EXERCISED=
OWNER_ACTIONS=
READY_FOR_STORE_LIVE=
READY_FOR_GLOBAL_HITPAY_LIVE=
```

## References and provenance

Project facts were checked through GitHub, Lovable Cloud database, Gmail and Notion on 25 September 2026. PR15's earlier local test counts are implementer-reported, not rerun by this reviewer. Current primary evidence is linked from the PR reconciliation comment above and the updated existing Control Room.

- ECC: https://github.com/affaan-m/ECC
- Superpowers: https://github.com/obra/superpowers
- Ruflo: https://github.com/ruvnet/ruflo
- UI/UX Pro Max: https://github.com/nextlevelbuilder/ui-ux-pro-max-skill
- Impeccable: https://github.com/pbakaus/impeccable
- PostgreSQL GRANT: https://www.postgresql.org/docs/current/sql-grant.html
- npm ci: https://docs.npmjs.com/cli/v11/commands/npm-ci
- Lovable security: https://docs.lovable.dev/features/security
- Supabase storage access control: https://supabase.com/docs/guides/storage/security/access-control

Use the actual installed skill version and repository conventions. Public frameworks are optional execution aids; they do not override project rules, authority, evidence or user approvals.

# PHASE D — FAST TESTER: V5 whole-app acceptance, Spec 020

You are the independent QA/release verifier for ILWIR SPORTS. Test the real published app https://ilwirsports.app, not a report. Do not change source/SQL, reset data, clear suppression, provision accounts, send campaigns or enable live payments. Defects return to Phase B → scoped Phase C → owner Publish → affected retest. AGY is testing-only. Use lane-appropriate installed guidance (tasks.md), not all 900 skills. One memory-sensitive process and one mutating QA lane at a time.

## Read only relevant sources
AGENTS.md; release-checkpoint.md/review-verdict.md; this prompt; original `specs/019-self-marketing-store-and-hitpay-live/quickstart.md`; `evidence/store-first/PHASE_D_PROMPT_2026-10-08_V4_TEAM.md`; `evidence/store-first/PHASE_D_V5_2026-10-11.md`; latest Phase E ledger. Preserve original V4/V5 case IDs AND their child steps/results. The new group IDs below supplement them, never replace the old denominator.

## STEP 0 — hard preflight
1. Record freshly read `/version.json` build, timestamp and reviewed/remote/published SHA. Unknown/mismatch blocks changed journeys; no PASS measured against an older bundle. Identity read is not customer-journey proof.
2. Verify `/`, `/store`, `/sessions`, `/about` 10 times EACH: 200 and <5 seconds per probe; report full 40-probe denominator, timing exceptions, no cherry-picking. Then installed `scripts/live-smoke.mjs` against live with real in-app navigation. Signed-in version uses owner-exported storageState/runtime path, never print/store tokens in shared evidence. Audit the script for writes before running.
3. Admin payments health: SANDBOX, sandbox API/salt/endpoint webhook salt readiness; shared-variable warning disposition. Never print secret values or switch modes. No live-only HitPay connector mutations.
4. Use browser profiles the owner already signed in to: aliases QA-admin, QA-member-A/B/C/D, QA-Plus/Pro/Elite, QA-host, QA-organizer, QA-outsider; guest isolated context. Missing role is BLOCKED; don't type passwords or create accounts. Owner performs sandbox card/QR steps when needed. No agents typing card numbers into hosted production/provider pages.
5. Enumerate specific QA mutation approvals/fixtures: purchase/free claim, refund, session join/create/check-in/results, catalog publish/unpublish and opted-in QA notification delivery. No general approval inferred from 'test everything'. Never touch real-user records. No consent defaults turned on to obtain evidence.
6. Import every original V4/V5 case/child action to `evidence/store-first/phase-d-v5-020/cases.json`, plus all groups below split into individually assessable child cases BEFORE testing. Populate statuses/evidence per data-model.md. Report planned/executed/pass/fail/blocked/not-run/not-applicable denominator and exact reasons. Screenshots/traces/network bodies must be redacted; no emails/names/tokens/message bodies/private IDs/coordinates/banking details. Use synthetic aliases. Audit artifacts before sharing.

## Applicability / mandatory claim gate — decide BEFORE case execution
The assessed default scope is **sandbox-web-release**, not live-payments or a native binary release. Every imported V4/V5 child case and every A–N/P child case applicable to an existing web feature is mandatory for that claim; scopes are assigned in cases.json before testing. A missing role, memory, signed-in context, private fixture mapping, provider access or required named QA mutation approval produces BLOCKED for an applicable case and prevents domain/overall sandbox-web GO; it is not a reason to exclude the case.
H3 live flip stays in the denominator as NOT_APPLICABLE, with applicability outside-sandbox-web-scope, owner-gated exclusion metadata and sandbox-law authority. It never counts as live-payment PASS; live-payments-readiness remains NOT ASSESSED/OWNER BLOCKED. Android/iOS native-binary cases are similarly NOT_APPLICABLE only to the sandbox-web claim, with explicit platform-scope authority; their separate native-release claim remains BLOCKED without devices/credentials/build. Responsive/mobile-web and webview-reachable external-open fallback remain mandatory web cases where applicable. Future product kinds not authorized/built by original scope are PRODUCT_DECISION metadata and NOT_APPLICABLE to current web release only with cited original scope; supported functionality may not be relabeled future to avoid failure.
No excluded child case is removed. Report all statuses and exclusions separately; NOT_APPLICABLE is not PASS. Conditional source readiness is not browser/domain GO. Overall sandbox-web GO requires every applicable mandatory child case PASS on the reviewed published SHA and no unresolved Critical/Important finding. An owner may later authorize a narrower rollout decision; report that exact limited scope separately, never as an all-app GO or implicit requirement waiver.

## A — authentication, roles and MCP authorization
A1 login, signup validation, account confirmation and signed-out transitions. Production signup/confirmation require specifically approved QA identities and owner entry; otherwise BLOCKED. Test form names/errors without submitting real credentials.
A2 Google/Apple broker flow, cancelled/error/bare callback <=5 seconds, unsafe/open redirect and XSS denial, stale session/reconnect. Owner controls provider consent/sign-in where necessary. URL scrub and actual adopted/refreshed session evidence are separate from 200.
A3 ordinary local logout versus explicit all-session logout and connector disconnect. Two profiles remain isolated; A→B→A data never bleeds. Refresh/back/direct load don't expose protected data.
A4 guest/member/host/organizer/admin route/tool grants and denied direct APIs; permission from authoritative owner record, not membership enrichment. Restricted ≠ empty, failed read ≠ zero.
A5 MCP discovery/401 challenge/authenticated role tools/expiry/reconnect/consent approve and deny/custom callback validation; revocation rejects future refresh/access as actually enforced. Do not claim instant JWT invalidation without evidence. Stateless GET behavior matches implemented transport contract; no long SSE proof from a single 200. Do not call secret-returning or mutating RPCs to probe denial.

## B — store shopper and Phase E purchase truth
B1 physical product variant/stock/personalization/cart/in-app checkout/quote shipping/payment pending-success-failure; totals match immutable quote, not local arithmetic.
B2 paid digital PDF: bag has no physical shipping, checkout needs no address, success/receipt promises download (not XP or shipping), Download now reaches entitled content, admin resend and member/guest receipts correct.
B3 free digital member and guest: no HitPay, no new account for guest, claim idempotency/limit/expiry, download via valid token, no inaccessible account/library promise. Invalid/expired token fails safely.
B4 free physical: address required, claim status honest; external_link HTTPS opens out (no pretend order); real power-up activation only under correct account/payment authority, guest refusal; mixed/preorder/valid override and malformed/refused cases use truthful totals/delivery.
B5 stale bag after mutation, direct load vs in-app navigation, cold/pending/error/retry/no-stock/deactivated product, discount/bundle/variant price consistency. Don't simulate a confirmed paid order and call it provider proof.
B6 order cards: #alias/status track/actions, guest sign-in prompt not fake empty, support/refund request includes correct order/topic without cold SPA boot. WhatsApp configured/absent/invalid, installed/missing app/desktop/preview/native fallback; one control does what label says, fallback reachable. Measure 375px row/grid height, keyboard names and no overflow. Refund request opens support, not an unapproved money mutation.
B7 post-purchase paid-digital kit rail: excludes owned variants, truthful prices/no fake scarcity, accessible link, loading/empty/error. Email attempt/log/actual delivered receipt separate; slow send continuation cannot be called durable.
B8 re-test OwnerPaidPDF and OwnerFreePDF under the owner-approved profile at 375px, member and guest. Resolve fixture locators only from an approved private runtime fixture mapping or the owner's already signed-in order screen. Never copy locators, record fields or raw identifiers into handoff prompts, logs or shared artifacts; do not re-charge/re-claim automatically. Missing mapping/access is BLOCKED, not a guessed record.

## C — admin/store/marketing and original S1–S13
Carry exact S1..S13 from original quickstart with dry-run→named approval→UI→DB/audit→provider where applicable:
S1 free downloadable draft/file validation/private asset/claim/entitlement; S2 paid digital; S3 physical variants/stock/tracking; S4 free physical; S5 HTTPS external link; S6 free XP boost account requirement; S7 subscription refusal/membership guidance; S8 first publish SEO/article/product_id/sitemap/JSON-LD/llms/opted-in QA launch; S9 republish no duplicate launch; S10 unpublish visibility/article behavior; S11 manual auto=false article preserved; S12 QA-only promo queue/cron outcome; S13 QA cart recovery delay/consent/idempotency. No fixtures fabricated in live catalog without specific approvals. Source schema refusal is SOURCE_READY, not full tool execution.
C1 admin cold load x10, SKU/media readiness/failure/no last-image deletion/live edit confirm, asset SSRF/type/size restrictions and failure recovery.
C2 admin orders status/packing/tracking/slip, WhatsApp uses existing editable settings, refund CAS/storage mode/receipt resend/delivery job retry approved only for QA. Do not reuse old IDs blindly.
C3 scheduled publishing/cart recovery/launch/article metadata preserves SEO and manual copy, durable batch behavior and once-only side effects where implemented; 0 promo opt-in becomes BLOCKED for actual delivery, never auto-opt-in.
C4 existing V5 digital PDP physical-kit copy, free 'Buy now' wording, guest input accessible names/empty email visible error and expired receipt spinner: inspect current published source/DOM, keep unresolved cases if no proof.

## D — memberships and fees
D1 Plus/Pro/Elite monthly/yearly actual disclosed prices match current authoritative tiers, switch states, expiry and entitlements; don't default to historical RM amounts as current truth.
D2 same-tier double/triple click reuses valid intent and does not cancel it; other tier/mode switch, failed/pending/retry/cancel/refund use stored record mode. Provider readiness separately evidenced. No paid access from client writes.
D3 guest/no entitlement/expired membership/club membership vs platform membership distinction, free worship preserved. Owner controls payment entry; API-inserted rows are not purchase proof.

## E — sessions, host ops and proof of presence
E1 sessions list/filter/detail and My Sessions/host console direct cold load vs in-app navigation, login boundary/SSR client-auth gate, actual empty/loading/error/restricted.
E2 guided host creation/edit options, authoritative owner seated/roster/visibility/seat limit/join lock/pricing/fee/manual QR. Production writes require approval; no admin_insert shortcut or invented venue/prayer data.
E3 join/leave/cancel/waitlist/full/duplicate/unpaid/re-upload/refund/expired intent with host/member/outsider denied cases; no user can seat or approve for another by forged ID.
E4 QR/check-in window countdown/accepted proof/attendance, repeat/expired/forged/wrong-session/wrong-user/out-of-window denial. Host alone never validates; 2 actual approved device/profile participants for two-phone proof. Emulator/desktop camera is labeled simulated, not physical-phone evidence.
E5 staff approvals/payments/host share links/notifications/errors and server session-core contract evidence. Avoid emitting coordinates/names/payment QR contents.

## F — Flex League
F1 registration/fee/division placement, roster/public/member restriction, profile/stats/rankings and privacy.
F2 singles and doubles proposal→player verify→report→opponent confirm→standings/rating/Honours, disputed result→staff ruling and void reversal; duplicate/conflicting proposal, unauthorized report/confirm/self-rating writes denied. Compare authoritative pre/post aggregates without exposing rows. No output before the confirmation path can prove confirmed-result idempotency.
F3 automatic confirmation/schedules use actual bearer/readiness and history; future/delayed case is BLOCKED/NOT_RUN until observed. Readiness query is not a write outcome. Copy for doubles is not Team 'goal difference' if inapplicable.
F4 all Flex tabs/actions at 375px and desktop, cold/in-app navigation and refresh; no a fake success or missing result from RLS silence.

## G — Team League and clubs
G1 Team HQ/league console/season registration direct/in-app paths, all navigation/action states, no #418 hydration.
G2 captain owns from authoritative league_teams projection, non-captain public/team roster correct under actual RLS; don't weaken policies to reveal private team data.
G3 fixtures/lineups/results/confirmation/standings/dispute/season-close readiness; organizer/admin authority and unauthorized outsider negatives. No close/void/write without QA approval. 'KKKL' remains unresolved/not-found unless an authoritative intended entity is identified; do not rename a guessed league.
G4 club page/join/membership/owner management/club chat with permissions/exit, private profile columns not selected publicly; physical/postal/private banking info never leaked.

## P — connected app screens and support
P1 home every primary CTA/tab, navigation/back/offline-safe failure/real data not invented metrics.
P2 profile/edit sensitive fields: gender/phone/private RPC loaded or edit blocked, failed read cannot overwrite saved fields with blanks; customer/public privacy. Settings/account/locale/notification/save/error/logout transitions.
P3 support composer mounted order/topic changes, typed text preserved, clear/send/failure recovery, realtime colleagues names admin-only, customer ILWIR Support labels; account/thread/role switch leaves no draft/name bleed.
P4 clubs/session/support chat: send/retry/realtime/read/permission/unread/upload where supported; no unsolicited real-user messages. Named QA thread only.
P5 free/private worship surfaces and accessibility respected; no monetization or leaked worship data. Do not generate maps/routes or location visuals as part of this test scope.

## H — security and payment reconciliation
Retain original H1 sandbox refund with provider charge/reference reconciliation, H2 stored payment_mode/expiry for orders/club/entry/Flex; use approved current QA record, not an automatic old refund retry. H3 live flip has status NOT_APPLICABLE for sandbox-web-release with owner-gated exclusion metadata and cited scope authority; never executed and never a live-payments PASS.
H4 signature failure/webhook duplicate/out-of-order/state idempotency, paid-order sweeper protection, wrong mode/unknown mode denial, amount/currency mismatch and invalid recipient gates. Mutating replay fixtures belong local/test environment unless a named QA webhook action is approved. Read exact function ACL/trigger definitions live, not migration names. No secret-returning RPC probe.
H5 actual cross-role RLS/column access denial, forged auth/profile/order/download/cart/admin action/private asset access; safe read-only denials first, no exploit of real users or destructive 'attack' requests. Provider receipt of webhook, database settlement and browser fulfilment are separate observations.

## I — premium responsive UX/accessibility/performance/SEO
I1 changed screens at 320/375/414/768/1440, 375 first-class, no horizontal overflow/overlapping fixed/sticky controls; nominal 44x44 accessible touch targets, named controls/forms, focus/order/keyboard, visible errors/recovery, safe-area/keyboard/reduced-motion. Measure DOM; screenshot alone doesn't prove interactions. All seven existing locales including ar/ur RTL, no raw keys. Brand restrained obsidian/graphite/emerald/gold; no fake reviews/scarcity/trust claims or unrelated redesign.
I2 SSR/cold/in-app transitions/network-console errors, React #418 on Team HQ/console/library, duplicate fetch/poll behavior measured; critical route probe <5s and admin cold load historical <8s bar, report all outliers. Do not invent conversion/performance gains.
I3 canonical/hreflang/indexability/robots/sitemap/JSON-LD/OG content-type/llms, soft-404 bad clubs and real nonsense 404; FCM SW path not confused with absent /sw.js. Original V5 SEO IDs retained even when current source claims fixed.
I4 Capacitor external-open/WhatsApp/browser-return/download/notification safe area and Android native FCM; actual device/platform boundaries labeled. iOS native proof requires supported Mac/device/credentials, otherwise BLOCKED; no claim from desktop CSS alone.

## N — notifications/email/cron
N1 transactional paid/free/admin resend copy, idempotency, recipient guard, suppressed safe reason, no clearing bounce list; actual provider-delivered result separate from log insert and bounded waitUntil. Failure/retry/time budget truth.
N2 FCM configured/token/device prompt/lock-screen delivery/dead token, not just historical count. Notification opt-in, no cross-user/private topic leak.
N3 cron bearer/auth/schedule/failure-history, cart recovery/paid delivery jobs drain, Flex confirmation/membership renewal/organizer payouts and stuck failures. Read current live definitions/jobs; never invoke financial or user-message jobs merely to gather proof. Prior already-applied cron migration is not reapplied.

## OUTPUT / verdict
Produce `cases.json` and `evidence/store-first/PHASE_D_V5_SPEC020_REPORT.md`, with build/time/role/viewport/env/expected/actual/status/evidence classes and redacted artifacts. Per domain: SOURCE READY / BROWSER GO / DB GO / PROVIDER GO only with evidence; NO-GO or CONDITIONAL when mandatory cases fail/block. Overall release GO requires complete mandatory matrix and no unresolved Critical/Important new defect; owner/native/live-payments exclusions cannot be hidden.
Run final source/remote/published SHA readback and attach exact-SHA build evidence; publication timing means earlier measurements may need rerun. Every FAIL gets severity, exact reproduction and source/deployment distinction; don't invent root cause from minified output. No code edits in Phase D. DID/EVIDENCE/FAILED/BLOCKED/NOT DONE/NEXT/SKILLS TABLE/self-score required. Finish with the narrowest honest next action, not blanket 'everything ready'.

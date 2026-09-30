# ILWIR SPORTS — owner requirements ledger (provisional Phase A input)

**Status: INCOMPLETE SOURCE COVERAGE, dated 2026-09-30.** This ledger reconstructs the requirements present in the owner's [Phase D brief](PHASE_D_PROMPT.md), the [finite Store checklist](../../specs/014-final-public-release-closure/evidence/store-release-execution-checklist.md), and [Phase C review](PHASE_C_REVIEW_2026-09-30.md). It is **not** a complete transcription of the owner history: the draft `OWNER_REQUIREMENTS_LEDGER.md` and the owner's Windows `Downloads/Documents` transcripts reside on a desktop connection whose Computer Operator is incompatible with this session. They were not accessed. Do not treat omission here as the owner waiving a requirement. The [Phase D report](PHASE_D_REPORT_2026-09-30.md) is the current evidence/acceptance status. **21:00 +08 live recheck:** `version.json` remained `unknown` while the fresh Obsidian PDP navigation timed out; all gated runtime rows below remain BLOCKED, not PASS. [Sanitized Step 0 record](phase-d/step0-recheck-20260930.json).

**Status rules:** **DONE** requires a directly linked, appropriate proof for the claim; **PARTIAL** means source/local tests or one segment exists without complete release proof; **BLOCKED** means a named gate prevents the required live proof; **NOT DONE** means no accepted implementation/evidence is available. A past Phase C “FIXED” label is not a live Phase D pass. No provider, inbox, device, production SQL, or physical-scan proof is inferred from code.

## Store — finite runtime set S01–S32

All 32 rows remain **BLOCKED / zero live cases passed** until exact published identity, all 17 live migration versions, and HitPay SANDBOX host are independently verified. The table is a requirement inventory, not a claim that each journey was executed.

| ID | Owner requirement | Status / next proof |
| --- | --- | --- |
| S01 | Normal member/staff login, refresh, sign-out and useful wrong-password error | BLOCKED — owned-QA browser/auth proof. |
| S02 | Staff-only admin orders/support access, direct links deny ordinary users | BLOCKED — two-role UI plus role-scoped read. |
| S03 | True public catalogue, search/filter, product links; no draft/fake products | BLOCKED — live catalogue and navigation readback. |
| S04 | Physical Obsidian PDP gallery, sizes/variants, price, stock and preorder truth | BLOCKED — live 375px selection/quote/media. The current rendered printing selector fails the fallback gate. |
| S05 | Last-unit stock and reservation race never oversells | BLOCKED — owned one-unit fixture and durable concurrent readback. |
| S06 | Three real digital boosts, no shipping promise or prepayment entitlement | BLOCKED — catalogue and before/after entitlement. |
| S07 | Quote, promo, shipping and member discount agree to the cent with server amount | BLOCKED — guest and every tier, positive/negative code controls. |
| S08 | Guest form validation and double-click idempotency | BLOCKED — owned pending order/readback. |
| S09 | Guest HitPay SANDBOX success, signed webhook, paid order and receipt | BLOCKED — provider, order and inbox evidence. |
| S10 | Abandon/retry/resume without duplicate charge; stale/tampered quote refused | BLOCKED — provider attempt and order readback. |
| S11 | Free/ILWIR+/Pro/Elite member checkout and server-enforced discounts | BLOCKED — owned per-tier sandbox orders and equality check. |
| S12 | XP/digital boost activates once only after confirmed payment; additive to earned XP | BLOCKED — entitlement and XP before/after plus duplicate webhook. |
| S13 | Guest order-link email and member own-history; wrong token/actor denied | BLOCKED — real inbox, order and denial controls. |
| S14 | Staff order View opens exact detail and packing slip | BLOCKED — owned order DOM/ID readback. |
| S15 | Sale admin notification, internal email, device push and correct deep link | BLOCKED — enqueue → provider → inbox → device → click proof. |
| S16 | Packed/shipped/delivered transitions and customer status/tracking parity | BLOCKED — owned order and durable timeline. |
| S17 | Pending cancel once, reservation released once; paid cancel cannot impersonate refund | BLOCKED — owned pending/paid controls. |
| S18 | Authorized admin/store_manager full refund and physically appropriate one-time restock | BLOCKED — provider-confirmed refund, stock, ledger, actor denial. |
| S19 | Provider refund failure remains pending/unverified; safe reconciliation retry | BLOCKED — controlled sandbox failure; never simulate success. |
| S20 | Guest PDP/support context survives sign-in to support chat | BLOCKED — QA identity/thread readback. |
| S21 | Free/Plus/Pro/Elite customer support message reaches correct staff thread and channels | BLOCKED — four QA actors plus inbox/device proof. |
| S22 | Staff reply reaches correct customer exactly once, with email/FCM and no cross-user leak | BLOCKED — owned thread and full delivery chain. |
| S23 | Three Obsidian print modes, draft/published revision, uppercase name, exact `07`, YOUR KIT, no surcharge | BLOCKED — current PDP fallback marker absent; need published product config readback and UI/quote. |
| S24 | Reject >12 chars, emoji/digits/accent/markup/unknown fields, stale revision, unauthorized config writes; accept O’NEIL | BLOCKED — live safe negatives and server/DB absence. |
| S25 | Two different names on same SKU create separate lines/shared stock; identical line qty merges | BLOCKED — two QA buyers, cart/stock/concurrency readback. |
| S26 | Inline/sticky/quick-add CTA validation parity and identical-prints qty notice | BLOCKED — hit-test/quote/transport at mobile and desktop. |
| S27 | Private print draft survives safe navigation for correct actor and never leaks across login/logout | BLOCKED — two QA identities and redacted storage proof. |
| S28 | Frozen v2 print/price survives sandbox paid/resume, legacy v1 remains valid | BLOCKED — provider event, immutable order snapshot and tamper controls. |
| S29 | Admin order, slip, receipt and CSV/XLSX preserve exact print and `07` without formula injection | BLOCKED — owned paid configured order and export parse. |
| S30 | Printed items never restock; inspected unprinted blanks once; partial refund cap | BLOCKED — owner-approved sandbox/provider/stock/ledger/race proof. |
| S31 | 320/375/430/768/1440, 200% text, RTL, keyboard, reduced motion, safe-area and no clipped CTA | BLOCKED — per-screen screenshots, geometry and hit-tests. |
| S32 | Seven bottom tabs and shared shell/back/dialog navigation remain functional | BLOCKED — identified-build route and mobile focus proof. |

## Payments and memberships

| ID | Owner requirement | Status / evidence and next proof |
| --- | --- | --- |
| PAY-01 | HitPay remains SANDBOX; never switch keys/mode or charge real money without separate owner approval | PARTIAL — source/policy retained, no live checkout-host readback in this session. |
| PAY-02 | Displayed total = HitPay amount = persisted `orders.total_cents`; signed webhook alone grants paid status | BLOCKED — owned sandbox payment/readback. |
| PAY-03 | Late payment, expired reservations and declined/abandoned retry truthfully handled | BLOCKED — provider plus order/alert evidence. |
| PAY-04 | Admin and store_manager refund authority; ordinary user denied; partial/full caps and stock effects | PARTIAL — Phase C carried the `store_manager` gap as open; live provider proof blocked. |
| PAY-05 | Sandbox orders excluded from real-sales analytics; real checkout cannot be enabled prematurely | PARTIAL — Phase C source fix, live analytics proof blocked. |
| MEM-01 | Guest/Free/Plus/Pro/Elite see correct membership routes and feature/discount gates | BLOCKED — per-tier QA browser and DB readback; Pro QA fixture not independently provisioned. |
| MEM-02 | Monthly/yearly purchase of paid tiers applies active entitlement, period_end, perks and truthful receipt/push | BLOCKED — sandbox payment and webhook readback per tier. |
| MEM-03 | Reset-to-Free then rebuy same tier; switch Pro→Elite→Pro without charged-but-ungranted state | PARTIAL — Phase C source/migration repair; live regression blocked. |
| MEM-04 | Cancel at period end keeps perks until expiry, then drops them | BLOCKED — time-bound entitlement evidence. |
| MEM-05 | Full sandbox membership refund revokes entitlement and cancels recurring plan | PARTIAL — Phase C source fix; provider event/readback blocked. |
| MEM-06 | Capture a real renewal webhook and extend the period | PARTIAL — heuristic repair exists; actual payload and period readback not obtained. |
| MEM-07 | Admin membership view accurate; ordinary user cannot self-grant by Data API PATCH | BLOCKED — role-scoped live read/write denial. |
| MEM-08 | Renewal grace policy, seeded unpaid-admin XP boost, legacy cancel function | NOT DONE — carried known-open MEM-06/08/09 from Phase C; do not silently mark complete. |

## Team League and Flex League

| ID | Owner requirement | Status / evidence and next proof |
| --- | --- | --- |
| TEAM-01 | Organizer creates league/season with capacity, fee, currency and publishes a functioning console | BLOCKED — full QA browser and DB journey. |
| TEAM-02 | Free/Pro/Elite captain roster bounds; Pro 10% / Elite 25% league fee discount shown and charged | PARTIAL — Phase C source guard/discount repairs; owned sandbox payment equality blocked. |
| TEAM-03 | Paid team confirmation and entitlement only after payment; free registration organizer approval | BLOCKED — provider/team/entitlement readback. |
| TEAM-04 | Capacity-full denial, safe captain transfer to rostered player only; withdrawal refund/support | PARTIAL — migration/source decision recorded; live authority proof blocked. |
| TEAM-05 | Fixtures, squad lock, results, standings and all organizer controls work at 375px | BLOCKED — end-to-end UI/role matrix. |
| FLEX-01 | Discounted entry fee for Free/Pro/Elite agrees with HitPay amount | PARTIAL — Phase C MEM-04 fix; sandbox provider equality blocked. |
| FLEX-02 | Proposal→acceptance→session link→one **opposing-side** QR scan proves both sides | PARTIAL — source/SQL repair; two physical phones and live deployed behavior blocked. Issuer self-scan stays denied. |
| FLEX-03 | Expired/replayed QR safe; no remote same-device verification shortcut | BLOCKED — two-device scan and DB provenance. |
| FLEX-04 | Result report/confirm/dispute/organizer resolution applies Elo/standings/XP exactly once | BLOCKED — full QA match lifecycle readback. |
| FLEX-05 | Division placement and leaderboards agree with persisted results | BLOCKED — owned season browser/DB proof. |

## Sessions — protected core

| ID | Owner requirement | Status / evidence and next proof |
| --- | --- | --- |
| SES-01 | Create enrolls host atomically, host-only edit/cancel preserve status/history | PARTIAL — source contract and disposable tests; live QA workflow blocked. |
| SES-02 | Discovery on home/map/sports/session pages, private/club/gender invite/request access | BLOCKED — exact-deployed route and role readback. |
| SES-03 | Join/rejoin uses locked `join_session`; capacity counts joined+attended, full goes waitlist, kicked/locked/cancelled/ended denied | PARTIAL — [new source contract](../../src/test/session-core-contract.test.ts), [PGlite role/SQL harness](../../scripts/verify-session-core-contract.cjs), [MCP/Ask action tests](../../src/test/session-mcp-join-contract.test.ts); live migration and PostgreSQL17 concurrency readback blocked. |
| SES-04 | Leave promotes oldest waitlister only into a real free seat; never into cancelled/expired session | PARTIAL — new forward-only SQL and PGlite negative controls; unapplied live. Ask ILWIR leave now hands off to canonical app path instead of falsely claiming a write. |
| SES-05 | Participant presents short-lived QR; host/active co-host scans it; host alone never invents verified attendance | PARTIAL — existing QR PGlite/source tests; in-person QA scan/device proof blocked. |
| SES-06 | Group chat/DM reads and sends are RLS-scoped; unread badges and history are correct | PARTIAL — role-scoped PGlite read matrix and prior source tests; real message UI/inbox proof blocked. |
| SES-07 | Host payment QR only to verified host/joined-or-waitlisted viewer; anon/stranger cannot directly query it | PARTIAL — discovered effective column-grant gap, new caller-scoped server fetch and forward migration with PGlite negative controls; live SQL not approved/applied. |
| SES-08 | No direct participant self-insert bypass of join authorization/capacity | PARTIAL — historical RLS predicate permits it; proposed migration revokes direct client INSERT, PGlite proves pre/post; live SQL not applied. |
| SES-09 | Recap and XP awarded exactly once after verified attendance | BLOCKED — QA event/ledger and replay readback. |
| SES-10 | Session-core CI runs on every PR/main push and enforces merge protection | PARTIAL — workflow added, but current Actions jobs fail before any steps and GitHub private-repo branch protection API is unavailable; no required-check proof. |
| SES-11 | Production live smoke with fresh cache and owned QA actors | PARTIAL — [read-only smoke spec](../../e2e/session-core-live.spec.ts) compiles; execution gated and no live pass claimed. |

## Clubs, chats, faith, admin, UI and notifications

| ID | Owner requirement | Status / evidence and next proof |
| --- | --- | --- |
| CLUB-01 | Create/approve/join clubs, club-only sessions and paid club fee through HitPay | BLOCKED — sandbox QA actor matrix. |
| CLUB-02 | Member cannot repoint a pending club-fee payment row | PARTIAL — Phase C SQL guard; live role readback blocked. |
| CHAT-01 | WhatsApp-grade group/private chat, unread bubbles, history, actor isolation and direct links | BLOCKED — 375px full app and persisted unread proof; source-only controls are not UI acceptance. |
| CHAT-02 | Support customer→staff unread/email/push→reply→correct customer thread | BLOCKED — message, outbox, provider, inbox and device chain. |
| DEEN-01 | Worship/prayer features remain free, private, respectful and never fabricated | PARTIAL — binding [AGENTS rule](../../AGENTS.md); feature-level RLS/privacy and UI not audited here. |
| ADMIN-01 | Every admin tab/control executes its labeled action; no fake data or wrong-order detail | BLOCKED — per-tab 375px UI and authorized mutation proof. |
| ADMIN-02 | Store manager can refund; normal member cannot | PARTIAL — known Phase C gap; no new proof here. |
| UX-01 | ILWIR SPORTS premium obsidian/gold/emerald brand; mobile-first, no dead button or clipped sticky CTA | BLOCKED — identified build and required viewport/keyboard/RTL matrix. |
| UX-02 | Safe empty/loading/restricted/failed/success states and logical Back behavior | BLOCKED — route-by-route UI evidence. |
| NOTIF-01 | Record separately enqueued, provider-accepted, inbox-received, device-displayed and clicked deep link | BLOCKED — no real device or provider/inbox readback in this session. |
| NOTIF-02 | Admin push retry, staff reply customer email and preference/quiet-hour truth | NOT DONE — carried Phase C open items; no new release proof. |
| SEO-01 | `ads.txt`, policy pages and sitemap return 200; no premature "allow ads" prompt | BLOCKED — production read-only sweep deferred by Gate 0; Google approval is outside app control. |

## Process rules and precise next backlog

| ID | Requirement | Status / evidence and next proof |
| --- | --- | --- |
| PROC-01 | Never invoke the Lovable agent without exact owner approval | DONE for this task — no agent invocation. |
| PROC-02 | HitPay SANDBOX only; no keys changed, no real-money charge | DONE for this task — no provider request or key change; live host still unverified. |
| PROC-03 | Forward-only migration; apply to production only after exact owner approval and SHA-256 review | PARTIAL — file proposed in repo, **not** applied live. |
| PROC-04 | Never equate GitHub push, local build, PGlite, HTTP 200 or queued notification with deployed proof | DONE as reporting discipline; [Phase D report](PHASE_D_REPORT_2026-09-30.md) distinguishes each. |
| PROC-05 | Required GitHub merge-blocking CI and published-Lovable SHA proof | BLOCKED — Actions zero-step failures and branch-protection API 403; private project connector requires login. |
| PROC-06 | Rebuild an exhaustive owner-history ledger using draft plus full Windows transcripts | BLOCKED — outdated Manus Desktop must be upgraded/reconnected; this provisional ledger cannot certify exhaustive coverage. |

**Next Phase A import order:** (1) upgrade/reconnect Desktop and read the draft/transcripts; merge every missing owner requirement into this ledger without overwriting decisions; (2) authenticate read-only Lovable project/DB connector and establish code/config/migrations/HitPay gates; (3) review and explicitly approve the exact new SQL before any production application; (4) restore GitHub Actions execution and a genuinely enforced merge gate; (5) run owned-QA/store/provider/session/device acceptance with screenshots, DOM and durable readbacks; (6) keep known-open Phase C items visible until individually proved. **REAL_SALES_READY remains NO.**

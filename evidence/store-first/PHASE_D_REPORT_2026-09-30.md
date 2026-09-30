# ILWIR SPORTS — Phase D test & publish report — 2026-09-30

**Verdict:** **PHASE D NOT ACCEPTED / REAL_SALES_READY: NO.** The owner reported publishing, but the deployed candidate still does not provide the brief's required identity proof: `version.json` reports `build:"unknown"`. In an earlier fresh 375px check the required Phase-C printing selector was absent; at 21:15 +08 a new empty-cookie Chromium browser showed **“This site can’t be reached” / `ERR_CONNECTION_CLOSED`** on the Obsidian PDP. No current PDP document loaded, so neither fallback marker nor the 13-letter validation could be observed. Exact published identity/root cause remain **UNVERIFIED**. All production-dependent journeys remain BLOCKED or NOT RUN, not passed.

This continuation did complete the explicitly requested **session-core source hardening** in an isolated GitHub clone. It discovered and repaired several source/SQL contract gaps, added the dedicated contract workflow and read-only live smoke, and validated them locally at source commit [`872677834565963acb160ee270cda669a1dc8b3a`](https://github.com/youssefelkilany44-rgb/ilwirsports-9756ead5/commit/872677834565963acb160ee270cda669a1dc8b3a). That commit was **fast-forward pushed to GitHub `main`** and read back through the GitHub API. It is **not** proof of Lovable Publish. The new database migration is **proposed only**; it was not applied to production.

## DID

1. Revalidated the public build gate in a newly created Chromium context at 375×812 with service workers blocked and zero active registrations.
2. Corrected the initial diagnosis: the live `ProductDetail` asset contains the required printing code; absence in rendered DOM alone cannot prove an old JavaScript build. Exact SHA/product configuration remains unverified.
3. Implemented the session-core source/SQL hardening requested by the brief:
   - public session detail no longer selects `payment_qr_url`; a verified host/joined/waitlisted viewer receives it through a server-only service-role lookup;
   - proposed migration revokes direct anon/authenticated access to both private session QR columns without granting later-added private columns;
   - proposed migration revokes direct authenticated participant `INSERT`, closing a self-insert path around `join_session` access/capacity logic;
   - waitlist promotion now counts `joined + attended`, locks the session, refuses cancelled/completed/expired/missing-end-time sessions, selects oldest candidate deterministically, and cannot overfill;
   - MCP and Ask ILWIR joins now call the canonical locked `join_session` RPC and preserve `waitlist` as a valid outcome;
   - Ask ILWIR's former direct leave write used invalid status `cancelled` and skipped promotion. It now fails closed and opens the canonical in-app leave path without claiming a mutation.
4. Added a single source contract, executable disposable PGlite role/SQL harness, behavior tests for both assistant entry points, a dedicated CI workflow, a production-targetable read-only live smoke, and the binding AGENTS rule.
5. Rebuilt a provisional owner-requirements ledger from available repository sources. It explicitly does not claim the inaccessible Windows draft/transcripts were reviewed.
6. Fast-forward pushed source commit `872677834` to GitHub `main` without force; checked the live version again afterward and it remained `unknown`.
7. At the user's renewed request, performed a new read-only Step 0 check: `main=aaff652800f924450fcc7ae5d96ee50c93f1bf18`, live `build=unknown`; a fresh no-cookie, service-worker-blocked 375px Chromium navigation to the Obsidian PDP timed out at 30 seconds. Independent HTTP GETs to the PDP timed out with zero bytes at 9, 18 and 20 seconds; `/`, `/store`, `/sessions` returned 200. **Stopped before QA login, mutation, or journey acceptance as section 3 requires.**
8. At 21:14–21:15 +08, repeated Step 0 using a **new Chromium context with an empty cookie jar**, 375×812 viewport and service workers blocked, without the Lovable connector or the incompatible Windows Desktop. The actual rendered browser screen was Chromium’s connection-closed error page (not the ILWIR product UI): navigation exceeded 45 seconds, `net::ERR_CONNECTION_CLOSED` for the PDP, no app console errors because no app document loaded. Recorded the [current screenshot](phase-d/step0-eyes-375-20260930.png) and [sanitized browser/network facts](phase-d/step0-eyes-20260930.json). No QA account was signed in; no form, checkout or database mutation was attempted.
9. Corroborated the same user-visible failure from a **separate desktop-width sandbox cloud browser** at 21:20 +08: [desktop browser screenshot](phase-d/step0-desktop-cloud-error-20260930.webp) shows Chrome's `ERR_CONNECTION_CLOSED` page for the same product URL. This second browser is stateful, **not** the fresh incognito proof, and is **not** the owner's outdated Manus Desktop connection. It supports the route-failure reproduction from another browser path, not a claim of universal availability across all user networks.

## LIVE STEP 0 RECHECK — 2026-09-30 20:58–21:20 +08

| Required gate | Observation | Decision |
| --- | --- | --- |
| 0.1 exact SHA or both Phase-C PDP fallback markers | GitHub `main` was `0d572aa9b4aadb3c1790a916681dd63c2bb77747` at 13:13 UTC; cache-busted live `version.json` returned `build:"unknown"`. A fresh Chromium attempt showed `ERR_CONNECTION_CLOSED` on the PDP after 45s; no current document or 13-letter input was available. Earlier fresh evidence showed the printing prompt absent. | **FAIL: no identity proof. STOP.** A GitHub push is not Lovable Publish. The root cause is not established. |
| 0.2 all 17 migration history rows, target read-only SELECT | [Historical apply record](SQL_APPLY_2026-09-30.md) exists, but the user expressly prohibited the Lovable connector; no alternative authorized migration-history readback was available to the browser-only QA session. | **BLOCKED / not independently reverified.** |
| 0.3 HitPay sandbox checkout host | No QA checkout was opened after failed Gate 0.1; no authenticated payment host/config readback. | **BLOCKED / not verified.** |
| 0.4 fresh incognito context | A new Chromium context used empty storage/cookies and `serviceWorkers:"block"`, 375×812. The current browser displayed a connection error; registration count could not be evaluated against an ILWIR document. | **Fresh context used; page-based service-worker proof BLOCKED.** |

See the [initial timestamped recheck](phase-d/step0-recheck-20260930.json), [fresh 375px browser evidence](phase-d/step0-eyes-20260930.json), [fresh 375px screenshot](phase-d/step0-eyes-375-20260930.png) and [separate desktop-width browser screenshot](phase-d/step0-desktop-cloud-error-20260930.webp). The earlier product-page screenshot is dated 11:44 UTC; it must not be represented as what rendered at 13:15 UTC. An HTTP 200 on other routes is not a substitute for the required four gates.

## EVIDENCE

### Release identity and external state

| Check | Result | Status |
| --- | --- | --- |
| GitHub `main` at 13:13 UTC browser recheck | `0d572aa9b4aadb3c1790a916681dd63c2bb77747`; source commit `872677834` is its ancestor | PASS — GitHub identity only, **not deployment**. |
| Live `version.json` | `build:"unknown"`, branch `edit/edt-cb55f1f1-a10f-4288-b94f-b26a401890c4`, timestamp `1790764658` | **FAILED identity proof**. |
| Obsidian PDP fallback | Earlier: “Choose a printing option” absent; old “CHOOSE YOUR KIT” visible. Current fresh browser: `ERR_CONNECTION_CLOSED`, no product DOM. | **FAILED identity proof / current route unavailable**. [Earlier PDP screenshot](phase-d/obsidian-pdp-375-fresh.png), [current browser error screenshot](phase-d/step0-eyes-375-20260930.png), [current network facts](phase-d/step0-eyes-20260930.json). |
| Loaded ProductDetail asset | HTTP 200; includes prompt, `customer_input_schema`, Obsidian marker and unavailable copy | PASS as asset observation; does not prove current `main` or product config. |
| Independent project and DB readback | No Lovable connector used in the latest browser-only test at the user's explicit request; no browser-accessible authorized migration-history endpoint found | BLOCKED — published SHA, product config and 17 migration rows not independently verified. |
| Recorded 17-file SQL evidence | Repository report lists 20260925120000 through 20260930102000 and post-apply checks | HISTORICAL EVIDENCE ONLY — [recorded apply report](SQL_APPLY_2026-09-30.md), not a fresh target readback. |
| HitPay environment | Brief and repository say SANDBOX | UNVERIFIED LIVE HOST — no checkout request was initiated after Gate 0. |
| GitHub Actions | [New Session Core Contract run `36715695258`](https://github.com/youssefelkilany44-rgb/ilwirsports-9756ead5/actions/runs/36715695258) failed with **zero executed steps** | BLOCKED — runner never tested the code; not an application-test failure or CI proof. |
| Enforceable required check | Branch-protection API returns 403 because private repo lacks the required GitHub plan feature | BLOCKED — workflow exists, but an enforceable merge gate is not proved. |

### Local hardening gates

| Gate | Result | Scope |
| --- | --- | --- |
| `verify-session-core-contract.cjs` | **PASS, 39 assertions** | Actual selected policy/grant/promotion SQL in disposable PGlite; reproduces pre-repair QR exposure, attended overfill, missing-end-time promotion and direct self-insert. Not live PostgreSQL17 proof. |
| Existing join lifecycle verifier | **PASS, 4 cases** | Compact/spaced predecessor anchor, denial/replay, unknown/unmarked rejection. |
| Focused Vitest matrix | **PASS, 96/96 across 11 files** | Source contract, MCP/Ask joins, QR access, join schema, occupancy, cancel/promotion, chat RLS, attendance authority/verification. |
| New behavior subset after formatting | **PASS, 20/20 across 3 files** | MCP and Ask ILWIR joined/waitlist/error/no-mutation outcomes plus source drift. |
| TypeScript | **PASS** after final source/test correction | Project `tsc --noEmit`; evidence captured before commit. |
| New-file lint | **PASS** | Live smoke, new contract/behavior tests and rewritten MCP join tool. Full legacy-file lint contains pre-existing `no-explicit-any` debt and is not claimed green. |
| Production build | **PASS** | Client, SSR and Nitro build; `5915`, `2154`, `5410` modules; 1m37s, 1m27s, 1m36s. Build-generated `public/version.json` was restored and not committed. |
| Playwright live smoke discovery | **PASS, 12 tests listed** | Compile/discovery only across four projects; production execution remains gated and is not counted as a live pass. |
| Migration SHA-256 | `1fec8a5c1fc803188039afc6df9319605e04782c273a1882763d98bb073b7d5e` | Exact proposed `20260930103000` file before commit. |

### Session hardening deliverables

| File / boundary | What changed |
| --- | --- |
| `src/test/session-core-contract.test.ts` | Pins create/join/edit/leave/cancel/QR/chat/RLS/projection/privacy/capacity contracts and forbids assistant direct participant writes. |
| `scripts/verify-session-core-contract.cjs` | Runs role-scoped host/participant/stranger/anon SQL on PGlite, including paid/unpaid/blocked/waitlisted chat, ACLs and negative controls. |
| `supabase/migrations/20260930103000_session_core_privacy_waitlist.sql` | Forward-only proposed privacy, direct-insert ACL and safe waitlist promotion migration. **Not production-applied.** |
| `.github/workflows/session-core-contract.yml` | Unconditional PR/main workflow; PGlite, lifecycle, focused regressions, and Docker PostgreSQL join-race subset. Required-merge enforcement remains blocked externally. |
| `e2e/session-core-live.spec.ts` | Explicit production URL opt-in, fresh context/service workers blocked, no mutations, QA fixture env only, screenshot + sanitized DOM/network attachments. |
| `AGENTS.md` | Adds mandatory session-core-contract rule for session/participant/join/check-in/QR changes. |
| Session server and assistant entry points | Caller-scoped payment QR, canonical RPC join/waitlist, direct-insert removal, safe leave handoff. |

## FAILED

| Severity | Defect / reproduction | Fix status | Retest |
| --- | --- | --- | --- |
| Release blocker | Cache-bust `GET /version.json`; compare `build:"unknown"` with current main SHA. Earlier fresh 375px PDP rendered no required printing prompt. | No speculative production/config mutation. Authenticated readback needed. | Still FAIL/BLOCKED. |
| P0 release blocker — PDP unavailable in tested browsers | New no-cookie Chromium `goto(/product/ilwir-obsidian-energy)` timed out after 30s, then a separate fresh attempt timed out after 45s and rendered Chrome’s **“This site can’t be reached” / `ERR_CONNECTION_CLOSED`** page. A second desktop-width cloud browser independently rendered the same error. Plain/cache-busted GETs returned zero bytes at 9–20s while three other public HTML routes returned 200. | No speculative source fix without verified deployment identity/runtime diagnosis; the two screenshots show the tested user-visible failure, not universal reachability. | **FAILED live**; no fix commit or successful retest. |
| P1 security/privacy | **Disposable pre-repair SQL negative control, not live:** as `anon`, SELECT `payment_qr_url` for a public session row returns the private receiving QR; earlier handler also selected it before actor check. | `872677834` — source fixed + proposed forward migration + PGlite denial control. | Local PASS; live unapplied/unverified. |
| P1 authority/capacity | **Disposable pre-repair SQL:** as `authenticated`, INSERT an own `session_participants` row into a private/full session without calling `join_session`; historical grant/policy allows it. | `872677834` — assistant direct inserts removed; proposed ACL revoke. | Local pre/post PGlite PASS; live unapplied. |
| P1 capacity | **Disposable pre-repair SQL:** one `attended` player already occupies last seat, then call `promote_next_waitlist_player`; old function promotes another player and active occupancy exceeds capacity; missing-end-time fixture also promotes. | `872677834` — proposed locked replacement counts joined+attended and fails closed. | Local PGlite PASS; live unapplied. |
| P1 entry point | **Source/mocked behavior:** invoke MCP confirm on full session or Ask ILWIR join; former paths directly inserted/upserted and Ask used invalid `confirmed` status instead of an authoritative waitlist outcome. | `872677834` — both join routes use `join_session`; behavior tests added. | PASS locally; not run live. |
| P1 lifecycle | **Source/mocked behavior:** invoke Ask ILWIR leave; former direct UPDATE set invalid `cancelled` status and skipped promotion. | `872677834` — non-mutating fail-closed app handoff. | PASS locally; a dedicated leave RPC remains a future enhancement. |
| CI/release | Open [run `36715695258`](https://github.com/youssefelkilany44-rgb/ilwirsports-9756ead5/actions/runs/36715695258): session-core job concluded failure with zero steps; repository protection/ruleset read APIs returned 403. | Workflow added, no bypass claimed. | BLOCKED externally; tests never started in CI. |

## ACCEPTANCE MATRIX

No row below counts source tests as production acceptance. “Run” means live browser/provider/DB execution meeting the brief's evidence bar.

| Area | Passed | Run | Required | Status / blocker |
| --- | ---: | ---: | ---: | --- |
| Store S01–S32 | 0 | 0 | 32 | BLOCKED by identity, schema and payment-host gates. |
| Membership surfaces (guest/Free/Plus/Pro/Elite) | 0 | 0 | 5 actor types + purchase/lifecycle cases | BLOCKED; no per-tier sandbox purchases or entitlement readbacks. |
| Team League full journey | 0 | 0 | Full organizer/captain/payment/control journey | BLOCKED; no live QA/provider mutation. |
| Flex League full journey | 0 | 0 | Full payment/match/QR/result journey | BLOCKED; requires two real phones for scan proof. |
| Sessions core live journeys | 0 | 0 | Create/edit/discover/join/waitlist/leave/access/QR/chat/recap/XP | BLOCKED; source hardening locally PASS, production DB/deploy/QA readback absent. |
| Clubs/tournaments/chat/Deen/profile/rewards/settings/admin/support/SEO | 0 | 0 | Finite route/control sweep | BLOCKED after Gate 0; no dead-control claims made. |
| Notification delivery | 0 | 0 | Enqueue/provider/inbox/device/click per event | BLOCKED; no physical device/provider/inbox evidence. |

### Store S01–S32 status

**G0 = section 3 identity proof failed.** Every row below is **NOT RUN / BLOCKED by G0**. Other missing prerequisites (live 17-row SELECT, verified sandbox host, provider/inbox/device fixtures) compound the blocker; no 200 response or historical order is counted. Exact actor/input/output/cleanup expectations are in the [finite checklist](../../specs/014-final-public-release-closure/evidence/store-release-execution-checklist.md).

| Case | Required journey | Result |
| --- | --- | --- |
| S01 | QA member/staff login, refresh, logout, wrong-password error | BLOCKED G0; no QA login. |
| S02 | Staff boundary for order detail and support; member denial | BLOCKED G0. |
| S03 | Guest catalogue, search/filter, product navigation and catalogue truth | BLOCKED G0; `/store` HTTP 200 is not a case pass. |
| S04 | Physical PDP gallery, sizes/variants, quote and preorder | BLOCKED G0; target PDP currently times out. |
| S05 | Two owned shoppers race for one finite stock unit | BLOCKED G0; no reservation. |
| S06 | Digital product, benefit and no shipping promise | BLOCKED G0. |
| S07 | Guest/member quote, valid/invalid promo and shipping equality | BLOCKED G0. |
| S08 | Guest invalid/valid form and double-click idempotency | BLOCKED G0. |
| S09 | Guest sandbox payment, webhook, paid order and receipt | BLOCKED G0 and sandbox host unverified. |
| S10 | Abandon/resume/requote and amount/variant tamper denial | BLOCKED G0. |
| S11 | Member paid checkout and tier discount equality | BLOCKED G0. |
| S12 | Digital entitlement only after paid, exactly once | BLOCKED G0. |
| S13 | Guest token/member history, cross-actor denial | BLOCKED G0. |
| S14 | Staff order View, exact detail, slip and timeline | BLOCKED G0. |
| S15 | Sale fanout: unread, email, real device FCM and link | BLOCKED G0; no inbox/device proof. |
| S16 | Packing, shipping, delivery, tracking and customer parity | BLOCKED G0; no owned paid order. |
| S17 | Pending cancellation and once-only reservation release | BLOCKED G0. |
| S18 | Provider-confirmed refund, authorization and once-only restock | BLOCKED G0; no sandbox refund. |
| S19 | Provider refund failure and truthful reconciliation retry | BLOCKED G0; no safe provider failure fixture. |
| S20 | Guest PDP/support context retained through login | BLOCKED G0. |
| S21 | Free/Plus/Pro/Elite customer support thread and staff delivery | BLOCKED G0; no tier message/device proof. |
| S22 | Staff reply, correct customer, exactly once, email/FCM | BLOCKED G0. |
| S23 | Typed printing config, three modes, preview/live, YUSUF/07 | BLOCKED G0; PDP route times out. |
| S24 | Printing negatives, 13 chars, accents, tampering and unauthorized config | BLOCKED G0; no fuzzing against unverified deployment. |
| S25 | Distinct print lines, identical-line merge and shared stock | BLOCKED G0. |
| S26 | Inline/sticky/quick-add CTA validation parity | BLOCKED G0. |
| S27 | Private draft recovery across error/login and actor switch | BLOCKED G0. |
| S28 | Frozen v2 quote/payment and legacy v1 compatibility | BLOCKED G0. |
| S29 | Order/slip/receipt/export exact print, `07`, role denial | BLOCKED G0. |
| S30 | Printed versus inspected blank restock and partial refund cap | BLOCKED G0. |
| S31 | Store geometry at 320–1440, 200%, RTL, keyboard, reduced motion | BLOCKED G0; only an earlier 375px PDP gate screenshot exists, not full geometry proof. |
| S32 | Seven-tab/shared-shell navigation and dialog regression | BLOCKED G0. |

### Matrix A–F item accounting (live outcomes only)

| Phase/item | Exact user journey or check | Live result |
| --- | --- | --- |
| A1 | Guest/Free/Plus/Pro/Elite/admin storefront, PDP gallery, sizes and stock | BLOCKED G0; 0 actors run. |
| A2 | Standard/number/name-number printing, `07`/`00`, 13-letter, curly apostrophe, digits/emoji | BLOCKED G0. |
| A3 | YOUR KIT preview and qty-two identical-print notice | BLOCKED G0. |
| A4 | Two distinct names, separate cart lines, shared stock | BLOCKED G0. |
| A5 | Cart/shipping/promo/member discount; UI = provider = order cents | BLOCKED G0; no checkout. |
| A6 | Sandbox success/decline/abandon/retry/expiry/late-pay alert | BLOCKED G0; payment host not verified. |
| A7 | Receipt inbox, guest order link and customer status | BLOCKED G0. |
| A8 | Admin/store_manager order View, slip/export, fulfil and notifications | BLOCKED G0. |
| A9 | Full/partial/plain/printed refunds and actor denial | BLOCKED G0. |
| A10 | Digital boost granted only after paid, additive XP | BLOCKED G0. |
| A11 | Sandbox orders excluded from real-sales stats | BLOCKED G0. |
| A12 | Every admin Store tab/control, truthful data and state handling | BLOCKED G0; not clicked. |
| B1 | Guest/Free/Plus/Pro/Elite membership routes, feature gates, discounts | BLOCKED G0; 0/5 actor types run. |
| B2 | Each paid tier monthly/yearly purchase, entitlement/period/perks/receipt/push | BLOCKED G0. |
| B3 | Reset-to-Free then same-tier rebuy; Pro→Elite→Pro | BLOCKED G0. |
| B4 | Cancel at period end retains then drops perks | BLOCKED G0. |
| B5 | Sandbox membership refund revokes tier and subscription | BLOCKED G0. |
| B6 | Real sandbox renewal webhook extends period | BLOCKED G0; no provider payload. |
| B7 | Admin view and self-grant PostgREST PATCH denial | BLOCKED G0; no role-scoped live proof. |
| C1 | Organizer create league | BLOCKED G0. |
| C2 | Create fee/capacity/currency season, publish, open console | BLOCKED G0. |
| C3 | Free/Pro/Elite captain roster bounds, league discount and charge equality | BLOCKED G0. |
| C4 | Free-league approval and capacity-full denial | BLOCKED G0. |
| C5 | Captain transfer roster-positive/negative and paid withdrawal/refund | BLOCKED G0. |
| C6 | Fixtures, squad lock, results and standings | BLOCKED G0. |
| C7 | Organizer controls, nonmember mutation denial, 375px screens | BLOCKED G0. |
| D1 | Free/Pro/Elite entry fees and discounted HitPay charges | BLOCKED G0. |
| D2 | Division, proposal, acceptance and session link | BLOCKED G0. |
| D3 | Two real phones: opposing-side scan verifies both teams | BLOCKED G0 and two-device fixture missing. |
| D4 | Issuer self-scan denied, expired QR denied, replay harmless | BLOCKED G0 and physical scan fixture missing. |
| D5 | Report, opponent confirmation/dispute | BLOCKED G0. |
| D6 | Organizer dispute resolution | BLOCKED G0. |
| D7 | Once-only Elo/standings/XP and leaderboards | BLOCKED G0. |
| D8 | No remote same-device verification shortcut | BLOCKED G0; not checked live. |
| E1 | Session create with pin and host enrolment | BLOCKED G0; no QA session created. |
| E2 | Host edit/settings; stranger denial | BLOCKED G0. |
| E3 | Discover home/map/sessions/sport pages | BLOCKED G0; `/sessions` HTTP 200 alone is insufficient. |
| E4 | Join/waitlist/leave/rejoin state and DB readbacks | BLOCKED G0. |
| E5 | Private invite/request, club-only and gender restriction | BLOCKED G0. |
| E6 | Full→waitlist promotion, locked/cancelled/ended denial | BLOCKED G0; local SQL contract is not a live pass. |
| E7 | Participant QR presented, authorized scan, host-alone cannot validate | BLOCKED G0 and real counterpart/device proof. |
| E8 | Chat, DMs, unread bubbles and actor isolation | BLOCKED G0. |
| E9 | Host payment QR visible only to host/participants | BLOCKED G0; proposed privacy migration unapplied. |
| E10 | Recap and once-only XP | BLOCKED G0. |
| E11 | Session-core source/SQL contract | **LOCAL PASS only** (39 PGlite assertions, focused tests); live result BLOCKED G0. |
| E12 | Enforced required CI gate | **FAIL**: workflow run `36715695258` executed zero steps; enforcement unavailable. |
| E13 | Production QA smoke | Spec discovery only; **NOT RUN / BLOCKED G0**. |
| F1 | Club create/join request/fee and pending-fee write denial | BLOCKED G0. |
| F2 | Tournaments | BLOCKED G0. |
| F3 | Group/private chats and unread parity | BLOCKED G0. |
| F4 | Deen privacy/free worship experience | BLOCKED G0. |
| F5 | Profile correctness and privacy | BLOCKED G0. |
| F6 | Rewards and XP truth | BLOCKED G0. |
| F7 | Settings rows and logical Back | BLOCKED G0. |
| F8 | Notifications bell/deep links | BLOCKED G0. |
| F9 | Support customer→staff→customer with email/push/inbox/device proof | BLOCKED G0. |
| F10 | `ads.txt`, policy pages and no premature ads prompt | BLOCKED G0; no full route/control check. |
| F11 | Sitemap 200 and correct public links | BLOCKED G0. |
| F12 | All seven bottom tabs and their controls | BLOCKED G0. |
| F13 | Every admin tab, button, form and error state | BLOCKED G0. |

**Route/control coverage statement:** not every route, button, link, menu, tab or valid/invalid form was visited. The matrix above **accounts for** the required items; it does **not confirm execution or product correctness**. Section 3 explicitly stops dependent tests on a failed gate, and Step 0 has not passed.

## UI/UX FINDINGS AT 375PX

| Screen | Finding | Evidence / status |
| --- | --- | --- |
| Obsidian PDP — earlier check | Product title and the older “CHOOSE YOUR KIT” package chooser rendered. The required pre-package “Choose a printing option” prompt did not. | Screenshot/DOM captured in the 11:44 UTC fresh context. **FAIL for fallback identity**, not a full PDP UX pass. |
| Obsidian PDP — earlier visual craft | In the 375×3677 screenshot, the hero/gallery tiles show dark blank placeholders, and a large uninterrupted black region separates the size choices from the footer. A shopper cannot visually judge the flagship jersey in that capture; the page feels unfinished despite strong gold/black card hierarchy above. | **P2 provisional at that capture only**. Inspect media load timing and any reserved-height/empty sections when the route works again; do not claim this is persistent from one screenshot. [Earlier full-height capture](phase-d/obsidian-pdp-375-fresh.png). |
| Obsidian PDP — current browser | No ILWIR HTML/DOM arrived after a 45-second fresh-context attempt. The screen shows Chromium's white connection-error page, sad document icon, `ERR_CONNECTION_CLOSED`, and Reload button instead of product imagery/printing/CTA. | [Actual 375px screenshot](phase-d/step0-eyes-375-20260930.png). **P0 release blocker in the tested browser**: a shopper here cannot view or buy the flagship jersey. No current ILWIR layout can be scored. |
| Obsidian PDP — separate desktop-width cloud browser | Navigating directly to the same product URL also showed Chrome's connection-error page rather than the brand UI. | [Independent browser screenshot](phase-d/step0-desktop-cloud-error-20260930.webp). Corroboration only; this stateful browser is not counted as the fresh incognito context or the owner's Windows Desktop. |
| Remaining customer/admin screens | Not exercised after the mandatory gate failed. | NOT DONE — no inferred geometry, hit-test, RTL, keyboard, 200% text or reduced-motion result. |

## BLOCKED

- A browser-only, non-Lovable way to verify the published SHA, product `customer_input_schema`, 17 migration rows and HitPay sandbox checkout host is not available in this session. Diagnose the PDP route's `ERR_CONNECTION_CLOSED` before repeating fallback marker checks.
- Production application of the new session migration: requires explicit owner review/approval of exact SQL and hash. It is not authorized merely by “continue.”
- GitHub merge-blocking enforcement: workflow exists but the private repo's plan does not expose classic branch protection; CI currently starts no steps.
- Windows worktree, draft ledger and owner transcripts: Manus Desktop operator is older than 0.6.0 and must be upgraded/reconnected. This task did not use or work around that desktop.
- Physical two-phone Flex QR and device notification display/click proof.
- Provider/inbox evidence and safe owned-QA payment/refund fixtures.

## NOT DONE

- No production SQL, no new migration-history row, no Lovable Publish action, no Lovable agent invocation, no credential/key change, no HitPay transaction/refund, no real-money switch.
- No S01–S32 case, membership purchase, Team/Flex full journey, session live mutation, notification delivery or whole-app tab/control sweep passed.
- The provisional ledger is not exhaustive against local-only transcripts.
- Known Phase C open items remain open: renewal grace, seeded unpaid-admin 2× XP boost, legacy membership cancel, one-retry admin push, staff reply customer email, store-manager refund proof, and standards findings STD-03/04/05/06/07/10.

## NEXT

1. Diagnose the user-visible PDP connection closure on the actual published route; provide a **non-Lovable** read-only deployment/build identity and 17-version migration history readback, plus sandbox checkout-host proof. If publication is not current, the owner publishes the reviewed commit; if it is current, repair the verified runtime/product configuration rather than repeatedly publishing.
2. **Upgrade Manus Desktop and reconnect** before this agent can operate the owner's own local browser or access Windows-only draft materials. The currently attached operator is outdated/incompatible; this test used a separate fresh sandbox Chromium context, not Manus Desktop.
3. Review the exact new migration `20260930103000_session_core_privacy_waitlist.sql` and SHA-256 above; obtain explicit owner approval before target application, then record preflight, apply, history row and post-readback.
4. GitHub `main` already includes source commit `872677834`; verify Lovable's synchronized source SHA separately, restore functioning GitHub Actions, and establish an enforceable required check through an available ruleset/plan. A local green run is not a substitute.
5. Rerun the mandatory gates and then the full owned-QA acceptance matrix in order: read-only Store/auth/admin smoke, personalization/geometry, checkout/payment, fulfil/refund, memberships, Team/Flex, sessions, other surfaces and complete notification chain.
6. Keep HitPay SANDBOX. A later production payment-mode change is a separate, consequential owner approval after every acceptance blocker closes.

## SECTION 0–9 COVERAGE VERSUS EXECUTION

| Binding section | Accounted for here | Executed/accepted |
| --- | --- | --- |
| 0. Purpose and scope | Product, actors, owner restrictions identified. | Scope only; no live acceptance. |
| 1. Handoff state | GitHub SHA rechecked; prior 17-file record separated from live proof. | Live schema/Published SHA unverified. |
| 2. Owner decisions | Sandbox, captain transfer, opposing-side scan, store_manager refund, print rules preserved. | No decision changed or claimed live-proven. |
| 3. Step 0 gates | Four gates tabulated with timestamped evidence. | Identity FAIL; schema/payment BLOCKED; fresh context attempted. Dependent suite STOP. |
| 4. How to test | QA-only, viewport, DOM, network, DB and notification evidence bar applied to status rules. | One earlier 375px PDP and one renewed timeout; no full viewport/device/DB suite. |
| 5. A–F matrix | Every numbered Store S01–S32 and each A–F journey group given an explicit outcome above. | 0 live journeys accepted; button/route/form exhaustiveness **not achieved**. |
| 6. Defect loop | Existing source fixes locally tested and pushed; new PDP timeout reproduced on live. | Live-to-fix-to-Publish-to-retest loop for current blocker **NOT COMPLETED**; no speculative fix. |
| 7. Known open | Carried forward explicitly under NOT DONE. | No silent closure. |
| 8. Report | This versioned report includes evidence, failures, blockers, next steps and readiness NO. | Written; acceptance remains incomplete. |
| 9. Requirements ledger | [Provisional ledger](OWNER_REQUIREMENTS_LEDGER.md) groups available requirements. | Local-only draft/transcripts inaccessible until Desktop upgrade; exhaustive owner-history coverage **NOT CONFIRMED**. |

## SKILLS TABLE

| Skill | Invoked how | What it changed |
| --- | --- | --- |
| automation-and-scheduling | Loaded before working on API-integrated live/CI flows | Kept CI as deterministic per-PR execution, distinguished persistent/external gates, and prevented fake background acceptance. |
| workflow-composer | Loaded, then used bounded workflow orchestration for six independent session-boundary source reviews | Informed the unified contract coverage; no subagent code was merged blindly. |
| webdev-worklocally | Loaded before local-development decisions | Enforced the outdated Desktop stop, prevented operations through the incompatible Windows mount, and routed work to an isolated GitHub clone. |
| webdev | Loaded for repository website/app workflow | Preserved source/deployment separation and required independent production verification after Git operations. |
| image-processing | Loaded for visual inspection of the actual browser screenshot | Used the image reader rather than inferring the browser's visible result from code or HTTP status. |
| read-special-images | Loaded before inspecting the tall earlier PDP screenshot | Viewed its seven ordered, overlapping panels to read the package controls and distinguish its blank lower region from the current connection-error screen. |

## SELF-SCORE

**8/10 for evidence discipline and session hardening; 2/10 for Phase D live acceptance completion.** I continued useful source work after the user's publication update, corrected an overconfident “old build” diagnosis, and did not fabricate production passes. The score is capped because the mandatory live identity/schema/payment gates, CI execution, provider/device journeys and exhaustive transcript-derived ledger remain blocked.

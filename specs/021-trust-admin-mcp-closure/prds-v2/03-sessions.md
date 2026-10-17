# PRD 03 — Sessions (BRD + PRD)
Version 2.0 · 2026-10-17 · Status: partial · Owning specs: 001, 004, 007, 012, 016, 018, 020, 021 · Owner gates: QA fixtures, migration application, Publish, future policy
Live baseline: e9d1a328 (recorded by Spec 021; not independently measured in this documentation task) · Supersedes: _superseded-2026-10-16/prds/03-sessions.md (historical draft, not relied on)

## 0. TL;DR (5 lines max)
Sessions connect discovery, hosting, RSVP, payment review, attendance and recap without inventing sporting activity.
Phase 021 authorizes implementation of radius-empty recovery only in this analyst's four-area remit; other session behavior is verification or a separately approved follow-up.
The existing fetch applies distance after a limited page; neither an empty first page nor its size proves the full result count.
REQ-SES DONE claims establish historical contracts, not current signed-in or physical QR acceptance.
Fees, no-shows, automatic calling, recurrence and T-60 promotion policy remain owner choices; this task performs no production writes.

## 1. Business context (BRD)
### 1.1 Problem statement
Sessions are called “The Core Product” in `evidence/store-first/OWNER_REQUIREMENTS_LEDGER.md:95-106`.
A player with zero nearby results currently reaches hosting/reset recovery, not the two explicit radius actions required by `specs/021-trust-admin-mcp-closure/spec.md:39,181`.
The current empty branch distinguishes failed and filtered reads; preserve that distinction rather than replacing every zero with a widen prompt (`src/routes/_tabs.sessions.tsx:1336-1425`).
Historical live host/join/check-in testing was blocked on organizer fixtures; that is a proof gap, not evidence that the journey works or does not exist (`research/R1-user-evidence.md:162-181`).
### 1.2 Business objectives
O1: Every successful zero-radius search exposes Widen radius and Show all with truthful scope; pass the full acceptance matrix, not a conversion guess.
O2: No radius recovery changes join authority, payment state or verified attendance; preserve all eight REQ-SES invariants.
O3: Every historical session obligation ends in evidenced verification, an explicit blocker, or a source-linked future item; zero silent deletions.
### 1.3 Why now / unlocks / cost of not doing
ORL I3 and R1 repeat R9 request a create/host/share walkthrough; recovery gives visitors a useful next step without pretending that QA sessions are community demand.
Failure to distinguish “nothing nearby”, “could not load” and “not permitted” sends players toward the wrong action and damages trust.
### 1.4 Constitutional constraints
I and IV separate local source, deployed browser, database, payment and notification proof (`.specify/memory/constitution.md:35-48,85-96`).
III preserves RLS and column grants; V forbids rendering failed reads as absence (`constitution.md:65-83,98-116`, same directory).
VI reserves production actions; VII covers modest imagery; IX requires reachable entry points; XIII requires audited official actions.
XIV and XV require operational mobile clarity and honest reporting; source presence is not a release certificate.

## 2. Users & jobs-to-be-done (personas table: persona | JTBD | pains | trust needs)
| Persona | JTBD | Pains | Trust needs |
|---|---|---|---|
| Guest player | Find a suitable upcoming game before signing in | Empty radius, uncertain area | Explain filters; no private inventory disclosed |
| Signed-in player | Join, pay if required, attend and find recap | Lost return target, stale status | Persistent participation and QR-backed truth |
| Host, optionally playing | Create, share and operate one session | Duplicate host count, payment chase | Explicit include-host math and server authority |
| Delegated co-host | Perform only granted operations | UI implies broader powers | Per-capability checks; no host-role inference |
| Waitlisted player | Know whether a real place is offered | Queue ambiguity | No false joined chip or guaranteed promotion |
| Staff/QA | Verify the loop and investigate failures | Missing authorized fixtures | Separate denied controls and approved write lanes |

## 3. Current state (what is shipped, file:line; what live QA found; ledger status table)
| Surface or obligation | Observed source / historical evidence | Disposition |
|---|---|---|
| Discovery query | `src/lib/sessions.functions.ts:1219-1284` uses caller-scoped publishable client | Source observed; current runtime UNVERIFIED |
| Radius behavior | `src/lib/sessions.functions.ts:1381-1437` filters after page fetch | Confirmed source risk for empty/count completeness |
| Existing recovery | `src/routes/_tabs.sessions.tsx:1336-1491` has error, gender/reset and host branches | Do not describe all recovery as absent |
| Distance choices | `src/components/sessions/SessionsFilterSheet.tsx:28-51` offers 5/10/25/50/100 km, default 50 | Existing design constraint |
| Detail recovery | `src/lib/session-detail-state.ts:41-66` includes stale/offline/auth/error states | Model observed, route behavior needs verification |
| Host console | `src/routes/sessions_.$sessionId.host.tsx:77-99` is client-rendered, checks host_id | No assumption all co-hosts may open it |
| Join/check-in | `src/lib/sessions.functions.ts:648-732,1094-1110` routes through RPCs | Preserve, do not rebuild |
| REQ-SES-01..08 | Master ledger `:99-106` says DONE | Historical claim; current live matrix not supplied |
| Guest privacy | `research/R1-user-evidence.md:173-180` summarizes D5 no token leak and English success | Dated report only |
| Signed-in QA | R1 `:163,170` reports BLOCKED | Do not turn fixtures/auth blockers into PASS |
Negative controls: `widen|expandRadius|expand_radius|increase radius` in the discovery route and `radiusRecovery|showAllSessions|beyondRadius|outside_radius` in src returned no matches in this task.
This supports the narrow missing recovery behavior, not a claim that the entire app has no alternative code or no defects.
The frozen 204-row ledger warns that checkboxes are claims (`specs/020-release-journey-closure/open-ledger.json:1-5`).
Its historical SOURCE_GAP 0 classification is not a defect-free verdict; R1's broad “no known code gaps” headline must not override current inspection.

## 4. Competitive & best-practice benchmark (matrix vs 4–7 products + patterns to copy + anti-patterns) [cite]
Legend: present = documented by the cited research; partial = conditional; unknown = no supported comparison. No fresh vendor audit is claimed.
| Capability | ILWIR observed | Playtomic | Spond | Pickleheads | Reclub | Plei |
|---|---|---|---|---|---|---|
| Discovery | Source present | Present [1] | Partial public beta [2] | Present [3] | Present [4] | Present [5] |
| Waitlist | RPC wiring, runtime unverified | Unknown | Cascade [2] | Automatic [3] | Documented [4] | Unknown |
| Attendance | QR paths, physical proof gated | Unknown | Admin attendance [2] | Self check-in [3] | Unknown | Facility check-in [5] |
| Radius recovery | Specific missing action | Unknown | Unknown | Unknown | Unknown | Unknown |
Copy the status-plus-next-action empty-state principle [6], not an unsupported claim that every competitor auto-widens.
Spond's pay-on-accept and Playtomic's split-pay are research candidates, not approved ILWIR policy [2][7].
Avoid silently widening location, transferring unpaid debt to volunteers, fake scarcity and “no records” while loading.
Research lineage: `research/R2-competitive-consumer.md:40-123`; competitor rules are examples, not commitments.

## 5. Scope
### 5.1 In scope (v1 = spec 021 slice)
Implement SES-FR-01..04 radius recovery with exact/lower-bound completeness semantics and unchanged visibility boundaries.
Verify existing lifecycle/security/UX obligations without changing app behavior; failures become new source-linked findings.
### 5.2 Next (v2, future spec)
Proposed `022-sessions-host-ops` is a planning label, not an allocated or approved spec number.
It retains recurrence semantics, T-60 backfill, co-host reachability, host roster/action/recap findings and any failed parity probes.
### 5.3 Non-goals
No split-payment rail, automatic no-show debt, new penalty, automatic calling, fee revision, new XP rule, production fixture or migration.
Map redesign and shared locale/admin fixes belong to their owning lanes; this area verifies integration only.
### 5.4 Parking lot
Notify-me alerts, guest participation and automated venue commitment need separate privacy, notification and commercial decisions.
A source-linked parked item is retained work; it is not silently closed by this PRD.

## 6. Key features (feature list with one-paragraph behaviour each)
F1 Radius recovery: after a successful radius-constrained empty result, show the selected distance and offer explicit broadening; no automatic expansion on load.
F2 Honest inventory: count only viewer-visible, otherwise-matching eligible sessions outside the selected radius; never substitute returned-page length for a global count.
F3 Safe participation: all joins use the canonical locked RPC; lock, lifecycle, kicked-user and capacity refusals remain authoritative.
F4 Host operation: keep create/edit/cancel/roster/payment/QR/share boundaries reachable to the correct actor and verify their persisted result.
F5 Attendance and recap: a QR-backed attended record precedes an attendance celebration; recap must not manufacture awards or present configurable display values as a new XP rule.

## 7. User flows (numbered happy path + alternate + failure paths per flow; mermaid flowchart allowed)
1. Guest opens /sessions; loading skeleton settles; selects sport/date/radius; successful zero shows recovery; taps Widen radius; results refetch for the new key.
1a. Alternate: at the largest listed radius, Show all removes distance only; other selected filters remain visible and unchanged.
1b. Failure: query fails or auth lapses; show retry/re-auth, not “zero nearby”; offline disables new server-dependent actions.
2. Player opens card/share link; auth resolves; sign-in preserves target/invite; server approves joined/waitlist/request state; reload confirms it.
2a. Alternate: missing phone opens the existing phone sheet; no participation is fabricated before server acceptance.
2b. Failure: locked, cancelled, ended, kicked or capacity race returns explicit state and refreshed facts.
3. Host creates through wizard; reviews real venue/time/fee details; confirms; shares stable link; manages roster and payment proof.
3a. Alternate: host plays consumes exactly one place; host not playing remains separate from participants.
3b. Failure: failed create/edit retains draft and does not emit a success scene or duplicate row.
4. Player/host uses the authorized QR flow; server verifies; attendance status updates; recap reads awarded records.
4a. Alternate: denied camera/location offers supported recovery, never manual host-only verification as a substitute.
4b. Failure: replay/expired/wrong-session QR returns refusal; no XP or success animation.

## 8. Screen-by-screen UX spec
The following are requirements for every listed route, not claims that all states already render correctly.
State contract S: loading = layout skeleton; empty = verified absence plus permitted next action; error = plain words plus retry; restricted = resolved auth/role; success = persisted truth; offline = stale label/read-only with no fake queued success.
Every screen inherits S, seven locales en/ms/id/ar/ur/tr/fr, logical spacing, RTL mirrored directional navigation, LTR-isolated URLs/times/scores, targets at least 44px, visible-label accessible names, focus order matching DOM, reduced motion and AA light/dark contrast.
Each route below explicitly specializes its empty/restricted/success action; S supplies the remaining loading/error/offline behavior.
### Discovery — /sessions (`src/routes/_tabs.sessions.tsx:68,390-425,1316-1491`)
Purpose/entry: primary public discovery from Home/Play; primary action Open session, or Widen radius in radius-empty mode; secondary Show all, filters, host.
375px: title, search, sport/date chips, personal tabs, results/recovery, safe-area navigation; >=1024px: wider result region with readable card width and the same filter ordering.
Components: PremiumSessionCard, PremiumSessionSkeleton, SessionsFilterSheet, AuthLapseEmpty imported at route `:15-60`.
States: S; radius-empty != gender-filter-empty != true no inventory; successful recovery announces changed radius/result status without moving focus unexpectedly.
Copy/trust: “No sessions within {radius} km”; “Widen radius”; “Show all”; beyond-radius count only when measured; never assert that there are no sessions in the city.
### Advanced filter sheet (same route `:1050`; `src/components/sessions/SessionsFilterSheet.tsx:73-99`)
Entry Filters; primary Apply; secondary Reset/Close; 375px bottom sheet, desktop bounded dialog; retain draft until Apply and return focus to trigger.
States: S; empty choices explain catalog availability; auth lapse does not clear saved filters; success reflects applied chips; existing 36px close button is an accessibility verification target, not silently certified.
### /sessions/new (`src/routes/sessions.new.tsx:47-84`)
Entry Host CTA; primary Continue/Create on final review; secondary Back/save draft; 375px sequential wizard with sticky action, desktop centered form plus review context.
States: S; empty venue requires real selection; restricted login/host entitlement; success links the created record and share action; never auto-fill a fictional venue or payment QR.
### /sessions/new/pin (`src/routes/sessions.new.pin.tsx:4-16,25-47`)
Legacy handoff route using DropPinPanel; primary Confirm location; secondary return to wizard; mobile full panel, desktop bounded panel.
States: S; absent sessionStorage handoff returns safely to /sessions/new; no assumption a pin is a verified venue; no map work authorized here.
### /sessions/map (`src/routes/sessions.map.tsx:12-22,48-58`)
Signed-in map discovery; primary Open session, secondary list/back; 375px accessible list alternative and bounded map, desktop side-by-side facts.
States: S; missing location is permission-not-given, not zero sessions; restricted current auth gate remains; markers must have equivalent keyboard-accessible session entries.
### /sessions/mine (`src/routes/sessions.mine.tsx:7-16`)
Compatibility redirect, not a separate live hub; preserve tab/highlight, replace history, primary destination /sessions.
States: loading announces navigation; empty/error/restricted/offline belong to destination S; do not fabricate content during redirect; desktop/mobile behavior identical.
### /sessions/:sessionId (`src/routes/sessions.$sessionId.tsx:50-127,151-160`)
Entry card or deep link; primary Join/RSVP/current-state action; secondary Share, chat and authorized Manage; 375px hero then facts/roster/action bar, desktop facts and action rail.
States: S plus LOADING/LOADED/STALE_SERVING/AUTH_REQUIRED/PRIVATE_OR_INVITE_REQUIRED/NOT_FOUND/OFFLINE/RETRYABLE_ERROR/TERMINAL_ERROR from `src/lib/session-detail-state.ts:57-66`.
Use SessionDetailActionBar, AddPhoneToJoinSheet, QrAttendancePass and ManageSessionSheet; restricted private existence must not leak through copy.
Trust: fee, time zone, host identity, lock and joined/waitlist status come from authoritative data; not from a celebratory chip.
### /session/:slug and /:locale/session/:slug (`src/routes/session.$slug.tsx:21-22`; `src/routes/$locale.session.$slug.tsx:8-14`)
Public share/SEO entry uses PublicSessionPreview; primary Open/join in app, secondary browse; 375px compact facts, desktop restrained landing width.
States: S; empty resolves safe unavailable/missing state, timeout is not proof of deletion; preserve invite/return semantics and stable canonical identity after edits.
### /sessions/:sessionId/host (`src/routes/sessions_.$sessionId.host.tsx:64-99`)
Host operations tabs are overview/people/fixtures/arena/mvp/xp/polls; primary action follows active tab, secondary return/message/export.
375px scrollable tab row and stacked panels; desktop roster/work area with contextual summary; accessible tabs cannot depend on swipe alone.
States: S; empty people/polls/fixtures retain permitted creation; restricted host_id mismatch; success persists action and audit facts after reload; English hint strings are i18n verification debt.
### /sessions/:sessionId/payments (`src/routes/sessions_.$sessionId.payments.tsx:11-64`)
Host-only payment console; primary Review selected proof; secondary message/reupload/audit; mobile record list then sheet, desktop list/detail.
States: S plus pending/approved/rejected/blocked/suspicious/needs_review/low_confidence/suspicious_qr/missing_fields/venue/uploads filters; empty is filter-specific, not “all paid”.
PrivateReceiptImage/ReceiptModal must not leak receipt URLs; success means recorded decision, not provider settlement or a completed refund.
### /sessions/:sessionId/requests (`src/routes/sessions_.$sessionId.requests.tsx:5-28`)
Primary Review access request, secondary Back; mobile stacked requests, desktop bounded list; uses SessionAccessRequestsSection.
States: S; empty “No pending requests”; non-host/co-host without permission restricted; approval success requires server readback, not optimistic admission.
### /sessions/:sessionId/settings (`src/routes/sessions_.$sessionId.settings.tsx:13-42`)
Primary Save settings; secondary cancel/back and granted delegation controls only; mobile SportSettingsPanel plus sticky action, desktop grouped fields.
States: S; unavailable authority disables writes; role changes recheck on save; no successful stale overwrite; L022 delegation remains verification/gated follow-up.
### /sessions/:sessionId/scan (`src/routes/sessions_.$sessionId.scan.tsx:19-37`)
Primary Scan attendance pass; secondary supported retry/back; mobile camera/status, desktop instructions and hardware requirements.
States: S plus camera denied, geolocation denied, expired/replayed/wrong pass; AttendanceDecisionChip and XpCelebration must follow server evidence; no QR tokens in public DOM.
### /sessions/:sessionId/checkin (`src/routes/sessions.$sessionId.checkin.tsx:16-58`)
Token deep link; primary Return to session after verified check-in; mobile centered status, desktop compact card; missing token gets actionable error, not empty attendance.
States: explicit loading/ok/error currently modeled; require S auth/offline safety; celebration occurs only after awaited checkInWithQr at `:41-47`.
### /sessions/:sessionId/qr (`src/routes/sessions.$sessionId.qr.tsx:13-23`)
Legacy redirect, not a second QR issuer; verify destination and preserve intended session; loading/navigation then destination S; no code payload displayed during redirect.
### /sessions/:sessionId/info (`src/routes/sessions_.$sessionId.info.tsx:33-74`)
Primary current participation action; secondary share/directions/back; 375px facts and paged roster (PAGE_SIZE 8), desktop facts/roster columns.
States: S; participants and waitlist remain distinct; empty authorized roster only; restrict unauthenticated access; success reloads RSVP facts and host is not double-counted.
### /sessions/:sessionId/chat (`src/routes/sessions_.$sessionId.chat.tsx:11-38`)
Primary Send message, secondary reply/attachments/back; 375px keyboard-safe composer and chronological thread, desktop bounded readable bubbles.
States: S; empty “No messages yet” only for admitted reader; participant-only access; failed send retains draft; do not add ads or imply delivery from insertion alone.
### /sessions/:sessionId/dm/:participantUserId (`src/routes/sessions_.$sessionId.dm.$participantUserId.tsx:17-25`)
Primary Send to the intended session participant, secondary Back; mobile safe composer, desktop bounded thread; preserve chronological cursor and identity context.
States: S; inaccessible/deleted counterpart is unavailable, not another recipient; success persists message once; do not expose phone as a shortcut or introduce player-facing calls.
### /sessions/:sessionId/arena (`src/routes/sessions_.$sessionId.arena.tsx:23-61,95-96`)
Primary authorized timer/score operation; secondary share/audit/back; mobile scoreboard then controls, desktop scoreboard plus operations; read-only viewers never receive host controls.
States: S; no fixture is explicit unconfigured state; scores/time have text equivalents; reduced-motion disables nonessential celebration; official result authority is not inferred from timer access.
### /sessions/:sessionId/recap (`src/routes/sessions_.$sessionId.recap.tsx:66-85`)
Primary View recorded recap, secondary next session/share; mobile stacked awards, desktop modest summary grid; use actual MVP query, not category constants as proof of award.
States: S; not-ended/no-awards explain status; restricted auth; success cites completed session and actual recipients; no invented attendance or XP.
### /admin/session-edit-emails (`src/routes/admin.session-edit-emails.tsx:10-17`)
Operational dependency: primary Inspect delivery record, secondary filter/back; 375px readable rows, desktop audit table; require S and staff authorization; no send/retry mutation authorized by this task.
Non-domain route /settings/account/sessions is account-security session management, not sports inventory; owned by Auth and deliberately not specified here.

## 9. Design preferences (luxury obsidian/gold/emerald tokens, typography, spacing, motion ≤200ms, imagery modesty)
Use existing semantic tokens rather than literal black/gold overrides; gold labels need AA contrast in light mode, not just dark screenshots.
Use one dominant CTA per state, 4/8px spacing rhythm, readable sentence-case recovery copy and body text that survives 200% zoom.
Transitions <=200ms and disabled when reduced-motion is requested; do not animate empty inventory into urgency.
Keep knees covered in sports imagery (Constitution VII); never generate user portraits, venues or “active player” proof.
Money and attendance workflows use inline confirmed states, not unsolicited pop-ups or optimistic success overlays.

## 10. Functional requirements
| ID (AREA-FR-nn) | Requirement (MUST/SHOULD) | Priority P0/P1/P2 | Source (ledger/finding) | Acceptance (Given/When/Then) | Release (021 / next) |
|---|---|---|---|---|---|
| SES-FR-01 | MUST offer explicit Widen radius after successful radius-empty discovery | P0 | 021 FR-008; ORL I3 | Given visible eligible inventory beyond 10km, When a 10km query settles empty, Then Widen radius is reachable without login or auto-expansion | 021 implementation |
| SES-FR-02 | MUST offer Show all removing distance only | P0 | 021 FR-008; L046 | Given sport/date/gender filters and zero nearby, When Show all is chosen, Then distance constraint is removed and other choices remain unchanged | 021 implementation |
| SES-FR-03 | MUST distinguish exact beyond-radius count from incomplete/error/unknown | P0 | 021 FR-008; Constitution V | Given eligible rows across pages, When recovery count loads, Then exact count covers the same viewer/filter scope, or explicitly says unknown/at least N rather than inventing a total | 021 implementation |
| SES-FR-04 | MUST keep error/auth/loading ahead of radius-empty | P0 | 021 FR-008; REQ-SES-05 | Given failed fetch or lapsed identity, When list is empty, Then retry/re-auth renders and no inventory claim is made | 021 implementation |
| SES-FR-05 | MUST preserve canonical join, lifecycle and lock authority | P0 | REQ-SES-01/02/03/08; L171 | Given locked/ended session, When UI/MCP/direct join retries, Then canonical RPC refuses and no direct insert bypass occurs | 021 verification only |
| SES-FR-06 | MUST preserve capacity/waitlist and host math | P0 | REQ-SES-04; L114/115/121 | Given one free place and two contenders, When both join/promote, Then at most one occupies it and host inclusion changes count once | 021 verification only |
| SES-FR-07 | MUST preserve private projections and QR trust | P0 | REQ-SES-05/06; L172 | Given anon read or host-only assertion, When requesting tokens/attendance, Then protected fields stay hidden and attendance cannot be minted alone | 021 verification only |
| SES-FR-08 | MUST verify host action persistence and denied actor | P1 | ORL I3; L116/117/118 | Given host and non-host, When each performs same action, Then host result survives reload once and unauthorized actor is refused | 021 verification; repair next |
| SES-FR-09 | SHOULD resolve recurrence claim explicitly | P1 | L036 | Given recurrence_rule, When displayed, Then owner-approved occurrences exist or badge honestly describes a rule without promising generation | next, owner-gated |
| SES-FR-10 | MUST retain T-60 backfill/message-only escalation obligation | P1 | L120/121 | Given two concurrent Out events, When approved backfill runs, Then one slot gets one offer and no player-facing call occurs | next, owner-gated |
| SES-FR-11 | MUST verify stable current-session share identity | P1 | ORL A1/A2/E1/E2/I3; 016 FR-016-21 | Given edit then share, When recipient opens link, Then same session opens and stale session is not substituted; OG refresh target is five minutes | 021 verification; repair next |
| SES-FR-12 | MUST verify recap and delegate reachability without claiming policy | P1 | L022/119/137; REQ-SES-07 | Given authorized fixture, When settings/recap and RSVP reload, Then correct grant/record/next action renders with denied controls | 021 verification; repair next |
| SES-FR-13 | MUST preserve accessible multilingual state handling | P0 | ORL J1/J3; REQ-UUX-01..04; PHD5-003; L030/045/046 | Given 375px or desktop ar/ur, When navigating recovery and back, Then focus, filters, direction and labels remain usable; shared SSR defects are reported to owning lane | 021 recovery + verification |

## 11. Non-functional requirements (security/RLS/column grants, privacy/PDPA, performance, SSR, i18n, a11y, observability, idempotency)
Security: viewer-scoped inventory and aggregate must use the same visibility predicate; no service-role global count leaking private/club inventory to guests.
Privacy: no coordinates, phone, invite tokens, QR tokens or receipt URLs in new analytics; authorized receipt views stay private; data retention changes need separate review.
Performance target, not measurement: p75 LCP <=2.5s, recovery interaction response <=200ms before network, no additional per-card requests; measure specified viewport/network/sample.
SSR: deterministic initial filters and locale; PHD5-003 remains an external integration blocker until request-level first HTML and hydration are independently proven.
Accessibility: WCAG 2.2 AA, 44px targets, keyboard escape/focus restoration, live result status and non-color-only membership/payment/attendance meaning.
Idempotency: duplicate joins, promotions, payment decisions and check-ins must not duplicate participation or awards; browser-disabled buttons are not a concurrency lock.
Observability: distinguish fetch failure, auth lapse, incomplete pagination and successful zero; logs must be structured and PII-free.

## 12. Data & technical design (tables/columns, RPCs, server fns, MCP tools, events; what changes)
`sessions` fields include capacity/include_host/joins_locked, lat/lng, fee_cents/currency, recurrence_rule, start_at/end_at/status/visibility (`src/integrations/supabase/types.ts:9989-10051`).
`session_participants` records attended_at, confirmed_at, reconfirmed_at, rsvp_status/ETA, moderation and status (`types.ts:9477-9498`, same path).
`listNearbySessions` currently orders by start_at, limits rows, then filters distance; nextCursor is a timestamp (`src/lib/sessions.functions.ts:1280-1286,1430-1437`).
021 change shape: extend the existing read contract for explicit distance-unbounded queries and a scope-matched recovery summary; validate modes rather than using 500km as fake “all”.
Count completeness must be server-proven; if a separate aggregate/RPC is needed, submit exact design and migration for owner approval before implementation of that database surface.
No new permanent product table is justified by radius recovery; preserve cursor semantics or explicitly approve a contained deterministic tie-break repair if required for correctness.
`join_session`, `checkin_with_qr_self`, `cancel_session_with_audit` and `promote_next_waitlist_player` remain existing authorities (`sessions.functions.ts:486,599,732,1055,1110`).
MCP `host-create-session.ts:14-24,45-65` uses guided questions and the shared core; its split-cost fee mode is not proof of a multi-payer settlement rail.
Existing `src/lib/mcp/tools/find-sessions.ts`, `join-session-with-confirmation.ts` and host tools are parity verification surfaces, not a new connector implementation claim.
New recovery events are not presumed installed; use test/browser evidence until an approved instrumentation contract exists.

## 13. Edge cases & alternative scenarios
1. First raw page has only distant rows but later page has near rows: do not declare complete local absence before pagination semantics establish it.
2. Two sessions have identical start_at: timestamp-only cursor may skip peers; record concrete reproduction and gate any broader pagination repair.
3. No coordinates/permission denied: offer location choice or distance-free results, not “0 within 50km” based on an imaginary position.
4. Session coordinates missing: label distance unknown; do not count it as definitely outside the radius.
5. Radius already 100km: Show all is still usable; no button silently becomes a no-op.
6. Show all with female-only filter: preserve filter and never broaden the participant preference implicitly.
7. Date/sport change while count request is in flight: key/cancel stale response; never show the old scope's total.
8. Network fails with cached results: label stale state and keep successful data; no invented empty list.
9. Auth identity changes between query and response: discard previous actor's cache/result; no club inventory leak.
10. One slot and two joins/leavers: database lock preserves capacity and one promotion; no UI-only race prevention.
11. Include-host toggles after host has joined: host displayed once and count changes once under existing policy.
12. Host role revoked while console is open: server refuses next mutation; preserve typed message safely.
13. QR expired, replayed, wrong session or self-asserted: no attendance/XP minted; recover without exposing token.
14. Local midnight or offsetless time: display Asia/Kuala_Lumpur contract and verify query date boundaries, not machine-local assumptions.
15. Prayer overlaps session: show respectful context only; no invented prayer-space claim or unapproved rescheduling.
16. Guest signs in from invite/share: retain intended session and capability without writing it to public logs.
17. Offline double tap on payment decision: show pending/error and reread authoritative decision, never success twice.
18. Deleted participant, stale avatar or locale switch: retain permitted historical attribution, accessible fallback and current session identity.

## 14. Dependencies (other areas/PRDs, owner gates, external providers)
Auth/Profile owns token restoration, phone completion, return targets and per-request locale; recovery must not patch shared auth in this lane.
Clubs owns club authority; Team/Flex own linked official competition results; Sessions must not infer team affiliation from hosting club.
Notifications owns outbox and actual delivery proof; inserted rows or push subscription are not evidence a waitlisted player received an offer.
Payments/HitPay remains sandbox and separately gated; session receipt approval is not Store provider settlement.
Owner must approve fixtures/organizer identity, migration readback/application and Publish; absence of QA Pro blocks Pro-only cases, not all Free cases.

## 15. Metrics (North Star, inputs, guardrails; each with source table/event exists file:line or missing)
North Star: verified attended participations per eligible session, derived from session_participants.attended_at/status (`types.ts:9479,9495`) joined to sessions; no numerical baseline claimed.
Input: successful recovery actions yielding eligible results; instrumentation is UNVERIFIED, so initial evidence is fixture outcomes and browser request/readback, not an invented event dashboard.
Input: joined-to-attended funnel uses joined_at/attended_at (`types.ts:9479-9482`); exclude test inventory only under explicit data-classification rules.
Guardrail: zero protected-field leaks in recovery responses; inspect projection at `sessions.functions.ts:1277-1279` and captured response.
Guardrail: zero capacity overbooking/duplicate attendance in approved tests; verify participant records, not counters alone.
Guardrail: error-as-empty count = zero in forced failure matrix; use existing route branches `:1336-1366` as inspection anchor.
Operational acceptance: all recovery GWT cases pass at 375 and >=1024; no fabricated production engagement target.

## 16. Risks (likelihood × impact, mitigation)
| Risk | Likelihood × impact | Mitigation |
|---|---|---|
| Page-local zero/count sold as global truth | High × High | Same-scope complete aggregate or explicit incompleteness; late-page fixture |
| Recovery bypasses private inventory | Medium × Critical | Caller-scoped reads/counts and anonymous denied controls |
| Old DONE claims suppress new findings | High × High | Evidence age, source lineage and independent current probe |
| Hidden commercial-policy expansion | Medium × High | Owner gate on fee/no-show/T-60/recurrence decisions |
| Shared RTL defect masks route acceptance | High × High | First HTML plus hydrated browser; cross-area blocker |

## 17. Open questions / owner decisions (only genuinely open; cite contradiction IDs)
Should recurrence generate occurrences or remain descriptive (L036)? Not decided by this PRD.
Which approved organizer/fixture and exported auth state will enable signed-in host proof (ORL I3, L094, R9)?
What is the exact T-60 offer expiry/acceptance policy (L120), with message-only escalation already retained?
Does complete beyond-radius counting require a sanctioned read RPC? Approve its exact privacy/performance design before any migration.
C14 concerns shared RTL proof, not permission to fix i18n in the Sessions implementation phase; C18 taxonomy changes never close a frozen row.
No new no-show fee, refund cutoff, auto-release, calling or XP choice is selected here; unresolved commercial choices remain gated.

## 18. Ledger traceability (every ledger row for this area → FR id or explicit non-goal/deferral with reason)
Frozen OL IDs below retain their original source/task lineage in `specs/020-release-journey-closure/open-ledger.json`; none is edited or reclassified by these documents.
| Owner / master / frozen source | Destination | Disposition and reason |
|---|---|---|
| ORL I3, R1 R9; REQ-SES-01 | SES-FR-05/08/11/12 | Verify create/host/share; blocked live is not code absence |
| REQ-SES-02/03/08 | SES-FR-05 | Lifecycle/lock/no direct insertion; preserve authority |
| REQ-SES-04 | SES-FR-06/10 | Existing atomic queue verified separately from T-60 follow-up |
| REQ-SES-05/06 | SES-FR-07 | Privacy and host-alone trust boundary |
| REQ-SES-07 | SES-FR-05/12 | CI/core gate source claim requires current evidence |
| ORL A1/A2/E1/E2; R12 | SES-FR-11 | Share current record, not stale referral context |
| ORL J1/J3; REQ-UUX-01..04; R6/R11 | SES-FR-13 | Contrast/mobile/back; only recovery changes approved now |
| ORL K1 | SES-FR-05/08 | App/MCP parity verification; broader user skills separately gated |
| OL L022 (004 T113) | SES-FR-12 | Verify delegate grant/revoke UI; failed reachability goes to 022 |
| OL L036 (004 T161) | SES-FR-09 | Owner chooses recurrence; do not discard historical ask |
| OL L045/L046 (004 S-X33/34) | SES-FR-13/02 | Verify content anchor/tab/filter return; repair next unless radius-local |
| OL L094 (006 S-G10); L137 (007 T074) | SES-FR-12 | CUJ-2 needs authorized fixture; no fake RSVP |
| OL L114/L115 (007 T025/T027) | SES-FR-06 | Host-not-participant and include-host count |
| OL L116/L117/L118 (007 T031/T032/T034) | SES-FR-08 | Persisted action, idempotency and record-backed chips |
| OL L119 (007 T038) | SES-FR-12 | Recap/Home reachability verification; repair next |
| OL L120/L121 (007 T039/T040) | SES-FR-10 | T-60 backfill/concurrency retained in gated 022 |
| OL L171 (012 T020) | SES-FR-05 | Owner join migration + live matrix; not applied here |
| OL L172 (012 T024) | SES-FR-07 | attended_at + verified XP; no XP policy rewrite |
| OL L030/L031/L032/L033/L034/L035 | SES-FR-13; PIP gates | Shared RTL/mobile/migration/reconciliation/release/reporting dependencies |
| PHD5-003; F-003; 021 FR-008 | SES-FR-01..04/13 | Radius implementation; dated hydration finding re-probed by owning lane |
Every other source-linked session finding discovered during verification remains in the next-scope queue with source, exact reproduction and owner gate; no “SOURCE_GAP 0 therefore close” rule exists.

## 19. Sources
All repository citations resolve beneath `D:/app/ilwirsports2/_codex_work/phase-c-0929/`; abbreviated types.ts references mean `src/integrations/supabase/types.ts`.
Writing standard: `specs/021-trust-admin-mcp-closure/research/_prd-pip-standard.md:9-118`; scope: same spec `spec.md:39,181,254-260`.
Owner evidence: `OWNER_REQUEST_LEDGER.md:18-30,54-55,85-108`; `evidence/store-first/OWNER_REQUIREMENTS_LEDGER.md:95-116,154-159`.
Research: `specs/021-trust-admin-mcp-closure/research/R1-user-evidence.md:148-193,641-683`; R2 `:40-123,490-525`.
Frozen lineage: `specs/020-release-journey-closure/open-ledger.json:1-5` plus named keys; historical classifications: `HANDOFF.md:98-111`.
[1] Playtomic open-match signup, as researched in R2: https://playerhelp.playtomic.com/hc/en-gb/articles/19832151055121-How-to-sign-up-for-an-Open-Match-Padel-Tennis
[2] Spond event features/payment/attendance, R2:55-64: https://help.spond.com/app/en/articles/129730-features-in-events ; https://help.spond.com/app/en/articles/129968-payment-for-events
[3] Pickleheads organizer features, R2:66-68: https://www.pickleheads.com/pro
[4] Reclub platform, R2:76: https://reclub.co/ ; https://reclub.co/platform/clubs
[5] Plei discovery/check-in, R2:70: https://www.plei.com/
[6] NN/g empty-state guidance, R2:80-83: https://www.nngroup.com/articles/empty-state-interface-design/
[7] Playtomic split-payment reference, not ILWIR policy: https://playerhelp.playtomic.com/hc/en-gb/articles/19832089052561-How-to-split-the-payment-of-a-reservation
[8] RTL design reference from R2:295-314: https://m3.material.io/foundations/layout/bidirectionality-rtl

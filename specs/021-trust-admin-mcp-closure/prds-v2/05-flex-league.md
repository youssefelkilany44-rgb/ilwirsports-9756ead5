# PRD 05 — Flex League (BRD + PRD)
Version 2.0 · 2026-10-17 · Status: partial · Owning specs: 001, 003, 004, 015, 016, 018, 020, 021 · Owner gates: two-device proof, fixtures, Honours policy, paid QA, migration/Publish
Live baseline: e9d1a328 (recorded by Spec 021, not freshly measured here) · Supersedes: _superseded-2026-10-16/prds/05-flex-league.md (not relied on without inspection)

## 0. TL;DR (5 lines max)
Flex joins a real player/pair to a season, arranges a match, independently verifies attendance, settles a result and shows recorded sporting progress.
Phase 021 work in this area is verification only; current implementation allowance in this remit is Sessions radius recovery, not a Flex rewrite.
Source contains entry, proposal, QR verification, report/confirm/dispute, staff recovery, auto-confirm and playoff surfaces; their existence is not current runtime acceptance.
Historical F-009/F-011, physical scan and Honours questions remain traceable; newer code/test evidence corrects stale descriptions without silently closing obligations.
No automatic fee, no-show, walkover, deadline, XP, playoff or data-cleanup policy is chosen; no production writes occur in this task.

## 1. Business context (BRD)
### 1.1 Problem statement
REQ-FLX-01..05 requires ladder formats, independent attendance, replay protection, two physical phones and organizer dispute handling (`evidence/store-first/OWNER_REQUIREMENTS_LEDGER.md:83-91`).
The historical “ratings audited” claim conflicts with F-009 reporting no confirmed results; R1 C4 preserves the contradiction instead of certifying recovery (`research/R1-user-evidence.md:254-279,669`).
A match state machine or a green source assertion cannot prove that the player saw a successful confirm, the database awarded once and the notification arrived.
### 1.2 Business objectives
O1: Each existing entry-to-settled-result step has exact positive/denied evidence or a named blocker, not a generic Flex DONE.
O2: Attendance/result/rating/official-honour claims remain independently attributable and duplicate-safe across player, staff and scheduled paths.
O3: Participants understand current status and next allowed action on 375px/desktop in seven locales without guessing who must act next.
### 1.3 Why now / unlocks / cost of not doing
Owner plans to invite players and has repeatedly requested league audit/test identities (ORL I1/I2; R1 R10).
Inviting players before confirming the result/reward loop risks repeating F-009: activity looks valid while the core outcome never settles.
Physical proof is retained as an owner-mandated acceptance gate, not dismissed because static SQL tests exist.
### 1.4 Constitutional constraints
I/IV distinguish source, deployed, database, browser, payment and delivery evidence; III/V preserve least privilege and honest read states (`.specify/memory/constitution.md:35-116`).
VI owner-gates production actions; XI prohibits scope expansion without a phase spec; XII freezes explicit identity/affiliation rather than inferring it.
XIII requires staff sensitive-action confirmation/reason/audit/notification impact and idempotent lifecycle; XIV/XV demand clear phone UI and honest reporting (`constitution.md:227-273`, same directory).
II protects authoritative monetary calculation; VII covers modest sports imagery; no benchmark may silently redefine sporting policy.

## 2. Users & jobs-to-be-done (personas table: persona | JTBD | pains | trust needs)
| Persona | JTBD | Pains | Trust needs |
|---|---|---|---|
| Guest explorer | Understand sport/format/season before entry | Confusing Team/Flex labels | Correct format, eligibility, fee and status |
| Singles participant | Arrange and confirm a valid result | Opponent delays, silent failure | Independent scan and attributable settlement |
| Doubles participant/partner | Represent correct side and pair | Duplicate/ambiguous players | Four unique players, correct pair attribution |
| Opponent reporter/receiver | Report or confirm/dispute fairly | Self-confirm ambiguity | Server-enforced role/state and score validity |
| Organizer | Resolve bounded competition issues | Missing tools or hidden authority | Existing authorized recovery, no raw DB edit required |
| ILWIR staff | Govern official results/voids/season close | Source-only assurance | Reasoned audited action and replay safety |
| QA/device operator | Prove physical scan and notification | Hardware/auth/fixture blockers | No simulated physical PASS or unapproved writes |

## 3. Current state (what is shipped, file:line; what live QA found; ledger status table)
| Item | Inspected evidence | Status / limit |
|---|---|---|
| Public entry | `src/routes/compete.tsx:35-67`; `src/routes/leagues.index.tsx:18-40` | Shared hubs; list cap50 not full inventory total |
| Flex detail | `src/routes/leagues.$leagueId.tsx:28,46-81`; `src/components/leagues/flex/FlexLeagueShell.tsx:43-57` | Actual Flex UI is selected within league detail |
| Join | `src/components/leagues/flex/FlexJoinSheet.tsx:12-22,42-100` | Division/conduct/payment plus actual HitPay imports; old header comment is not current absent-rail proof |
| Proposal | `src/components/leagues/flex/ProposeMatchTab.tsx:30-105` | Singles/doubles selection and server call exist |
| Match | `src/routes/flexmatch.$leagueId.$matchId.tsx:51-54,76-140` | Reads match/result/attendance; discarded read errors are a verification risk |
| Rotating scan | `src/routes/match.$matchId.verify.tsx:34-45,106-114`; `src/lib/flex-leagues.functions.ts:2119-2219` | Six-character code/RPC/refusal/review source present |
| Confirm | `src/lib/flex-leagues.functions.ts:1350-1398` | Calls confirm_flex_match_result, then separate match lifecycle write |
| Staff/organizer finalization | `src/lib/flex-leagues.functions.ts:945-1022,1483-1523` | Shared helper and explicit admin/super_admin fallback; real audit/atomicity must be proven |
| Auto-confirm | `src/lib/flex-leagues.functions.ts:1542-1564`; hook `src/routes/api/public/hooks/flex-auto-confirm.ts:9-18` | Existing >48h pending rule, not newly adopted policy |
| Physical two-phone | REQ-FLX-04; R1 `:258,286` | BLOCKED in dated evidence; not executed here |
| F-009/F-011/F-013/F-014 | R1 `:254-279` | Historical failure/fix claims; current closure UNVERIFIED |
| Honours idempotency | `src/test/honours-idempotency.test.ts:5-28,55-65` | Structural preconditions plus pointer to real SQL proof |
Important reconciliation: OL L039 described a 12-line string test at capture time; the current file explicitly disclaims runtime proof and references `supabase/verify/honours-idempotency.sql`.
Do not repeat the stale test length as a current defect; retain L039 until actual duplicate-award/metadata execution evidence exists.
`src/test/integration/flex-auto-confirm.integration.test.ts:5-29` is source-text inspection despite its folder/name; it does not execute scheduled settlement.
`src/test/flex-write-authority-postgres.test.ts:6-31,56-66` is a real disposable engine fixture but can SKIP without Docker and documents older token-era assumptions.
The frozen 204-row ledger has no intrinsic defect-free meaning; SOURCE_GAP 0 never proves current read errors, races or UI defects absent.

## 4. Competitive & best-practice benchmark (matrix vs 4–7 products + patterns to copy + anti-patterns) [cite]
Legend: present = documented by the cited R2 research; partial = conditional; unknown = no supported vendor claim.
| Capability | ILWIR source | Challengers Ranking | Playtomic | Pickleheads/DUPR | iTennisLadder |
|---|---|---|---|---|---|
| Challenge/arrangement | Proposal and journey model | Present [1] | Unknown here | Partial [3] | Present [4] |
| Report + opponent confirmation | Source present, runtime unverified | Present [1] | Present [2] | Validated submissions [3] | Self-entry [4] |
| Independent verification | Rotating scan source | Unknown | Conditional leveling [2] | Club/score verification [3] | Unknown |
| Dispute and retained history | Source present | Unknown | Documented [2] | Unknown | Unknown |
| Reliability explanation | Rating deviation field; UX unverified | Record/head-to-head [1] | Documented [2] | NR/scale guidance [3] | Unknown |
| Doubles/pair ladders | Source present | Present in R2 | Present [2] | Present [3] | Present [4] |
Copy visible next actor, explain pending/disputed/settled and immutable provenance; show pair composition before submission.
Competitor 48h challenge expiry/walkover, 0-0 dispute fallback and one-week entry window are research options, not ILWIR defaults.
ILWIR already has a >48h pending auto-confirm source path; verifying it is not permission to change its threshold or add QR-only eligibility.
Avoid deleting sporting history, unexplained rating swings, optimistic scan success and automatic forfeits borrowed from another product.
Research lineage: `research/R2-competitive-consumer.md:178-229`; no fresh competitor fetch or numerical market claim is made here.

## 5. Scope
### 5.1 In scope (v1 = spec 021 slice)
Verify existing entry/scan/result/staff/auto-confirm state boundaries and record any failed source/runtime probe.
Inspect current source and tests; read-only runtime work only where navigation cannot write analytics/read/provision state.
### 5.2 Next (v2, future spec)
Proposed `024-flex-result-and-operations-proof` retains current failed findings, device acceptance, notification closure, Honours choice, UX copy and verified policy surfaces.
This is a planning label, not an allocated/approved spec; implementation needs explicit owner scope and the full Spec Kit phase chain.
### 5.3 Non-goals
No new fees, discounts, penalties, auto-forfeit/no-show sanction, challenge expiry, rating formula, paid XP rule, playoff automation or production QA purge.
No invocation of cron settlement, payment, QR scan, report, confirm/dispute/void or recovery tools on production.
### 5.4 Parking lot
Head-to-head preview, matchmaking, reliability badges and improved score input remain source-linked candidates after reproducing need and choosing sporting rules.
Keep all embedded cross-area obligations L008/L172 and shared release/identity/notification blockers; they are not dropped because R1 buckets only two direct Flex rows.

## 6. Key features (feature list with one-paragraph behaviour each)
F1 Entry truth: discover sport/season/division/mode, review code of conduct and server-resolved total, then show pending/paid/placed correctly; clicking pay never means enrolled.
F2 Arrangement: select eligible unique players and correct sides, propose a time, receive accept/decline and preserve DM/match deep links; unavailable opponent returns a useful next action.
F3 Independent presence: issuer displays rotating code, opposing participant submits through record_flex_scan, server resolves replay/expiry/rate limit/review; old static token never becomes current proof.
F4 Result settlement: validate sets/winner, forbid reporter self-confirm, allow eligible opponent confirm/dispute and separate pending from settled; a success toast is not rating/XP/delivery proof.
F5 Staff recovery: existing void/force-confirm/dispute paths require legitimate authority and constitutional reason/confirmation/audit semantics; do not expose secrets or raw DB correction as product workflow.
F6 Progress/history: show recorded standings/rating/history/honours and season/playoff state without inventing awards or deciding the owner’s Honours-as-XP question.

## 7. User flows (numbered happy path + alternate + failure paths per flow; mermaid flowchart allowed)
1. Guest opens /compete or /leagues, chooses Flex league/season/mode/division, sees eligibility/fee and signs in only when action requires it.
1a. Alternate: free entry uses existing join authority; paid entry remains pending until server/provider settlement and placement.
1b. Failure: capacity full, missing eligible division, membership lookup failure or payment expiry has explicit recovery, not a false You're in badge.
2. Participant opens Propose Match, selects opponent/partners, reviews time/deuce format, submits once and receives correct match/coordination link.
2a. Alternate: opponent declines/unavailable; return to eligible opponents; no automatic walkover chosen.
2b. Failure: same user selected twice, inactive/cross-season player or anti-grind cap refuses before match creation.
3. Two physical participants open issuer/scanner on separate devices, submit live code, observe accepted/review/rejected decision and reread attendance.
3a. Alternate: location denied/poor accuracy enters explicit review if existing authority says so; never assumed attended.
3b. Failure: issuer self-scan, replay, wrong code, old UUID token or outsider is refused without awarding attendance/XP.
4. One side reports valid sets, eligible opposing actor confirms or disputes, settled state updates actual rating/standings/history.
4a. Alternate: stale pending result follows the existing >48h runner; verify current eligibility/side effects rather than invent a new rule.
4b. Failure: mismatched sets/winner, duplicate report, confirm/dispute race or failed lifecycle update is surfaced and retained as a finding.
5. Staff reads dispute/scan timeline, reviews evidence, confirms a reasoned authorized recovery, then independently verifies result/audit/notification effects.
5a. Alternate: already-final replay is no-op under authoritative idempotency; no duplicate award or fan-out.
5b. Failure: outsider/scoped wrong role cannot recover; no direct production SQL workaround under this task.

## 8. Screen-by-screen UX spec
All specified states/layouts below are acceptance requirements, not claims that every current screen satisfies them.
Shared S: loading skeleton/no false empty; authorized empty + next action; failed read + retry; restricted auth/role/eligibility; persisted success; offline stale/read-only with draft retention.
Shared A: targets >=44px, visible label names, keyboard tab and score input support, focus restoration, reduced motion, AA light/dark contrast and non-color-only match outcomes.
Shared L: en/ms/id/ar/ur/tr/fr; ar/ur first HTML matches hydration, mirrored directional navigation, logical margins, LTR-isolated scores/code/time/URLs; locale change preserves match/season identity.
All routes and embedded screens below inherit S/A/L and explicitly specialize their actor/empty/success meaning.
### /compete — `src/routes/compete.tsx:35-95`
Entry primary competition hub; primary Open relevant season/current match, secondary browse/create where permitted; 375px guidance then current activity and cards, desktop restrained grid.
States: S; no active season differs from failed read or no personal entry; success labels entrants as players or teams (Row definition `:82-84`), never ambiguous global counts.
Components: LeagueSeasonExplainer, CompeteGuide, CreateCompetitionDialog, CommunityComingSoonCard; no pretend creation capability for ordinary player.
Trust: published real inventory and correct Flex format; PHD5-002 duplicate h1 is verification/shared-lane follow-up, not local 021 implementation.
### /leagues — `src/routes/leagues.index.tsx:18-40,74-101`
Primary Open league, secondary All/Team/Flex and authorized create; 375px filter tabs then cards, desktop columns with consistent format label.
States: S; filtered-empty != no league data; cap50 means count is returned list scope, not exact total; source 36px min-h-9 tabs require target measurement.
Trust: no “not open yet” conclusion merely because category labels/data projection were unclear.
### /leagues/:leagueId (Flex branch) — `src/routes/leagues.$leagueId.tsx:28,46-81`; `src/components/leagues/flex/FlexLeagueShell.tsx:43-57,79-123`
Primary current stage action; secondary season/division and tabs; 375px title/format/status, next action, tab rail and body; desktop persistent context plus wider work area.
Tabs actually enumerated: Overview, Standings, Activity, Playoffs, My Matches, Propose Match, Players; no invented standalone /flex-league screen inventory.
States: S; season query/membership query failures are not empty seasons or proof player has not joined; current canJoin logic needs resolved-authority verification.
Trust: correct Singles/Doubles label and explicit season; no registration badge from unresolved or stale entry read.
### Overview and join sheet — same route; `FlexJoinSheet.tsx:42-100`
Primary Continue/confirm selected entry; secondary Close/change division/Independent club; mobile bottom sheet with review footer, desktop bounded dialog with clear fee summary.
Flow is Division -> Code of Conduct -> Pay/Confirm; imports include MemberFeeDiscount, CheckoutCommissionBreakdown, HitPayEmbed (`:12-22`).
States: S plus eligibility/full/pending/failed/expired/paid/placement; empty representable-club list legitimately permits Independent, failed club lookup cannot masquerade as a complete list.
Trust: platform league HitPay-only versus community optional receipt rail is existing source distinction, not this PRD’s new policy; disclose recipient and total before payment.
### Standings / scoring sheet — `src/components/leagues/flex/FlexLeagueShell.tsx:43-57`
Primary View recorded position/score explanation; secondary division/season/history; 375px meaningful compact table with local scroll and headers, desktop fuller columns.
States: S; no settled results != no registered players; unknown/read-failed rating is not an invented 1500 proof; success linked to actual history.
Trust: labelled rating versus Honours/XP, no silent summing choice; screen-reader labels explain rank movement without color-only arrows.
### Activity / players — same shell `:36-41,43-57`
Primary Open recorded activity/opponent, secondary filter/division; mobile chronological cards/player list, desktop restrained list/grid.
States: S; genuine no activity has explanatory next step; restricted profile/contact data stays hidden; actual public player projection is not permission to expose private phone.
Trust: no QA population sold as real community growth; cleanup needs owner-approved exact IDs.
### My Matches — same shell `:43-57`
Primary Open next match; secondary history/scan audit; mobile ordered status cards, desktop grouped list with explicit actor/action.
States: S plus proposed/accepted/reported/disputed/final/expired; empty has Propose action only if eligible; failed read never says no matches.
Trust: don't leave Join CTA visible while existing membership is merely loading; historical F-013 is rechecked, not assumed current.
### Propose Match — `src/components/leagues/flex/ProposeMatchTab.tsx:30-105`
Primary Propose reviewed match; secondary cancel/change opponent; mobile pickers then local time/deuce/review, desktop pairing and scheduling together.
States: S; no eligible opponent explains constraints; doubles requires both partners and four unique participants; server refusal retains choices and explicit reason.
Trust: anti-grind cap shows real refusal without inventing automatic rematch/forfeit; local datetime conversion `:94` is timezone test surface.
### Playoffs — `src/components/leagues/flex/FlexPlayoffs.tsx:45,62,119-133`
Primary View recorded qualification/bracket, secondary season/history; mobile round selector plus list alternative, desktop wider bracket.
States: S; projection/preview != official generated bracket; incomplete season explicitly pending; no new automatic playoff trigger or tie-break chosen.
Trust: existing source presence corrects blanket “absent playoffs” claims but never proves complete automatic progression.
### /flexmatch/:leagueId/:matchId — `src/routes/flexmatch.$leagueId.$matchId.tsx:51-54,76-180`
Primary current allowed Accept/Verify/Report/Confirm/Dispute; secondary message/back/audit; 375px opponent/pair header, status, evidence then one action card; desktop context plus work panel.
Components: StaffFlexMatchChip, HonoursCodeOfConductModal, PremiumCard, flex-set-score helpers, AvatarTier; full four-person sides for doubles.
States: S plus proposed/accepted/presence-review/reported/pending_confirm/disputed/confirmed/auto_confirmed/voided as returned; error must not become Match not found through discarded fan-out errors.
Copy: “Waiting for opponent confirmation” only for actual pending_confirm, “Needs review” not attended; success follows authoritative record, not return value alone.
Trust: no qr_token selected in current match detail; rotating code is short-lived capability, not public secret or analytics field.
### Match score entry — same route `:42-49,93-101`
Primary Report valid sets or Confirm opponent result; secondary Dispute with note/counter-score; mobile directly editable numeric fields with >=44px controls, desktop compact set grid.
States: S; empty score cannot submit; winner must follow valid sets; disabled actions explain why; failure retains authored sets and does not advance rank.
Trust: reporter cannot self-confirm; pair/actor membership checked server-side; no score-history deletion feature inferred from UI.
### /match/:matchId/verify — `src/routes/match.$matchId.verify.tsx:34-45,106-125`
Entry live code/legacy link; primary Verify presence, secondary help/back; mobile six-character entry and status, desktop bounded device guidance.
States: S plus invalid/consumed/rate-limited/self-scan/not-participant/legacy-upgrade/needs-review; permission denial not automatically failure or success outside server decision.
Trust: auto-submit effects must be audited before production navigation; never run scan under current no-write mandate; keep old UUID upgrade notice.
### /match/:matchId/scan-audit — `src/routes/match.$matchId.scan-audit.tsx:19-38,62-85`
Primary Inspect own scan result, secondary filter/sort/export/back; 375px status cards, desktop readable event list; filters enumerate actual outcomes, not just green/red.
States: S; missing user gated with return target; authorized zero audit rows is not proof no scan attempt occurred if backend failed; success limited to own allowed rows.
Trust: CSV columns created_at/outcome/side/id, no IP/precise geo/message body in participant export; do not broaden export silently.
### /leagues/:leagueId/console — `src/routes/leagues.$leagueId.console.tsx:28-59,99-117`
Shared organizer dependency with PRD06; primary Review selected dispute/current season task, secondary registrations/fixtures/earnings/back; mobile tabs/stacked records, desktop work list/detail.
States: S; no uid sign-in, organizer mismatch restricted, unresolved league must settle failed/not-found rather than permanent spinner; empty dispute list != auto-settle success.
Trust: current organizer_id/organizer_user_id UI guard needs comparison against server/official staff governance; don't auto-grant organizer access to all admin operations.
### /admin/flex-disputes — `src/routes/admin.flex-disputes.index.tsx:13-35,52-83`
Primary Open dispute timeline, secondary back/refresh; mobile overdue summary then list, desktop readable queue; status threshold/freshness distinct from actual scheduler proof.
States: S; failed status query must not present fallback 48h/none-recorded as verified current config; zero disputes needs successful authorized read.
Trust: global admin parent plus server authorization both tested; scoped wrong role remains denied; no cron invocation to populate metrics.
### /admin/flex-disputes/:matchId — `src/routes/admin.flex-disputes.$matchId.tsx:23-52,79-90`
Primary Review evidence/recovery with explicit reason and confirmation; secondary audit paging/back; mobile side A/B evidence then action, desktop side-by-side timeline.
States: S; stale/empty timeline does not justify default void/confirm; already-final recovery is no-op; success rereads result/audit and notification impact separately.
Trust: admin timeline may contain sensitive audit metadata; participant scan audit remains reduced; no production recovery button is clicked here.
### Shared creation and identity surfaces
`/leagues/new` and `/admin/leagues` are shared competition creation/admin screens specified in PRD06; Flex formats/season choice must remain correct and reachable from these actual routes.
`/sessions/:sessionId` linked venue/attendance is owned by PRD03; a link does not grant attendance or introduce host-only validation.
Profile Flex/history components are integration panels, not standalone Flex routes; verify existing `src/components/flex/FlexProfileSection.tsx` after owner-approved safe navigation.

## 9. Design preferences (luxury obsidian/gold/emerald tokens, typography, spacing, motion ≤200ms, imagery modesty)
Use semantic obsidian/gold/emerald tokens with status text and clear contrast, not rank color alone.
Keep each stage's one dominant action explicit; report and opponent confirm are different decisions, not simultaneous persuasive buttons.
Motion <=200ms; reduced-motion removes rank-up takeover/confetti while preserving textual rank/result feedback.
44px score controls, readable digits and keyboard input beat decorative compactness; always provide table/bracket list alternatives.
Sports imagery must cover knees; no generated real player proof, fake fixture count or celebration of unverified attendance.
Fee flows use inline summary and persistent state rather than pop-ups or automatic purchase retries.

## 10. Functional requirements
| ID (AREA-FR-nn) | Requirement (MUST/SHOULD) | Priority P0/P1/P2 | Source (ledger/finding) | Acceptance (Given/When/Then) | Release (021 / next) |
|---|---|---|---|---|---|
| FLX-FR-01 | MUST identify supported sport/mode/season and authoritative entry | P0 | REQ-FLX-01; ORL I1/I2 | Given a Flex singles/doubles season, When player reviews/joins approved fixture, Then format, eligibility, recipient, total and pending/paid/placed state agree with server | 021 verification; repair next |
| FLX-FR-02 | MUST verify QR independent presence and denied controls | P0 | REQ-FLX-02/03 | Given issuer/opponent/outsider and rotating code, When each submits, Then only eligible opposing ceremony can record presence, replay/self-scan refuses, review != attended | 021 verification; repair next |
| FLX-FR-03 | MUST retain actual two-phone gate | P0 | REQ-FLX-04 | Given two real phones and approved nonproduction match, When code is scanned/entered across devices, Then readback and UI agree; no hardware means BLOCKED, not PASS | next authorized device lane |
| FLX-FR-04 | MUST settle report/opponent confirm via canonical authority | P0 | F-009; C4; 016 FR-016-04 | Given valid pending result by A, When eligible opponent B confirms, Then result/rating/standings/history effects occur once and reporter self-confirm is refused | 021 verification; repair next |
| FLX-FR-05 | MUST preserve reasoned authorized dispute/staff recovery | P0 | REQ-FLX-05; 018 FR-018-11 | Given disputed result and eligible organizer/staff, When recovery is explicitly confirmed, Then valid final state/reason/audit persists and outsider is denied | 021 verification; repair next |
| FLX-FR-06 | MUST verify existing auto-confirm boundary without policy change | P0 | D-011 auto-confirm evidence; existing runner | Given pending older/equal/newer than 48h, When disposable runner executes, Then only existing eligible older case settles; replay/dispute race cannot duplicate award | 021 verification; repair next |
| FLX-FR-07 | MUST verify Honours duplicate key and metadata behavior | P0 | OL L039; L172 | Given same result/user/reason/ref twice, When award is exercised in disposable transaction, Then one original award survives with match/result/actor provenance | 021 verification; live writes blocked |
| FLX-FR-08 | MUST reserve Honours-as-XP definition to owner | P0 | OL L054; S-Z01 | Given options a/b/c, When total display/read filter is proposed, Then owner choice is recorded before any XP sum/exclusion or reward policy changes | next, owner-gated |
| FLX-FR-09 | MUST preserve unique doubles identity and explicit affiliation | P0 | REQ-FLX-01/03; Constitution XII | Given four players, When proposal/scan/result crosses surfaces, Then each player stays on correct side and Independent/approved affiliation is not inferred from host club | 021 verification; repair next |
| FLX-FR-10 | MUST verify notification and deep-link outcomes separately | P1 | F-011; ORL I1; R10 | Given settled/proposed fixture, When delivery is observed in authorized lane, Then intended recipient opens actual match; queued/inbox row alone is not delivered-device proof | 021 read verification; send proof next |
| FLX-FR-11 | MUST distinguish failed reads and all sporting states | P0 | F-013; PHD5-003; Constitution V | Given one fan-out query fails, When match/shell settles, Then failed/restricted is not No match/No season; ar/ur first render and hydration are checked | 021 verification; repair next |
| FLX-FR-12 | MUST retain anti-grind/rating/score rule verification | P1 | F-014; ORL I1 | Given repeated pair and invalid set/winner, When proposal/report is attempted, Then existing authoritative cap and validity rules apply, with owner decision before any new cap/forfeit | 021 verification; policy next |
| FLX-FR-13 | MUST keep official season/playoff history idempotent | P1 | ORL I1/I2; L006/L008 | Given completed/incomplete season, When approved closure is replayed in disposable state, Then existing rule generates at most one outcome; no automatic new policy selected | 021 verification; automation next |
| FLX-FR-14 | MUST gate public QA cleanup by exact identity | P1 | R1 D05:136; ORL I2; R13 | Given historical QA-player report, When cleanup is proposed, Then exact IDs/history/FKs are owner-reviewed and no blanket participant deletion occurs | next, owner-only |

## 11. Non-functional requirements (security/RLS/column grants, privacy/PDPA, performance, SSR, i18n, a11y, observability, idempotency)
QR/code verification, timestamp write, single consume and rate limit belong to database authority; direct client scan-column writes remain forbidden.
No raw token, code, IP or precise geolocation in public response/analytics; staff audit access must remain scoped and participant exports reduced.
Result/rating/XP/history must have explicit transaction/idempotency evidence; shared JS helper names alone do not imply one atomic transaction.
Target p75 LCP <=2.5s and interaction feedback <=200ms; these are acceptance targets, not measured current statistics.
Do not poll forever on invalid/no-access match; cancel subscriptions on unmount, avoid duplicate notification reads/writes after identity change.
WCAG 2.2 AA in seven locales includes score edits, rate-limit countdown text, accessible brackets, focus after modal and reduced-motion safe rank changes.
SSR must be deterministic; PHD5-003 remains integration blocker until request-level HTML and hydration agree, not just html dir.
Maintain existing money authority; front-end helper mirrors server total but cannot create payment/entry success or silently normalize rounding policy.

## 12. Data & technical design (tables/columns, RPCs, server fns, MCP tools, events; what changes)
`flex_matches` has side/partner IDs, season/division/session IDs, scheduled_at, scanned_at columns and status (`src/integrations/supabase/types.ts:3013-3031`).
`flex_match_results` has reported/confirmed actors/times, sets/winner, counter-score, dispute note and status (`types.ts:2846-2865`, same file).
`flex_players` has user/season/division, rating/deviation, club and representation_status (`types.ts:3123-3136`).
`flex_match_attendance`, `flex_rating_history`, `flex_standings`, `honours_ledger` exist in types at `:2806,3204,3338,3790`; types presence does not certify live grants/triggers.
`confirmFlexResult` calls confirm_flex_match_result then updates parent match separately (`src/lib/flex-leagues.functions.ts:1377-1386`); verify failure/replay across both rows.
`finalizeFlexMatchResult` validates score and handles final replay before result/parent update (`:945-1009`); staff/organizer parity needs actual audit/reason proof.
`record_flex_scan`, `get_flex_scan_code`, `report_flex_scan_geo` are existing RPC authority (`flex-leagues.functions.ts:2175,2304,2331`).
Existing notifications use event flex_match_confirmed/disputed and dedupe keys (`:1389-1396,1467-1474`); event intent is not delivery proof.
`flex-journey.ts:19-81,89-151` is a pure transition model, not evidence every event has reachable UI, server enforcement or scheduled worker.
MCP shared `competition-staff-action.ts` and `admin-season-close-readiness.ts` are cross-area verification surfaces; no new Flex tools implied.
021 changes: none to app, SQL, policies, thresholds, fees, identity, data or scheduled jobs.
Future repairs require source-linked failed acceptance and separate approval; do not claim broad absent implementations without two-variant controls.

## 13. Edge cases & alternative scenarios
1. Same player selected as own partner/opponent: require unique participants, no self-match/repeated side.
2. Doubles partner scans from same side: only server-approved ceremony counts; issuer self-scan remains refused.
3. Two scans overlap: row-locked decision must reflect written state, not stale client flags; only actual readback proves attendance.
4. Wrong/expired/consumed code: explicit error/retry; no success animation or leaking current code.
5. Old UUID token URL: show upgrade notice, never silently accept retired static-token semantics.
6. Geo denied/poor accuracy: preserve explicit needs-review decision and do not invent on-site presence.
7. Report winner contradicts sets/deuce: server rejects, retains authored score for correction.
8. Reporter tries self-confirm or self-dispute: rejected by current server authority.
9. Confirm/dispute/cron race: single authoritative outcome, no double rating/award or lost dispute.
10. Exactly 48h pending: existing .lt cutoff means boundary not included; clock/timezone fixture verifies UTC instant.
11. Result settles but parent match write fails: surface inconsistent state for controlled recovery, no hidden repeated award.
12. Match read succeeds while attendance/results read fails: failed section, not no attendance/result.
13. Membership query still resolving: don't show duplicate Join/no-entry as confident truth.
14. Payment popup closes, webhook delayed or replayed: pending remains honest; activation only server-authoritative once.
15. Proposal near Malaysia midnight or browser in another zone: chosen intended instant and displayed zone agree; no automatic schedule shift.
16. Role/club affiliation changes mid-season: honor explicit approval/freeze rules and current mutation authorization.
17. Deleted player/profile: historical result stays attributable without exposing private data or inventing a replacement.
18. Notification insertion succeeds but device fails: sporting settlement stays valid; delivery separately failed/unverified.
19. Public QA players remain: record exact owner cleanup candidate, never erase sporting history to improve metrics.
20. Season incomplete/playoff unavailable: no fake bracket, winner or automatic walkover from state-machine event alone.

## 14. Dependencies (other areas/PRDs, owner gates, external providers)
Auth/Profile owns per-request locale, restored actor and platform membership resolution; Pro device/entitlement case remains BLOCKED without an account.
Clubs owns approved affiliation/community identity; organizing club is not automatically represented club.
Sessions owns linked venue session/attendance trust; QR proof cannot be replaced by host-only session marking.
Team/Tournaments owns shared console/official lifecycle; avoid duplicated authority helpers or cross-product copy.
Payments owns sandbox provider/webhook proof, server fee/discount amount and idempotency; no LIVE credentials or purchases here.
Notifications owns F-011 queue/delivery/device proof; owner controls physical devices, fixtures, production writes, migrations and Publish.

## 15. Metrics (North Star, inputs, guardrails; each with source table/event exists file:line or missing)
North Star: independently verified, correctly settled competitive matches; derive from match/result/attendance records, not proposed match count (`types.ts:2806,2846,3013`).
Input: pending-to-confirmed result age and orphan lifecycle mismatch; reported_at/status/confirmed_at exist (`types.ts:2848-2862`).
Input: eligible active players and pair completeness from flex_players/status/season, not QA population asserted as adoption (`types.ts:3123-3136`).
Guardrail: zero duplicate rating/award for stable result key, measured via disposable actual engine not source contains.
Guardrail: zero self-scan/replay/direct timestamp bypass; RPC/column denied controls.
Guardrail: unresolved/failed reads never show no match/no season or already enrolled without proof.
Notification event names exist in `flex-leagues.functions.ts:1395,1473`; actual delivered rate is UNVERIFIED, no dashboard/percentage invented.
UI task success and p75 performance need measured role/locale/viewport samples; no numeric product-growth target is manufactured.

## 16. Risks (likelihood × impact, mitigation)
| Risk | Likelihood × impact | Mitigation |
|---|---|---|
| Source-only confirm called fully live | High × Critical | Current player + DB + notification evidence separately |
| Discarded fan-out error becomes not-found | Medium × High | Force result/attendance failure independently |
| Cron/confirm/dispute race duplicates effects | Medium × Critical | Actual database concurrency and stable award key |
| Physical proof substituted by mock scan | High × High | Two-device gate stays BLOCKED until performed |
| Honours definition silently changed | Medium × High | OL L054 owner choice, explicit read/display lineage |
| Competitor forfeits imported as policy | Medium × High | Gated future rule spec; no automatic change |

## 17. Open questions / owner decisions (only genuinely open; cite contradiction IDs)
OL L054: choose a/b/c Honours relationship to XP/leaderboard/rewards; this PRD selects none.
C4: which identifiable deployed run proves F-009 after fix? Need player confirm plus actual effects, not old “audited” text.
Who provides approved physical devices/match/actor state for REQ-FLX-04, and authorizes necessary nonproduction writes?
F-011: where is independent delivered notification proof after dedupe/index correction? Inbox/queued record alone is insufficient.
C15 is reconciled at source as product-specific competition versus Store perks (`competition-pricing.ts:25-31`); owner may harmonize later, no harmonization now.
Which exact QA-player/history rows, if any, should be archived/removed under R13? No automatic purge.
Existing >48h auto-confirm rule is to verify, not change; any QR eligibility, challenge SLA, no-show/walkover or playoff trigger change requires owner sporting-policy choice.
C14 locale remains shared blocked acceptance; C18 taxonomy does not close L039/L054 or device gates.

## 18. Ledger traceability (every ledger row for this area → FR id or explicit non-goal/deferral with reason)
| Owner/master/frozen lineage | Destination | Disposition |
|---|---|---|
| REQ-FLX-01 | FLX-FR-01/09 | Verify ladder sport/mode/identity; source also supports pickleball, no silently narrowing contract |
| REQ-FLX-02/03 | FLX-FR-02 | Rotating-code/current database guard verification; physical evidence distinct |
| REQ-FLX-04 | FLX-FR-03 | Owner-mandated two real phones, BLOCKED not simulated |
| REQ-FLX-05 | FLX-FR-05 | Existing dispute console verified from both allowed and denied actor |
| ORL I1/I2; R10 | FLX-FR-01..14 | Audit and fixtures retained, no writes currently allowed |
| ORL F1/F3; REQ-PAY-01/02/04/06; REQ-PRC-04 | FLX-FR-01/10 | Sandbox and separate payment/delivery proof, LIVE NO-GO |
| ORL J1/J3; REQ-UUX-01..04; R6/R11 | FLX-FR-11 | 375px/desktop/accessibility/RTL/context checks |
| ORL K1 | FLX-FR-05/13 | Existing connector parity only; new user skills next scope |
| OL L039 (004 C4/T164) | FLX-FR-07 | Historical string-test finding corrected by current source; runtime duplicate/metadata proof still retained |
| OL L054 (004 S-Z01) | FLX-FR-08 | Owner chooses Honours meaning, no inferred closure |
| OL L008 (003 T003-034) | FLX-FR-01/03/10 | Sandbox replay/refund/quiet-hours remain separately authorized provider/device evidence |
| OL L172 (012 T024) | FLX-FR-02/07 | attended_at + verified XP; no policy change |
| OL L006/L032/L033 | FLX-FR-07/13; PIP gates | Migration/catalog/reconciliation owner evidence, never applied here |
| OL L030/L045/L046/L053 | FLX-FR-11; PIP gates | RTL/back-context/identifiable production parity; shared verification obligations |
| F-009 / R1 C4 | FLX-FR-04 | Current source and deployed result closure independent |
| F-011 / R1 C5 | FLX-FR-10 | Settlement does not prove notification delivery |
| F-013/F-014/D-006 | FLX-FR-11/12 | Pending/waiting/division/score/copy/anti-grind findings re-probed; repair next |
| R1 D05:136; R13 | FLX-FR-14 | Exact-ID cleanup owner-only; no blanket player deletion |
Every named frozen key retains original objective/source/line in `specs/020-release-journey-closure/open-ledger.json`; assigned destination does not assert completion.
Do not narrow this area to R1's two directly bucketed rows and lose embedded device, payment, migration or verified-XP obligations.

## 19. Sources
Root: `D:/app/ilwirsports2/_codex_work/phase-c-0929/`; abbreviated `types.ts` = `src/integrations/supabase/types.ts`; `research/` = Spec 021 research directory.
Writing standard `research/_prd-pip-standard.md:9-118`; current scope restricted by user and `specs/021-trust-admin-mcp-closure/spec.md:39,181`.
Owner `OWNER_REQUEST_LEDGER.md:61-63,85-95,101`; master `evidence/store-first/OWNER_REQUIREMENTS_LEDGER.md:83-91`.
R1 `research/R1-user-evidence.md:243-286,657,669-683`; R2 `research/R2-competitive-consumer.md:178-229`.
Frozen OL `specs/020-release-journey-closure/open-ledger.json:1-5` + named keys; current Honours test `src/test/honours-idempotency.test.ts:5-28,55-65`.
[1] Challengers Ranking, as researched in R2: https://challengersranking.com/
[2] Playtomic level/results guidance, R2:188-191: https://playerhelp.playtomic.com/hc/en-gb/articles/43310980754193-How-the-Playtomic-level-system-works ; https://playerhelp.playtomic.com/hc/en-gb/articles/19831850222609-How-to-edit-incorrect-match-results
[3] Pickleheads/DUPR, R2:193-195: https://www.pickleheads.com/pro ; https://www.dupr.com/
[4] iTennisLadder, R2:197: https://itennisladder.com/
[5] Empty-state design, R2:82: https://www.nngroup.com/articles/empty-state-interface-design/
[6] RTL reference, R2:295-314: https://m3.material.io/foundations/layout/bidirectionality-rtl

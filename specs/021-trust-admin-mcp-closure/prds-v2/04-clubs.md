# PRD 04 — Clubs (BRD + PRD)
Version 2.0 · 2026-10-17 · Status: partial · Owning specs: 001, 002, 004, 008, club-page-rebuild, 016, 020, 021 · Owner gates: classification, exact cleanup IDs, migrations, feature flag, Publish
Live baseline: e9d1a328 (recorded, not re-measured here) · Supersedes: _superseded-2026-10-16/prds/04-clubs.md (historical, not used as proof)

## 0. TL;DR (5 lines max)
Clubs must make community membership, public directory hubs, activity and authority understandable without a maze or false official identity.
Phase 021 contains verification only for Clubs in this remit; its only implementation allowance is Sessions radius recovery.
The source already has Mine/Explore/Hubs, owner-record authority, section-state models, management, announcements and chat; do not propose rebuilding them as absent.
ORL B1–B7, REQ-CLB-01..03 and the frozen OL obligations remain independently traceable, including unresolved cleanup/count/status contradictions.
Redesign, crop, verification workflow and repairs require a separately approved follow-up; no production mutation or fee-policy choice is authorized.

## 1. Business context (BRD)
### 1.1 Problem statement
ORL calls Clubs the owner's number-one complaint and asks for clarity, real logic and distinct SEO presentation (`OWNER_REQUEST_LEDGER.md:21-30`).
Historical totals disagree: 64 international pages in B3, roughly 113 in the later sweep, 113 in REQ-CLB-03; these are dated claims, not a present inventory count.
The actual directory renders three segments, while listClubs is authenticated and bounded; a guest 200 does not prove a functioning directory query (`src/routes/_tabs.clubs.tsx:34-59,94-124`; `src/lib/clubs.functions.ts:550-599`).
The task is to define a verifiable product contract, not assume all existing implementations have met it.
### 1.2 Business objectives
O1: Every inspected club is clearly community or directory; no directory seed masquerades as a real owner-led or verified organization.
O2: Authorized owners/members reach their next action without losing authority, selected context or truthful read state.
O3: All B-series, REQ-CLB and relevant frozen obligations have an evidence or gated-next disposition; zero owner requests disappear.
### 1.3 Why now / unlocks / cost of not doing
R1 repeat R4 records repeated cleanup/redesign asks; merely restating “DONE” will not solve the trust problem (`research/R1-user-evidence.md:197-239,651`).
Clear affiliation and club authority underpin connected Sessions, Teams and competitions; false directory ownership corrupts that identity chain.
### 1.4 Constitutional constraints
I/IV require source/live separation; III/V require least privilege and no failed-read-as-empty behavior (`.specify/memory/constitution.md:35-116`).
VI gates production actions; VIII resolves authority from clubs.owner_id with explicit indeterminate state; IX preserves creation reachability (`constitution.md:118-171`, same directory).
X distinguishes free clubs, paid club membership and ILWIR entitlement; XII prohibits inferred team affiliation; XIII protects official honour authority.
VII/XIV/XV govern modest imagery, mobile clarity and honest completion; no invented membership count, venue or honours.

## 2. Users & jobs-to-be-done (personas table: persona | JTBD | pains | trust needs)
| Persona | JTBD | Pains | Trust needs |
|---|---|---|---|
| Public visitor | Understand a club or directory hub | Official-looking seed pages | Explicit “Directory hub” and verified facts |
| Signed-in explorer | Find a member-led community | Joined-only discovery and confusing categories | Stable filters, real community label |
| Club member | Find next session, announcements and chat | Navigation maze, lost tabs | Membership-specific next action and private roster |
| Club owner | Manage club and welcome members | Missing join row causes lost authority | clubs.owner_id is authoritative |
| Club admin/moderator | Exercise delegated rights only | Ambiguous “captain” vocabulary | Clear permission and denied control |
| Staff reviewer | Classify, verify, investigate | Featured mistaken for verified | Audited, reasoned staff authority |
| Team captain | Represent an approved club | Organizer inferred as affiliation | Explicit independent/claimed/approved state |

## 3. Current state (what is shipped, file:line; what live QA found; ledger status table)
| Item | Current inspected source / dated finding | Status |
|---|---|---|
| Directory shell | Mine/Explore/Hubs, search/filter data and ClubCard `src/routes/_tabs.clubs.tsx:65-136,154-185` | Source present; live flag/read behavior UNVERIFIED |
| Feature gate | FeatureGate clubs wraps directory/create `src/routes/_tabs.clubs.tsx:47-59`; `clubs.new.tsx:29-35` | Historical flag OFF is not fresh configuration proof |
| Public landing | `src/routes/club.$clubId.tsx:16-68` and localized variant | Source present, thin-content noindex exists |
| In-app detail | Auth gate, seven tabs `src/routes/clubs.$clubId.tsx:59-74,150-158` | Source present; signed-in proof not supplied |
| Authority | `src/lib/club-authority.ts:50-81` | Owner/community gate + indeterminate implemented in source |
| Section states | `src/lib/club-sections.ts:23-44,63-91` | loading/ready/empty/unavailable with reasons |
| Fee plans | `src/lib/club-fees.functions.ts:1-12,54-82` | Optional club plans exist; not forced platform membership |
| Chat | `src/routes/clubs_.$clubId.chat.tsx:25-49`; `src/lib/club-chat.functions.ts:53-76` | Source present; channel provisioning may write |
| ORL B1/B2 | Owner-only production cleanup `OWNER_REQUEST_LEDGER.md:25-26,197-199` | OWNER, no deletes performed |
| ORL B3/B7 vs REQ-CLB-03 | R1 C9/C10 `research/R1-user-evidence.md:224-227,674-675` | Count/status and duplicate B6 need reconciliation |
| Guest club QA | R1 `:219-222` reports guest 200/no overflow and club soft-404 | Dated, not complete current CUJ-5 proof |
`listClubs` limits directory to 200/community to 60 and has a 42703 legacy fallback (`src/lib/clubs.functions.ts:589-620`).
Do not call displayed rows “all clubs” at the cap or treat the fallback as proof classification is applied live.
`getClubPublicPreview` drops the query error while checking row presence (`clubs.functions.ts:40-48`): inspect the failure path, do not equate a null preview with true deletion.
Room `if (isLoading || !data)` branch can continue showing a spinner without a data value (`src/routes/clubs_.$clubId.room.tsx:28-39`); this is a source risk to verify, not an authorized 021 repair.
Frozen ledger SOURCE_GAP 0 was a dated classification, not a promise that these surfaces are defect-free (`HANDOFF.md:98-111`).

## 4. Competitive & best-practice benchmark (matrix vs 4–7 products + patterns to copy + anti-patterns) [cite]
Legend: present = documented in cited R2 research; unknown = no current claim. Comparison does not imply an installed integration.
| Capability | ILWIR inspected | Spond | WhatsApp Communities | Discord | Reclub |
|---|---|---|---|---|---|
| Description/community entry | Source present | Present [1] | Present [2] | Present [3] | Present [4] |
| Granular administrator powers | Owner/admin model, verify enforcement | Documented [1] | Admin controls [2] | Role onboarding [3] | Unknown |
| Announcements distinct from chat | Separate routes/components | Posts/messages [1] | Announcements [2] | Channels [3] | Unknown |
| Member-controlled contact visibility | UNVERIFIED | Documented [1] | Unknown | Unknown | Unknown |
| Moderation | Message actions/source present | Documented [1] | Documented admin controls [2] | Unknown here | Unknown |
| Discovery by community/city | Source present, bounded | Partial public discover | Unknown | Unknown | Present [4] |
Copy clear announcement/chat separation and least-privilege role explanation, not the assumption users want seven default Discord channels.
Phone-visibility preferences and safeguarding are research candidates; no unverified feature is called shipped.
Do not adopt R2's example “>=1 hosted session in 30 days” featuring threshold without owner approval.
Avoid official-looking seed badges, hidden creation doors, contact exposure and stale count social proof.
ORL B5 names Sportall; R2 contains no verified Sportall walkthrough, so that requested comparison is explicitly retained for gated follow-up, not falsely completed.
Research source: `research/R2-competitive-consumer.md:127-174`; benchmark evidence is dated 2026-10-17 research, not a fresh web check by this author.

## 5. Scope
### 5.1 In scope (v1 = spec 021 slice)
Read-only verification of source, roles, states, classification, reachability and current owner evidence.
Document new defects with exact reproduction and lineage; do not change Clubs code, migrations, flags or data in 021 under this assignment.
### 5.2 Next (v2, future spec)
Proposed `023-clubs-trust-and-operations` retains B4 redesign, B5 Sportall research, B6 deep I/O, crop/retention, verified badge and failed live probes.
This is a proposed identifier, not an allocated approved spec; implement only after specify/clarify/plan/tasks/analyze and owner scope approval.
### 5.3 Non-goals
No blanket delete of “72”, automatic club fee, new platform upsell, self-verification, global role expansion, unrequested moderation policy or forced paid hub.
No production chat opening if auto-provisioning, joins, read cursors or analytics would write.
### 5.4 Parking lot
Guardian controls, configurable phone visibility, role presets, activity-based featuring and custom onboarding need explicit product/privacy decisions and retained research lineage.
Do not remove directory pages simply because they are not joinable communities; B3 explicitly asks to keep them.

## 6. Key features (feature list with one-paragraph behaviour each)
F1 Explain the directory: Mine answers membership, Explore answers member-led community discovery, Hubs answers public directory context; unknown classification must not be guessed into community.
F2 Resolve authority once: community clubs use the owning record plus membership enrichment; unresolved reads show indeterminate rather than a false Join or Manage control.
F3 Separate actions and read states: sessions, crew, competitions, rankings, announcements, chat/history/about have a consistent order and truthful empty/restricted/failed meaning.
F4 Membership truth: clubs remain free by default; explicit club-paid products require a real payable entity, recipient and functioning rail, distinct from platform entitlement.
F5 Staff trust: verification and official honours require authoritative records/audit, whereas featuring and club-authored stories are not verification.
F6 Safe operations: management, join requests, moderation and media changes preserve role checks, identity and server readback rather than a success toast alone.

## 7. User flows (numbered happy path + alternate + failure paths per flow; mermaid flowchart allowed)
1. Visitor opens public club/locale landing, reads verified description and classification, chooses Open club, resolves sign-in, reaches the intended club.
1a. Alternate: directory hub stays clearly non-official and cannot sell a club membership solely because seeded plan rows exist.
1b. Failure: timeout/query error is unavailable; do not claim missing club or redirect indefinitely as a truthful 404.
2. Explorer opens Clubs, selects Mine/Explore/Hubs and filters, opens card, returns to the same content/tab/filter context.
2a. Alternate: authorized empty Mine gives Discover/Found action; a flag-disabled surface explains availability without flashing an enabled first paint.
2b. Failure: list read failure renders retry; silent RLS restriction is not “0 clubs”.
3. Owner opens community club, resolves owner_id even without member enrichment, manages settings/roster/join requests, confirms one action and rereads persisted result.
3a. Alternate: member sees activity and participation actions but not ownership or staff verification controls.
3b. Failure: revoked authority or unresolved membership suppresses writes and preserves form text.
4. Member enters announcements/chat, sees permitted history, sends or reports only after explicit action and current server authorization.
4a. Alternate: chat disabled is distinct from missing schema; notices remain readable without inventing a conversation.
4b. Failure: offline/auth lapse retains typed text and never claims message delivery, moderation success or paid activation.
5. Captain starts team wizard within club, chooses an eligible season, explicitly claims affiliation, reviews roster and registers through shared league authority.
5a. Alternate: Independent is valid; organizing club is not automatically the team's represented club.
5b. Failure: no open season or failed roster authority blocks registration, not an orphan season-less team.

## 8. Screen-by-screen UX spec
All screen rows below are required behavior, not an assertion that every state is already implemented.
Shared state S: loading = layout skeleton/no false zero; empty = authorized absence plus next action; error = plain words/retry; restricted = resolved role/auth/feature reason; success = persisted readback; offline = stale read-only banner and retained drafts.
Shared accessibility A: targets >=44px, visible-text names, semantic headings/tabs, keyboard traversal and focus return, reduced-motion alternative, AA contrast in light/dark, no color-only authority or payment cues.
Shared locale L: en/ms/id/ar/ur/tr/fr; ar/ur server dir and text consistency; logical inline spacing; isolate URLs, numbers, money and score digits LTR; no flags for languages.
Every screen explicitly inherits S/A/L; route-specific empty/restricted/success details follow.
### /clubs — `src/routes/_tabs.clubs.tsx:34-59,65-136,154-185`
Purpose: discover or return to clubs; entry Home/tab/deep link; primary Open club; empty primary Discover/Found where permitted; secondary filters/search/segments.
375px: title, Mine/Explore/Hubs segment, search, sport/city filters, cards and safe-area FAB; desktop >=1024: bounded multicolumn cards with filter controls above.
Components: ClubCard, ClubCardSkeleton, ErrorState, AuthLapseEmpty, MembershipInlineBanner; existing paths imported at `:14-23`.
States: S; guest Mine should not query private membership; failed list is not an empty segment; flag-disabled != genuine zero; success states classification and returned-list scope.
Copy: “Community club” versus “Directory hub”; avoid “official” unless independent verification exists; exact total not assumed from capped result length.
Trust: state whose clubs are listed, preserve filters, do not rank unknown activity as verified popularity.
### /club/:clubId — `src/routes/club.$clubId.tsx:16-70`
Public crawlable slug landing using PublicClubPage; primary Open club, secondary browse; 375px crest/title/facts/activity, desktop restrained hero with facts grid.
States: S; not-public/no-data redirect is current source behavior, not evidence of absence; thin content has noindex at `:52-65`; success uses real facts only.
Trust: directory disclosure applies to About, membership and metadata too; never falsely imply representation by the named organization.
### /:locale/club/:slug — `src/routes/$locale.club.$slug.tsx:18-58`
Localized public variant; primary Open intended club; same S/A/layout as public landing, invalid locale notFound; language-neutral entity names remain unchanged.
Trust: locale-aware canonical/hreflang and actual summary facts; language switch cannot change club identity or reset the membership target.
### /clubs/:clubId — `src/routes/clubs.$clubId.tsx:59-74,150-175`
In-app club detail; entry card/public landing; primary current membership/participation action, secondary Share/Manage/section navigation; preserve Overview/Crew/Sessions/Competitions/Rankings/Announcements/About.
375px: ClubHeader, immediate action, next activity, action-tier sections then detail; desktop summary plus section work area with no hidden owner creation door.
Components: ClubActionTiersView, NextSession, Competitions, Announcements, Roster, Rankings, ClubFeeJoinSheet, ClubChatSection, ClubHistorySection, ClubAboutMembershipSection (`:23-34`).
States: S plus section unavailable reasons unshipped/failed/restricted; authority indeterminate hides both fake join and confident manage; success reads membership/request truth.
Copy: “Could not load this section” differs from “No sessions yet”; do not present failed member enrichment as visitor authority.
Trust: owning record, truthful count/roster visibility, explicit independent affiliation, official honours separated from stories.
### Detail section: Crew/Rankings — same route and `src/lib/club-sections.ts:35-44`
Primary member list/ranking detail only when readable; secondary Request/join; mobile count and permitted leader preview then list, desktop readable table/cards.
States: S; silent RLS empty with trustEmpty false is restricted, not “No members”; display rankings only from recorded permitted scores, never seed social proof.
### Detail section: About/membership — `src/routes/clubs.$clubId.tsx:31-34`; `src/lib/club-fees.functions.ts:1-12`
Primary Join free unless explicit eligible club-paid product/rail exists; secondary read recipient/cancellation details; mobile stacked disclosure, desktop inline summary.
States: S; directory hub never gets paid door from stray plans; pending/active/expired/rejected are server states, not a platform tier badge.
Trust: club organizer recipient distinct from ILWIR platform membership; no new fee/discount policy chosen.
### /clubs/new — `src/routes/clubs.new.tsx:29-63`
Entry Found club; primary Continue/Create after review, secondary Back/resume; 375px WizardShell steps with sticky action, desktop centered editor/review.
Components: createClubWizardSteps, club-wizard.schema, useWizardDraft; source tier guard is not a forced member paywall.
States: S; failed draft resume is explicit; empty name/media fields have guidance; restricted auth/tier limit/flag; success links persisted community club.
Trust: name/slug conflict must be server-authoritative; media preview is not proof upload completed.
### /clubs/:clubId/manage — `src/routes/clubs_.$clubId.manage.tsx:20-64`
Entry authorized Manage; primary Save/review active tab; secondary Back, roles, transfer and danger zone; 375px tabs + stacked rows/sheets, desktop list/detail.
Components: ClubJoinRequests, ClubMemberRow, MembershipRow, EarningsTab, AlertDialog; distinguish owner, club admin and platform staff.
States: S; empty requests/paid plans retain permitted actions; restricted reads suppress danger actions; success rereads role/policy/membership, not just toast.
Trust: confirmation for transfer/delete, reason/audit where required; no destructive action or plan activation performed in this task.
### /clubs/:clubId/announcements/new — `src/routes/clubs_.$clubId.announcements.new.tsx:11-14,42-73`
Entry announcements/create; primary Publish announcement, secondary Cancel/Back; mobile title/body/pin/review, desktop bounded composer.
States: S; empty required content blocks submit; non-owner/admin gets denied state; successful post preserves target club; failed post keeps authored text.
Trust: source uses owner/admin authority but UI copy says captains/vice-captains; verify terminology instead of inferring Team captain powers.
### /clubs/:clubId/room — `src/routes/clubs_.$clubId.room.tsx:17-63`
Member room with banner, pinned notice, rankings/chat context; primary Open chat/current participation, secondary Back; mobile stacked context, desktop bounded room layout.
States: S required; current loading-or-no-data spinner is a finite-settle verification target; chat unavailable reason must not be buried as “no messages”.
Trust: role and section-state model come from getClubDetail, not local badge styling.
### /clubs/:clubId/chat — `src/routes/clubs_.$clubId.chat.tsx:25-49,70-77`
Primary Send, secondary reply/report/moderation/back; mobile keyboard-safe composer and chronological bubbles; desktop bounded thread with readable line length.
Components: ChatMessageComposer, ChatMessageActions, ChatModerationModal, PlayerAvatar; channel schema/disabled/error states are different.
States: S plus muted, blocked, deleted-message placeholder and disabled channel; unauthorized user cannot infer message count/body; failed send retains draft.
Trust: opening chat may auto-provision channel according to `src/lib/club-chat.functions.ts:40-76`; not safe production read-only navigation until audited.
### /clubs/:clubId/teams/new — `src/routes/clubs_.$clubId.teams.new.tsx:28-48,71-75`
Cross-owned with PRD 06; primary Register selected season/team, secondary Back/save draft; 375px season-first wizard, desktop roster/review context.
States: S; no eligible season is explicit, no orphan team fallback; restricted club authority/roster; success preserves actual team/season identity.
Trust: registerForLeagueSeason is shared authority; affiliation must be explicit and not derived from competition organizer.
### /admin/clubs — `src/routes/admin.clubs.tsx:9-47`
Operational dependency; primary Inspect classification record, secondary search/refresh, proposed reclassify only with confirmation; mobile readable cards/table scroll region, desktop audit table.
States: S; list cap100 at `:29` not exact total; success must reread classification/audit; ordinary members/scoped staff cannot get global admin authority from club membership.
Trust: no classification mutation, legacy delete or feature toggle is performed during verification.
### /admin/debug-clubs — `src/routes/_authenticated/admin.debug-clubs.tsx:7-28,32-59`
Diagnostic dependency; primary Inspect authorized user UUID, secondary Back; mobile stacked form/result, desktop max-width list; input label must be visible, not placeholder-only.
States: S; query enabled only after submit, empty authorized memberships explicit; error sanitized, restricted non-admin; success does not expose hidden contact fields.
### Public indexing endpoints
`sitemap-clubs[.]xml.ts` is an indexing endpoint, not an interactive screen; inspect alongside public landing/metadata and require directory disclosure/no thin-page invention.
Backend/data endpoints and diagnostic support routes inherit privacy/authorization requirements but are not counted as additional customer screens.

## 9. Design preferences (luxury obsidian/gold/emerald tokens, typography, spacing, motion ≤200ms, imagery modesty)
Use semantic obsidian/gold/emerald tokens, not a visual redesign invented from an old screenshot; B4 still requires current owner acceptance.
One main action per view; separate membership participation from administrative danger actions with progressive disclosure.
44px controls and legible mixed-script type override condensed all-caps luxury styling; preserve 200% zoom and long translations.
Motion <=200ms; reduced-motion removes decorative glow travel/celebrations; no urgency animation around membership money.
Crest/banner cropping must let the owner preview framing without distorting identity; future visuals cover knees under Constitution VII.
Light-mode labels, dividers and disabled states must meet AA; a dark screenshot is not a contrast certificate.

## 10. Functional requirements
| ID (AREA-FR-nn) | Requirement (MUST/SHOULD) | Priority P0/P1/P2 | Source (ledger/finding) | Acceptance (Given/When/Then) | Release (021 / next) |
|---|---|---|---|---|---|
| CLB-FR-01 | MUST distinguish community from directory across page/card/paid surfaces | P0 | ORL B3/B7; REQ-CLB-03; C9 | Given a directory or legacy-null row, When cards/detail/About render, Then no false owner/official/payable-community claim appears | 021 verification; repair next |
| CLB-FR-02 | MUST retain free default and no fee-state tampering | P0 | REQ-CLB-01/02; Constitution X | Given free club or pending paid membership, When ordinary member submits activation/fee edit, Then unauthorized mutation is refused and free default stays available | 021 verification; repair next |
| CLB-FR-03 | MUST derive community owner from owning record with explicit unknown | P0 | ORL B6; Constitution VIII | Given owner_id matches but member row is absent, When authority resolves successfully, Then owner actions appear; Given failed membership read, Then indeterminate not false Join | 021 verification; repair next |
| CLB-FR-04 | MUST keep failed/restricted/unshipped/empty distinct | P0 | ORL B6; REQ-PRC-02 | Given a roster read filtered by RLS or denied, When section settles, Then it says restricted/failed rather than No members | 021 verification; repair next |
| CLB-FR-05 | MUST preserve reachable Mine/Explore/Hubs and creation | P1 | ORL B4/B6 discovery; C10; L140 | Given authorized empty community owner, When opening relevant tab, Then create action is reachable; Given explorer, Then browse is not joined-only | 021 verification; redesign next |
| CLB-FR-06 | MUST grant verification through staff-controlled audited workflow only | P0 | L023/L024/L025 | Given featured club or owner edit, When checking badge, Then no verified badge appears unless authoritative grant/rules/audit exist | 021 verification; workflow next |
| CLB-FR-07 | MUST source official honours from verified records and separate stories | P0 | L026/L027/L028/L029 | Given owner-authored story, When history renders, Then it is labeled club content and cannot create official honours | 021 verification; repair next |
| CLB-FR-08 | SHOULD provide deliberate crop and media lifecycle | P1 | L041/L042/L043 | Given non-square crest and changed slug, When approved upload workflow runs, Then preview framing is preserved and retention/ownership of draft files is explicit | next, gated |
| CLB-FR-09 | MUST preserve club chat role/schema truth | P0 | L007; ORL B6; REQ-CHT-01 | Given failed channel select/provision, When chat loads, Then error/schema != disabled/coming soon and unauthorized reader cannot see body | 021 verification; repair next |
| CLB-FR-10 | MUST verify responsive, accessible, restored navigation | P1 | ORL J1/J3; L030/L031/L045/L046; REQ-UUX-01..04 | Given 375px ar/ur or desktop, When returning from competition to club, Then selected context/focus survives and all actions remain keyboard reachable | 021 verification; repair next |
| CLB-FR-11 | MUST keep deletion as exact-ID owner operation | P0 | ORL B1/B2; R4/R13 | Given historical 72/64/113 claims, When cleanup is proposed, Then owner-approved IDs/FKs/retention are reviewed and no count-based bulk delete occurs | next, owner-only |
| CLB-FR-12 | MUST prove CUJ-5 and explicit team affiliation | P1 | L140; Constitution XII; ORL I2 | Given member/owner fixtures and open season, When belonging/team journey runs, Then persisted identity and actual stop point are evidenced, not inferred | 021 verification; writes gated next |
| CLB-FR-13 | SHOULD finish requested comparative research without invention | P2 | ORL B5; R4 | Given no verified Sportall walkthrough in current R2, When follow-up research completes, Then evidence names fetched screen/date or states unverified | next, gated |

## 11. Non-functional requirements (security/RLS/column grants, privacy/PDPA, performance, SSR, i18n, a11y, observability, idempotency)
Server authorization must match displayed owner/admin/member powers; route-level auth and a visible Manage tab alone are not protection.
Club roster/contact privacy follows permitted projections and column grants; never query phone/email client-side merely to make a contact action convenient.
Section loading/errors settle deterministically; independently failed sections must not erase successful club identity/activity panels.
Performance targets, not observations: p75 LCP <=2.5s and visible control feedback <=200ms; measure cold/warm, role, viewport and sample.
SSR first content/dir must match chosen locale; C14 shared defect is reported to Auth/i18n lane, not repaired under Clubs verification.
WCAG 2.2 AA includes keyboard tab semantics, meaningful labels, 44px targets, no status-only color and long-string/200% zoom resilience.
Mutation idempotency/unique membership must survive duplicate clicks and concurrent approval/transfer; UI disabled state is insufficient.
Observability excludes private message body, phone, membership proof and precise location; error category is sufficient for non-sensitive diagnosis.
Privacy/data-retention decisions remain owner-reviewed; no legal-compliance certification is made from a benchmark article.

## 12. Data & technical design (tables/columns, RPCs, server fns, MCP tools, events; what changes)
`clubs` includes owner_id/listing_kind/join_policy/is_public/suspended/featured/member_count and media fields (`src/integrations/supabase/types.ts:1891-1917`).
`club_members` contains club_id/user_id/role/joined_at (`types.ts:1521-1527`, same file); enrichment cannot be the only owner authority.
`getClubDetail` is authenticated (`src/lib/clubs.functions.ts:625-626`) and resolves clubAuthority near `:805`; no assumption guest directory page proves this path.
`createClub` validates input and membership tier, inserts community with owner_id (`clubs.functions.ts:96-163`); the source comment's historical counts are not live measurements.
`listClubs` defaults community, null kind routes to directory, filters public/not-suspended, caps results and has legacy schema fallback (`:550-622`).
`club-sections.ts:23-91` models general missing-relation as unshipped; `club-chat.functions.ts:40-76` intentionally classifies channel/provision schema failure as error. Do not collapse the two contracts into one generic empty.
`club-fees.functions.ts:54-82` returns plans plus explicit errors; approval activation is a separate owner-authorized operation, not a client fee-status patch.
MCP `src/lib/mcp/tools/find-clubs.ts` is a discovery integration to verify; connector availability is not proof of mutation parity.
021 changes: none in Clubs application/schema/flags/data; only these paired documents are authored.
Future design: reproduce and isolate each classification/state/crop issue before choosing a migration or new abstraction.
Events: club creation track import exists (`src/routes/clubs.new.tsx:4`), but instrumentation naming/completeness is UNVERIFIED; no invented analytics table claim.

## 13. Edge cases & alternative scenarios
1. Community owner has no club_members row: successful authority read still recognizes clubs.owner_id; failed enrichment remains indeterminate.
2. Directory has seeded owner_id or legacy null kind: do not grant real owner badge or payable club presentation.
3. Featured true without verification workflow: no verified tick and no inferred staff endorsement.
4. Pending fee membership client tries active: refuse; never mint membership entitlement from browser state.
5. No plan/recipient/payment rail: free remains default and no dead paid door is advertised.
6. Listing exceeds community60/directory200: returned rows are not exact total; proposed paging is gated future work.
7. listing_kind missing at runtime: legacy fallback can mix presentation; report precise source/catalog behavior rather than silently certifying B3.
8. A failed preview returns no row: do not treat this as verified not-found or delete evidence.
9. Room read fails: finite error/retry, not endless spinner or “No club chat yet”.
10. Chat opening provisions a channel: avoid production navigation under no-write mandate; use disposable fixtures.
11. Muted/removed member has open chat: server denies subsequent send, preserves draft, does not expose new private history.
12. Owner transfers while previous manager edits: recheck current authority and prevent stale ownership overwrite.
13. Duplicate club name/slug submission races: server unique authority decides; friendly recovery retains form/media.
14. Abandoned media draft or slug change: explicit retention/lifecycle required; no unauthorized bucket cleanup.
15. Non-square crest or very tall banner: crop preview preserves focal point; no stretched badge or lost identity.
16. Member deletes account: permitted historical honours preserve provenance without exposing deleted private identity.
17. Guest signs in from localized club page: return to same slug/locale, not generic Clubs root.
18. ar/ur long label or 200% zoom: tabs/actions wrap or scroll accessibly with no page overflow/focus loss.
19. Club organizes league but team represents another club/Independent: preserve explicit claim, no automatic affiliation.
20. Historical “72 legacy” overlaps public SEO inventory: owner exact-ID survivor list wins, never delete by count.

## 14. Dependencies (other areas/PRDs, owner gates, external providers)
Auth/Profile handles restored session and locale; no direct password/bootstrap operation in this task.
Sessions supplies next activity and participant truth; Teams/Flex supply official results and explicit affiliation, not owner-authored honours.
Chat/Notifications owns delivery/unread/quiet-hours; a chat row or announcement insert is not proof of device delivery.
Membership controls creator limits; it must not turn free club membership into a forced platform upgrade.
Owner controls classification decisions, exact-ID cleanup, flag enablement, schema application and Publish; historical OFF is not current flag proof.
Supabase RLS/grants/storage and any sandbox payment provider need their own runtime proof; no production token or role changes here.

## 15. Metrics (North Star, inputs, guardrails; each with source table/event exists file:line or missing)
North Star: members participating in real club activity; use `club_members.joined_at` and session linkage, not seeded directory count (`types.ts:1525,10003`).
Input: real community count by listing_kind/is_public/suspended (`types.ts:1900-1915`); source fields exist, current totals UNVERIFIED.
Input: next activity reachability and successful CUJ-5 steps; initial measure is controlled journey evidence, not fabricated event analytics.
Guardrail: directory falsely showing owner/verified/paid CTA = zero across fixture matrix.
Guardrail: denied member/guest roster/message access = zero exposed private records; assert server responses plus DOM.
Guardrail: failed-read-as-empty = zero in section forced-failure tests; model anchor `src/lib/club-sections.ts:63-91`.
Guardrail: no data deletion, activation or analytics write during this author's verification; no usage baseline is invented.

## 16. Risks (likelihood × impact, mitigation)
| Risk | Likelihood × impact | Mitigation |
|---|---|---|
| Legacy seed looks official or payable | High × High | Explicit kind throughout cards/detail/About, staff verification separate |
| Owner authority lost through RLS/enrichment | Medium × High | Owning record + indeterminate; denied controls |
| Cleanup destroys wanted SEO/related activity | Medium × Critical | Exact IDs/FKs/survivor plan, owner-only action |
| Preview/room error appears empty/forever loading | Medium × High | Forced failure and finite-settle browser probe |
| Old 204 classification hides actual defects | High × High | Reinspect current code and preserve new finding lineage |
| B4/B5 declared done from documentation only | High × Medium | Owner acceptance and verified comparative sources |

## 17. Open questions / owner decisions (only genuinely open; cite contradiction IDs)
C9: which exact IDs are real community, retained directory and owner-approved delete candidates? Historical 64/72/113 cannot answer.
C10: retain both B6 rows as deep-I/O request and later discovery fix; do not merge away the original TODO.
When should the clubs flag be enabled relative to redesigned/verified surfaces (ORL B4)? No flag action authorized here.
Who grants/revokes verification and what evidence/reason/audit/expiry rules apply (L023-L025)? Featuring remains distinct meanwhile.
What is retention for abandoned crest/banner drafts and changed slug paths (L042)? No automatic deletion schedule is selected.
What exact optional paid club product/rail/cancellation disclosure is approved? Free default is binding; fee policy is not selected.
Sportall research remains unverified in current R2; nominate the follow-up evidence path/owner rather than pretend completion.
C14 shared locale and C18 changed ledger taxonomy do not close club runtime obligations.

## 18. Ledger traceability (every ledger row for this area → FR id or explicit non-goal/deferral with reason)
| Owner/master/frozen lineage | Destination | Disposition |
|---|---|---|
| ORL B1/B2; R4/R13 | CLB-FR-11 | Exact-ID owner cleanup only, no production deletes |
| ORL B3/B7; REQ-CLB-03; C9 | CLB-FR-01 | Verify classification in every surface; failed probe to gated 023 |
| ORL B4; R4 | CLB-FR-05/10 | Current IA/state verification, redesign next with owner acceptance |
| ORL B5 | CLB-FR-13 | R2 benchmark retained; Sportall-specific gap explicitly unverified |
| ORL B6 original `OWNER_REQUEST_LEDGER.md:30` | CLB-FR-03/04/09/12 | Deep I/O contract not erased by duplicate ID |
| ORL B6 discovery `OWNER_REQUEST_LEDGER.md:185`; C10 | CLB-FR-05 | Source present; verify explore not joined-only |
| REQ-CLB-01/02 | CLB-FR-02 | Free/default and anti-tamper invariants |
| ORL J1/J3; REQ-UUX-01..04; R6/R11 | CLB-FR-10 | Contrast, keyboard, 375px and back-context verification |
| ORL I2/K1 | CLB-FR-12/05 | Fixtures and connector reads only; broad mutation skills next |
| OL L007 (002 C-05) | CLB-FR-09 | Owner schema application plus deployed member-room proof |
| OL L023/L024/L025 (004 T121..123) | CLB-FR-06 | Staff grant, featured != verified, complete badge workflow |
| OL L026/L027/L028/L029 (004 T125..128) | CLB-FR-07 | Verified record provenance, labeled stories, behavioral gate |
| OL L041/L042/L043 (004 D09a/D09b/E02) | CLB-FR-08 | Crop + retention + real upload proof; not rebuilt blindly |
| OL L140 (007 T077) | CLB-FR-12 | CUJ-5 stop point retained; requires authorized future writes |
| OL L192 (club-page-rebuild T058) | PIP P2/P3 | Owner republish remains separate from source proof |
| OL L030/L031 (004 T150/T153) | CLB-FR-10 | RTL and club room/teams narrow viewport |
| OL L045/L046 (004 S-X33/S-X34) | CLB-FR-10 | Content-id scroll and selected tab restoration |
| OL L002/L006/L032/L033/L034/L035 | PIP gates | FK/catalog/migration/reconciliation/release/report dependencies |
| Club soft-404 D11:106; PHD5-003 | CLB-FR-04/10 | Reprobe dated finding; no unsolicited 021 implementation |
Direct area keys plus cross-cutting dependencies above are explicit; R1's “11 club rows” bucket is not an excuse to omit related crop/upload/verification gates.
All frozen keys keep their original objective and sourceFile:line in open-ledger.json; this PRD assigns a destination, not completion.

## 19. Sources
Root for all paths: `D:/app/ilwirsports2/_codex_work/phase-c-0929/`; `research/` abbreviates `specs/021-trust-admin-mcp-closure/research/`.
Standard `research/_prd-pip-standard.md:25-110`; scope `specs/021-trust-admin-mcp-closure/spec.md:39,181` plus current user scope restriction.
Owner `OWNER_REQUEST_LEDGER.md:21-30,185-205`; master `evidence/store-first/OWNER_REQUIREMENTS_LEDGER.md:110-126,154-159`.
R1 `research/R1-user-evidence.md:197-239,651-660,674-675`; R2 `research/R2-competitive-consumer.md:127-174,518-519`.
Frozen ledger `specs/020-release-journey-closure/open-ledger.json:1-5` and named keys; historical source-gap classification `HANDOFF.md:98-111`.
[1] Spond group settings/messages, as researched in R2: https://help.spond.com/app/en/articles/133292-group-settings-for-group-admins-in-spond-app ; https://help.spond.com/app/en/articles/129677-messages
[2] WhatsApp communities, R2:137-139: https://faq.whatsapp.com/495856382464992
[3] Discord community onboarding, R2:141-142: https://support.discord.com/hc/en-us/articles/11074987197975-Community-Onboarding-FAQ
[4] Reclub club/community reference, R2:144: https://reclub.co/platform/clubs ; https://reclub.co/charter
[5] Empty-state design principle, R2:82: https://www.nngroup.com/articles/empty-state-interface-design/
[6] RTL reference, R2:295-314: https://m3.material.io/foundations/layout/bidirectionality-rtl

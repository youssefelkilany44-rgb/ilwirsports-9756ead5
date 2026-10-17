# PRD 11 — Chats, Notifications, Email, Push, Ask ILWIR & Connect (BRD + PRD)
Version 2.0 · 2026-10-17 · Status: partial · Owning specs: 001, 002, 007, 012, 016, 018, 020, 021 · Owner gates: device/email proof, QA sessions, migrations, companion scope, Publish
Live baseline: e9d1a328 (recorded baseline only) · Supersedes: _superseded-2026-10-16/prds/11-chats-notifications.md
Source root: D:/app/ilwirsports2/_codex_work/phase-c-0929/. No app edits or live sends were performed by this analysis.

## 0. TL;DR (5 lines max)
- Make messaging readable, private and accurate; distinguish in-app persistence, provider acceptance and actual device/inbox delivery.
- Include owner C1/C2/D2/D4/K1/K2 explicitly: functional responsive companion, verified actions, Ask-open setup and separate user/staff guidance.
- Existing Ask executes real registry actions; reminder snapshot backing remains unproven and must not be described as shipped AI intelligence.
- 021 includes admin/super_admin recipient parity and shared locale/privacy regressions; broader chat/companion/setup work is next 024.
- Deen context is never telemetry, advertising inventory or companion personalization; worship data never enters admin journeys or AI snapshots.

## 1. Business context (BRD)
### 1.1 Problem statement
- Owner requested WhatsApp-grade unread accuracy, reliable sale notices and real-device push (REQ-CHT-01, REQ-NOT-01/02/03; master ledger:124-126,167-169).
- R1 C5 records “guaranteed delivery” DONE versus historical F-011 missing notifications and failed jobs; accepted work is not the same as a human receiving it.
- Owner repeats that companion should feel responsive and actually work; connector guidance must not leave users hunting through settings (ORL C1/C2/D2/D4).
### 1.2 Business objectives
- Operational truth: every tested business notification has independently auditable settlement, enqueue, provider and reception evidence or an honest failure/gate.
- Communication trust: unread totals equal authorized per-thread counts and cannot drift backwards or leak across signed-in identities.
- Assisted action confidence: user knows what Ask can do, sees real pending/error/result state and explicitly confirms mutations under the current account.
### 1.3 Why now / unlock / cost
- Undelivered owner alerts and false “push enabled” claims undermine commerce and match-day reliability even when payment itself succeeded.
- Clear setup makes existing connector investment usable; no invented activation/conversion uplift or fake human-like capability is claimed.
### 1.4 Constraints
- Constitution III/V/VIII enforce least privilege, honest states and owning-record authority; I/IV/XV demand independent runtime proof.
- VI gates migrations, publication and real sends; IX makes reachable entry points part of completion; XIV binds mobile/a11y clarity.

## 2. Users & jobs-to-be-done (personas table: persona | JTBD | pains | trust needs)
| Persona | JTBD | Pains | Trust needs |
|---|---|---|---|
| Session player | Coordinate with actual participants | Ghost unread badges and locked rooms | Membership/lifecycle gate and readable delivery status |
| Host | Contact legitimate attendees | Wrong roster or missing notices | Owning-session permission and one intentional send |
| Buyer | Receive a real receipt/status link | Provider silence after payment | Settlement independent of email and recoverable receipt |
| Operator | Hear about a paid order once | Duplicate/missing sale alerts | Admin/super_admin union, dedupe and audit |
| User connecting AI | Authorize a helpful assistant | Confusing setup/status and iframe refusal | Own identity, revocation, safe read test |
| Companion user | Get a useful next action | Fake thinking/local-only promises | Honest capabilities, current facts, no worship inference |

## 3. Current state (what is shipped, file:line; what live QA found; ledger status table)
| Capability | Source-confirmed fact | Status / evidence |
|---|---|---|
| Chats hub | Chats/Requests top tabs, universal search and projected inbox | src/routes/_tabs.chats.tsx:55-116,151-193; differs from old ledger's Sessions/Host/DM top-tabs claim |
| Inbox paging | Validates actor, row key and cursor across bounded pages | src/lib/chat-inbox-pages.ts:11-50; runtime UNVERIFIED |
| Unread | Actor-scoped snapshot validation and lifecycle-aware total | src/lib/chats-unread-snapshot.ts:3-37 |
| Direct DM | Own thread RPC and explicit message/media projection | src/routes/dm.$userId.tsx:227-258 |
| Session chat | Current source uses session_chat_messages/session_chat_reads | src/routes/sessions_.$sessionId.chat.tsx:328-379; do not rely on old session_messages naming |
| Notification feed | Own-user history and in-app reads, each capped at 100 | src/routes/notifications.tsx:92-115; full history paging is follow-on |
| Notification dispatch | RPC-gated enqueue plus FCM fan-out, nonthrowing failures | src/lib/notify.server.ts:43-111 |
| Admin recipients | This helper already unions admin/super_admin and deduplicates | src/lib/notify-admins.server.ts:31-40; brief's global absence claim is not valid here |
| Push UI | Permission plus registration state, no token means setup incomplete | src/components/notifications/PushSubscribeCard.tsx:1-16,47-57 |
| Test push | Counts server/provider accepted sends; not device observation | src/lib/push-test.functions.ts:24-67; delivery wording overstates evidence |
| Ask pill | Intent routes call runAskActionFn for real actions | src/components/ask-ilwir/FloatingAskPill.tsx:664-755 |
| Shared Ask registry | App and MCP share execution/schema/confirmation seam | src/lib/ask-ilwir/actions.functions.ts:1-28 |
| Reminder companion | Client insight/personality localStorage, no AI call claimed by source | src/components/profile/ReminderCompanionCard.tsx:1-17,101-111 |
| Snapshot schema | ai_coach_snapshots has user_id, payload, generated_at | src/integrations/supabase/types.ts:406-422 |
| Snapshot usage | Searches ai_coach_snapshots and coachSnapshot/coach_snapshot find only generated types in src | reader/writer NOT FOUND in searched source; OL L132 remains open |
| Connect navigation | Connections section still links /connect | src/routes/settings.account.connections.tsx:133-172; ORL D2 not met by this link |
| Setup guides | Both /connect and /ask-ilwir/connect exist | src/routes/connect.tsx:12-25,140-190; src/routes/ask-ilwir.connect.tsx:87-104 |
- R1 historical evidence: F-011 failed dedupe path and device push UNVERIFIED; prior SupportChat lifecycle fixes are local-tested, not current live closure (HANDOFF.md:80-98).
- Do not mark entire companion absent: actions exist; do not mark snapshot-backed companion done: schema alone is insufficient.

## 4. Competitive & best-practice benchmark (matrix ✅/⚠️/❌ vs 4–7 products + patterns to copy + anti-patterns) [cite]
Key: documented is R2 evidence; unknown makes no unsupported competitor claim.
| Pattern | ILWIR | WhatsApp | Spond | Pickleheads | Discord | Android guidance |
|---|---|---|---|---|---|---|
| Per-conversation control | Partial/unverified | Mute durations [1] | Per-chat control [2] | Channel control [3] | Unknown | Category channels [5] |
| Read/unread semantics | Actor snapshot exists | Read mental model in R2 | Seen receipts [2] | Unknown | Unknown | Not a server model |
| Community onboarding | Existing app/connector pages | Community lanes in R2 | Group privacy in R2 | Organizer tools [3] | Short setup [4] | Contextual permissions [5] |
| Real push permission state | Registration-aware UI exists | Unknown | Unknown | Unknown | Unknown | User controls importance [5] |
- Copy relevance, per-type controls, bounded bursts and permission after demonstrated value [6].
- Do not copy a visual read tick without actual read evidence, imply end-to-end encryption without protocol proof, or show fake “thinking”.
- No advertising on private chat/DM-focused screens [7]; no workflow analytics from worship context, stricter than generic app guidance.

## 5. Scope
### 5.1 In scope (v1 = spec 021 slice)
- Admin recipient union/dedupe verification and repair only at remaining demonstrated literal-role call sites (021 FR-013).
- Locale-provider, private ad exclusion, honest states and existing consent/session regressions needed for safe cross-area acceptance.
- Message delivery investigations are verification obligations unless a small broken-live P0 defect is newly proven and approved into 021.
### 5.2 Next (v2, future spec)
- Proposed 024-companion-messaging: complete chat/unread proof, delivery evidence, Ask responsive/results UX, snapshot backing, canonical guided setup and user/staff task guides.
- Native push remains a separate owner product decision; a web registration success is not native acceptance.
### 5.3 Non-goals
- No new generic chat platform, unconditional mass sends, silent session joins, automatic product publishing or invented AI-generated user facts.
- No Deen/prayer/dhikr/dua analytics, worship-derived streak coaching, faith scoring, advertising or location-based mosque claims.
- G1–G10 store mutation backend closure remains the store/MCP owning area; this PRD owns user/staff setup and capability guidance only.
### 5.4 Parking lot
- Physical device reception, verified inbox reception, inbound support/legal mail and club-chat migration application retain owner/external gates.
- Full model-backed generative companion is not implied by a typed action assistant; owner must approve provider/privacy scope first.

## 6. Key features (feature list with one-paragraph behaviour each)
- Correct inbox: all authorized conversation summaries page completely and rekey by actor; category filters preserve the separation promised by REQ-CHT-03 without pretending old top tabs still exist.
- Safe thread: recipient/member authorization and current lifecycle gate every read/send; messages expose sending/persisted/failed/read distinctions with stable server ordering.
- Honest delivery ladder: domain settlement → durable job → in-app row → provider acceptance → optional reception evidence; failures never roll back payment.
- Ask interaction: clear intent/action preview, actual asynchronous pending state, cancel/retry where safe, typed results and explicit confirmation for state changes; disclose it is an assistant, not a human.
- Reminder companion: optional self-only sporting snapshot with freshness and a useful next action; empty/error fallback remains usable without fabricating recommendations or using worship history.
- Connect setup: connections row opens Ask with chat/setup open, gives platform-specific instructions, verifies consent and a safe real read, and supports revocation without unlinking sign-in identity.
- Staff/user guides: common safe setup, different role-allowed tasks; product-import guide reuses existing draft importer and never treats generated images as product truth.

## 7. User flows (numbered happy path + alternate + failure paths per flow; mermaid flowchart allowed)
1. Player opens /chats → loads actor-scoped summaries/unreads → chooses session/host/direct/club category → opens thread → sends → sees persisted message → read cursor advances only when visible.
   - Alternate: Requests tab shows pending relationships separately; host category derives from owning session, not arbitrary client role.
   - Failure: auth/member/lifecycle changes revoke send and show restricted/read-only reason, not an empty thread or lost draft.
2. Paid event settles → durable receipt/merchant jobs created → independent worker dispatch → provider result recorded → actual inbox/device observed when permitted.
   - Alternate: no FCM token can still allow email/in-app per policy; independent channels do not imply human reception.
   - Failure: retry with stable event/recipient/channel key; settled order remains paid and buyer can reach receipt through authorized route.
3. User opts into push in Settings → browser grants permission → device token persists → setup UI changes → self-test provider accepts → user reports actual tray reception.
   - Failure: denied/unsupported/registration failure/config absence each has different copy; no success toast before persistence.
4. Connections → Manage assistant → proposed /ask-ilwir?chat=open&setup=assistant → guide already visible → copy server URL → external assistant browser → consent → return → safe read test → verified current account status.
   - Alternate: existing /connect and /ask-ilwir/connect deep links open the same setup state without dead-end duplicate guidance.
   - Failure: copy failure shows manual select; external provider plan limitation is stated; consent/read errors remain unknown, never disconnected or working by default.
5. User asks for sessions → real registry read → pending state while request active → structured dated results with genuine links → user chooses action → preview → explicit confirm → authority rechecks → readback.
   - Failure: denied location prompts manual city/neutral discovery, not a fabricated nearby venue; unsupported question admits limitation.
6. Staff follows product-import guide → source URL/JSON preview from existing importer → missing facts shown → draft saved → media plan reviewed → store authority validates publish separately.
   - Alternate: ordinary player sees useful user guides, not store mutation actions; role revocation mid-flow blocks execution.
   - Failure: extraction/asset generation fails without fabricating price/stock/brand or claiming publication.

## 8. Screen-by-screen UX spec
Each M-screen below inherits: loading skeleton/status, confirmed-empty with concrete next action, plain retryable error, explicit restricted/auth-lapse state, authoritative success and offline state that preserves a draft but does not say sent/saved.
All layouts support en/ms/ar/id/tr/ur/fr via PRD 01; 375px is first-class, desktop ≥1024px is bounded; RTL uses logical layout and bidi-isolated timestamps/contact/URLs. Every control has ≥44px target, visible-name match, keyboard order, AA light/dark contrast, reduced motion and focus restoration.
### M01 — /chats (src/routes/_tabs.chats.tsx:55-116,151-193,280-304)
- Purpose/entry: conversation home from nav/notifications; primary New message/search; secondary Requests and conversation categories.
- 375px: back/title + unread status → Chats/Requests → labeled search → Sessions/Host/Direct/Club category controls → pinned support → authorized rows.
- Desktop: inbox column with category/search, selected-thread pane only if actual route integration exists; no invented split-view implementation claim.
- Components: SupportPinnedRows, FriendRequestsCard, PlayerChip and projected inbox; preserve stable thread keys and full paging.
- States: summaries/unread load independently; genuine no messages offers search; failed unread shows unknown badge not 0; guest sign-in; send success appears in row; offline marks cached summaries.
- Trust: count badge equals authorized sum, not global notifications or a capped message sample; names/tier do not expose contacts.
### M02 — /dm/$userId (src/routes/dm.$userId.tsx:53,227-258)
- Purpose: private person-to-person conversation; primary Send; secondary attachment, reply, search and permitted safety controls.
- 375px: back/name → thread status → virtual/scrolling history → retry indicators → reply/media strip → safe-area composer; desktop bounded conversation with readable line width.
- Loading peer/thread skeleton; empty first-message prompt; error preserves authored draft; blocked/self/deleted user restricted; success persisted id, read only from cursor; offline queued-unsent state explicit.
- No ads, fake typing or fake encryption badge; server assigns ordering timestamp and controls media URLs; screen-reader announcements are batched without reading private text globally.
### M03 — /sessions/$sessionId/chat (src/routes/sessions_.$sessionId.chat.tsx:33,216-245,328-379,581-608)
- Purpose: participant/host coordination; primary Send when allowed; secondary session details, approved attachments and host moderation.
- 375px: back/session title → current session/lifecycle banner → messages/date dividers → composer or read-only reason; desktop bounded room plus optional session summary.
- Loading membership is not empty history; no messages is genuine; error retries without leaked internals; left/kicked/cancelled/locked membership shows exact restriction; success reuses server row; offline preserves draft only.
- Existing ChatBubble, ReplyPreviewStrip, useVisibleChatRead and lifecycle checks are seams; never widen RLS to show content.
### M04 — /sessions/$sessionId/dm/$participantUserId (src/routes/sessions_.$sessionId.dm.$participantUserId.tsx:22-25)
- Purpose: bounded host/player direct thread; primary Send; secondary session context.
- 375px/desktop: M02 layout with immutable session/participant context; do not confuse it with global DM when computing keys.
- Loading authority gate; empty genuine first message; error retry; wrong actor/removed participant restricted; persisted success; offline unsent. Keyboard/focus/RTL follow shared contract.
### M05 — /clubs/$clubId/chat (src/routes/clubs_.$clubId.chat.tsx:25-28)
- Purpose: authorized club chat; primary Send; secondary room/category and permitted moderation.
- 375px: club/back → membership/status → chat history → composer; desktop bounded panel; labels identify club versus session thread.
- Loading membership/schema distinct; empty invite conversation; missing migration is unavailable not “no members”; nonmember restricted; success readback; offline draft safe.
- Owner applies club-chat schema before any live-ready claim; membership and staff authority recheck on send, not just entry.
### M06 — /clubs/$clubId/room (src/routes/clubs_.$clubId.room.tsx:17-20)
- Purpose: club-room communication entry; primary open the permitted active conversation; secondary club details.
- 375px: back/club → room status → existing topic/conversation entry → relevant activity; desktop bounded groups, not assumed unbuilt channel system.
- Loading actual room, empty provides permitted next action, schema/network error retry, membership restriction explicit, success opens real route, offline cannot claim join/send.
- Distinguish announcements from chat only where real support exists; broader club product layout is PRD 04.
### M07 — /notifications (src/routes/notifications.tsx:32-49,92-115)
- Purpose: own account's event feed; primary open a notification; secondary mark read/filter/push setup.
- 375px: back/h1 → own unread summary → filters → dated rows → next page/load-more where implemented; desktop readable list with same order.
- Loading is NotificationListSkeleton; empty after successful own-user reads; partial history/in-app failure is explicit; guest reauthenticates; success stamps only own read/open state; offline click retains link and reports unsynced read state.
- Push history is not “delivered to phone” solely because delivered_at exists; marketing and transaction types remain distinguishable.
### M08 — /settings/notifications (src/routes/settings.notifications.tsx:65-161,163-224)
- Purpose: category/mode/quiet-hour controls; primary save current preference or explicit per-row save; secondary test push and OS settings help.
- 375px: back/h1 → device setup → category rows → minimal/digest modes → quiet hours + named timezone → self-test; desktop grouped cards.
- Loading preference does not write defaults; empty means no configured rule; error leaves last acknowledged values; denied device permission explains browser recovery; success only after server save; offline shows unsaved change.
- Existing prayer-aware label is not enforcement proof; show unavailable/honest description until opt-in local-only behavior is implemented and tested.
### M09 — /settings/notification-preferences alias (src/routes/settings.notification-preferences.tsx:10-20)
- Purpose: old links; primary redirect to /settings/notifications; fallback same link.
- 375px/desktop: localized navigation status; no duplicated form; loading/error/offline navigation states; auth restriction preserved; success replaces alias.
### M10 — Push device setup/self-test card (src/components/notifications/PushSubscribeCard.tsx:1-16,47-94)
- Purpose: contextual device registration; primary Enable/Retry according to actual state; secondary browser instructions/unsubscribe.
- 375px: device status → what is sent → one contextual CTA → server test result; desktop compact panel, no first-launch permission popup.
- Unsupported is not promised fix-by-install; denied gives manual settings instructions; granted/no token is setup incomplete; token persistence gives registered, not delivered; provider accepted gives test sent, actual reception awaits observation.
- Focus remains at action and results use role=status; bounded retries; permission/timezone labels localized and readable RTL.
### M11 — /settings/support and /settings/support/faq
- Source: src/routes/settings.support.tsx:18-21 and src/routes/settings.support.faq.tsx:43-62.
- Purpose: help and contact choices; primary relevant help/contact action; secondary policy links.
- 375px: back/title → concise categories/questions → verified contact path; desktop bounded searchable/help sections.
- Static loading immediate, empty search gives clear-query action, error retry, guest current auth gate explicit, success opens correct topic, offline cached answers not a submitted ticket.
- No invented human response SLA or verified inbound mailbox claim; OL L038 remains reception-gated.
### M12 — /settings/support/contact (src/routes/settings.support.contact.tsx:7-27,67)
- Purpose: user's support thread; primary Send; secondary topic/context and permitted attachment.
- 375px: back → real support name/status → relevant context hint → history → composer; desktop bounded chat.
- Loading does not seed another user's draft; empty first message may prefix generated context; error preserves user-authored or cleared draft; restricted auth explains sign-in; success clears sent draft only; offline never reports delivery.
- SupportChat context is a hint, never entitlement; preserve the local-tested authored/generated lifecycle and human-name fallback without leaking UUID/contact.
### M13 — /chats/admin-support (src/routes/_tabs.chats_.admin-support.tsx:10-12,154)
- Purpose: staff reply lane reachable from chats; primary reply on selected authorized support thread; secondary owning admin tools.
- 375px: thread selection/back → user-safe subject/status → history → staff reply; desktop bounded list/detail; unrelated admin console redesign out of scope.
- Loading name resolution is not UUID flash; empty threads are real; error retry; nonstaff/role-revoked restricted; success authoritative sender attribution; offline unsent.
- Never seed customer-generated context into staff composer or show a previous thread's colleague name after switching scope.
### M14 — /ask-ilwir (src/routes/ask-ilwir.tsx:32-48,210-245)
- Purpose: explain and use actual assistant; primary Ask a question; secondary Connect assistant/setup and supported action guide.
- Existing page is marketing/capability shell; proposed chat=open search state opens interactive conversation without relying on an old component mount.
- 375px: back/h1 → honest assistant status → open conversation/composer → supported prompts → setup entry; desktop bounded conversation beside concise capabilities.
- Loading current-account state explicit; empty “What would you like to do?”; error retry; guest can read guide but account actions require sign-in; success names authoritative result; offline typeable draft without claimed execution.
- Remove unsupported venue/mosque/available-spots boasts and fictional UGC scripts from product claims; examples must be labeled examples with no fake numeric evidence.
### M15 — Floating Ask sheet (src/components/ask-ilwir/FloatingAskPill.tsx:2-18,664-755)
- Purpose: contextual action helper; primary Send, then Confirm only for actual preview; secondary close, type/voice opt-in and full view.
- 375px: labeled sheet title/close → brief context → real message list → pending/result → safe-area composer; max height respects nav and keyboard; desktop bounded dialog.
- Loading/pending follows actual promise, never artificial thinking timers; empty supported prompts; error retry without duplicate mutation; restricted offers safe login; success links actual records; offline admits inability.
- Trap/restore focus and announce short status, not every streaming token; reduced motion static status; no pill over money CTAs and no telemetry/assistant personalization in Deen context.
### M16 — Profile ReminderCompanionCard (src/components/profile/ReminderCompanionCard.tsx:1-17,101-111)
- Purpose: useful optional sporting next step; primary open actual recommended action; secondary reminder controls/history where supported.
- 375px: neutral status/freshness → real summary → one suggested next action → optional settings; desktop compact profile card, not a fake chat agent.
- Loading snapshot skeleton; missing snapshot shows deterministic factual navigation; error does not blank Profile; tier unavailable says Coming soon if unbuilt; success uses self-owned generated_at/payload; offline labels stale sporting advice.
- No prayer logs, dhikr, duas, faith inference or worship streaks in payload; no claim four paid personalities work until persistence and actual delivery are proven.
### M17 — /settings/account/connections assistant entry (src/routes/settings.account.connections.tsx:122-172)
- Purpose: separate assistant access from sign-in identities; primary Manage/Set up assistant; secondary unlink OAuth provider only in its separate section.
- 375px: sign-in methods → separate AI assistant card → actual access/status age → Ask-open setup action; desktop same visual separation.
- Loading/status-read failure never becomes disconnected; empty valid no consents; restricted reauthenticates; successful consent is connected, safe read verifies working; offline stale status labeled.
- Proposed D2 route is /ask-ilwir?chat=open&setup=assistant with validated search; do not promise it exists before implementation.
### M18 — /connect and /ask-ilwir/connect canonical setup experience
- Sources: src/routes/connect.tsx:12-25,68-100,117-199; src/routes/ask-ilwir.connect.tsx:87-180.
- Purpose: platform-specific guided setup; primary current step action; secondary switch ChatGPT/Claude, copy manually, refresh status and revoke.
- 375px: back/one h1 → choose assistant → account/scope explanation → copy URL → external-browser instructions → approve → safe read test → current status; desktop bounded stepper and status panel.
- /connect remains a reachable alias into the canonical Ask-open setup; /ask-ilwir/connect retains valid legacy deep links; choose one guide data model, not diverging instructions.
- Loading checks only authenticated state; empty no consent offers setup; error unknown/retry; provider-plan limitation restricted; success distinguishes authorized/verified-read; offline readable instructions without fake connected badge.
- Copy clipboard failure says not copied and exposes selectable URL; external links use real external browser with noopener, never embedded ChatGPT/Claude iframe.
- Automatic guidance means selecting the next verifiable step, not installing a connector or bypassing OAuth consent on a user's behalf.
### M19 — User/staff task guides within Ask/setup (proposed state, no new route assumed)
- Purpose: fulfill K1/K2 through usable role-specific recipes; primary run a safe permitted example; secondary read capabilities/confirmation rules.
- 375px: choose task → prerequisites → read example → preview/result → next permitted step; desktop bounded guide beside actual conversation.
- User tasks: own profile/upcoming sessions/checklist; staff tasks: import source to draft, review facts/media and publish only through owning store authority.
- Loading capability list, empty no supported task, error retry, revoked role restricted, success real readback, offline guide only; no fake tool-completion demos.
- Generated product media is illustrative, reviewed, knee-covering where people appear, and cannot invent package contents/stock/brand authenticity.
### M20 — Transactional receipt/email and push notification destination
- Existing server seams: src/lib/notify.server.ts:25-28; src/lib/notify-admins.server.ts:61-75; receipt owner is commerce.
- Email mobile layout: verified brand → actual event/order summary → one authorized View receipt/action link → safety/contact; desktop readable centered width.
- Push: concise truthful title/body and one real deep link; sensitive DM/worship content never becomes lock-screen marketing or analytics.
- Loading provider pending is internal, failed send gives recovery path in app, restricted link reauthenticates/safely redeems capability, success provider accepted is not inbox receipt, offline device outcome remains unproven.
- Templates preserve snapshot totals from commerce; no inline price recomputation, token logging, invented support SLA or false “delivery confirmed”.

## 9. Design preferences (luxury obsidian/gold/emerald tokens, typography, spacing, motion ≤200ms, imagery modesty (Constitution VII; knees covered), one primary CTA per view, light-mode contrast, no pop-ups in money flows)
- Restrained premium surfaces, readable 16px composer, clear sender hierarchy and 8px spacing; avoid decoration hiding message state.
- Pending/sent/read labels differ semantically and visually, not by color alone; screen-reader status stays brief.
- Real async pending animation ≤200ms transition; no manufactured human typing, fabricated testimonials or fake performance claims.
- Voice/microphone requires opt-in, text always works; no automatic audio or chat popup during purchase/worship.

## 10. Functional requirements
| ID (AREA-FR-nn) | Requirement (MUST/SHOULD) | Priority P0/P1/P2 | Source (ledger/finding) | Acceptance (Given/When/Then) | Release (021 / next) |
|---|---|---|---|---|---|
| MSG-FR-01 | MUST scope inbox/read/unread by authenticated actor and page all summaries | P0 | REQ-CHT-01; OL L052 | Given >100 threads and actor switch A→B, When inbox loads, Then complete authorized summaries appear and A responses never populate B | next 024; regression now |
| MSG-FR-02 | MUST enforce membership/lifecycle and stable server message ordering | P0 | REQ-CHT-02/03; OL L007/L052 | Given removed participant or future client timestamp, When reading/sending, Then server restricts access and refuses/overwrites client ordering time | next 024 |
| MSG-FR-03 | MUST reconcile visible read cursors monotonically and badges exactly | P1 | REQ-CHT-01 | Given concurrent reads on two devices, When older update arrives, Then cursor never regresses and hub badge equals authorized per-thread sum | next 024 |
| MSG-FR-04 | MUST decouple settlement from notification delivery with channel idempotency | P0 | REQ-PAY-04; REQ-NOT-01/03; C5 | Given repeated paid event and provider outage, When jobs drain, Then payment remains settled, one logical job/channel persists and failures remain retryable/visible | next 024 verification; commerce owns settlement |
| MSG-FR-05 | MUST expose real registration/provider/reception distinctions | P0 | OL L005/L131/L173/L188; D-198/196/195 | Given permission granted but token write fails, When setup/test runs, Then no enabled/delivered success is shown and actual device proof remains outstanding | next 024 |
| MSG-FR-06 | MUST honor category and named-timezone quiet-hour policy | P1 | OL L005; REQ-NOT-02 | Given 23:30 Asia/Kuala_Lumpur inside configured quiet hours, When nonurgent push evaluates, Then it is deferred/suppressed per explicit policy, not UTC misclassified | next 024 |
| MSG-FR-07 | MUST notify admin∪super_admin once and keep scoped staff scoped | P0 | 021 FR-013/014 | Given one user holds both admin roles, When sale recipients resolve, Then one logical recipient occurs; store_manager gets no blanket admin broadcast | 021 |
| MSG-FR-08 | MUST make Ask responsive to real request state with honest fallback | P1 | ORL C1; R1 R8; OL L132 | Given a slow real action, When user sends/cancels/retries, Then pending tracks request, fallback admits failure and no fake human response/action occurs | next 024 |
| MSG-FR-09 | MUST prove Ask works through current-account action/readback and safe snapshot backing | P1 | ORL C2; OL L132 | Given a real registry read and optional sporting snapshot, When rendered, Then actual data/freshness or honest no-data appears and no worship fields enter snapshot | next 024 |
| MSG-FR-10 | MUST route connector Settings into Ask with chat/setup open | P1 | ORL D2 | Given assistant row on Connections, When tapped or opened fresh, Then validated Ask-open state displays chat and setup without requiring another hidden pill action | next 024 |
| MSG-FR-11 | MUST guide setup automatically by verified step without bypassing consent | P1 | ORL D4/D3/D5/D6 | Given user chooses platform, When copy/consent/test progresses, Then next step is clear and connected/working depends on server evidence, not clipboard/cached status | next 024 |
| MSG-FR-12 | MUST expose separate user/admin guides with independent execution authorization | P1 | ORL K1 | Given Free player and store staff, When guide/actions list and execute, Then player sees permitted own-account tasks and staff mutation remains role-checked at execution | next 024 |
| MSG-FR-13 | MUST reuse product importer and factual draft/media review path | P1 | ORL K2; OL L102; FR-016-12 | Given source URL/JSON, When staff follows import guide, Then existing importer returns draft/known missing facts and generated media never silently publishes or invents product truth | next 024 guide; G1–G10 owned elsewhere |
| MSG-FR-14 | MUST preserve support draft ownership and current colleague names | P1 | REQ-ADM-02; SupportChat I2/I3 | Given edited/cleared draft or switched thread, When context/name reads finish, Then user draft survives and old names/prefill never leak into new/staff scope | next 024 verification |
| MSG-FR-15 | MUST keep private messaging ad-free and worship context untracked | P0 | REQ-DEN-01; REQ-SEO-02; PRD 12 | Given /deen or private chat navigation, When root/pill callbacks run, Then no worship page/action/companion telemetry or private ad request is emitted | 021 regression; broader privacy next |
| MSG-FR-16 | MUST use safe localized deep links and explicit per-screen states | P0 | PHD5-003; OL L124/L125/L128/L188 | Given localized notification/Ask entry and auth lapse, When followed at 375px, Then locale seed persists, allowed destination resolves and restriction/error is not empty | 021 locale regression; broader next |

## 11. Non-functional requirements (security/RLS/column grants, privacy/PDPA, performance p75 targets, SSR determinism, i18n/RTL, a11y WCAG 2.2 AA, observability, idempotency for money)
- RLS and owning-record authorization apply to messages, unread RPCs, media URLs, support threads, tokens, consents and companion snapshots.
- No access token/FCM token/DM body/precise coordinates/raw support context in analytics, logs or general admin journeys.
- Message ordering/read cursor uses server timestamp plus stable identifier; duplicate taps/realtime echoes reconcile by persisted id.
- Performance targets, not measured claims: p75 LCP≤2.5s for entry, INP≤200ms; composer input must remain responsive during history refetch.
- SSR locale is per request and serialized root provider from PRD 01, never a second Ask locale singleton.
- WCAG 2.2 AA, ≥44px actions, meaningful send labels and nonintrusive live regions; user-authored script direction is preserved.
- Delivery is durable at-least-once transport with idempotent logical effects, not an impossible exactly-once network/inbox guarantee.
- Payment/fulfillment remains authoritative even if all notification channels fail; no retry may double-settle or reprice an order.

## 12. Data & technical design (tables/columns from types.ts, RPCs, server fns, MCP tools, events; what changes)
### Existing interfaces
- Inbox envelope {actor_id,rows,next} and validated kinds direct/session/session_dm/club are in src/lib/chat-inbox-pages.ts:11-34.
- Unread snapshot {actor_id,rows:[kind,key,unread_count,lifecycle]} is in src/lib/chats-unread-snapshot.ts:3-25; do not assume club counts are already part of that union.
- Session chat actual tables session_chat_messages/session_chat_reads differ from historical ledger wording; verify RLS on the table actually used.
- Notification APIs: enqueueNotification(EnqueueArgs) → {sent:true,notificationId}|{sent:false,reason}; provider fan-out does not change enqueue result (src/lib/notify.server.ts:43-111).
- Notification feed merges notification_history and notifications scoped by user; caps are visible source limitations, not complete history proof.
- getMcpConnectionStatus → {connected,consents,lastToolCallAt,activeClients}; source reads consent and tool audit separately (src/lib/mcp-connect.functions.ts:4-76).
- disconnectMcp revokes own active consents (src/lib/mcp-connect.functions.ts:79-117); revocation behavior must be proven against actual bearer/tool authorization, not just a badge.
- runAskActionFn({action,input}) delegates to registry with user/client identity; listAskActionsFn hides staff actions and execution must still recheck (actions.functions.ts:17-49).
- Existing product importer tool store_import_marketplace_product imports extraction/normalization/persistImportDraft (src/lib/mcp/tools/store-import-marketplace-product.ts:16-47); no rebuild.
### Proposed follow-on changes
- Proposed src/lib/companion.functions.ts reads validated self-only ai_coach_snapshots payload with version/generated_at; optional generation requires explicit product/provider approval.
- Snapshot payload allowlists sporting next-action facts only; prayer logs, Deen visit, dhikr/dua, religious inference, private messages and sensitive location are prohibited.
- Missing/stale/unavailable snapshot → useful deterministic navigation fallback; preserve existing membership seam and Coming soon for unbuilt perks, not new hardcoded paid voices.
- Proposed Ask route search contract {chat:'open',setup:'assistant',platform?:'chatgpt'|'claude'} uses strict validation and opens on fresh navigation as well as mounted navigation.
- Status model separates unknown/checking/no consent/authorized/verified read/revoked/error; lastToolCallAt alone does not prove latest call success or current assistant identity.
- Safe setup test should correlate a fresh successful own-profile/upcoming-session read to current user/client and setup attempt; no mutation/test order required.
- Cached MCP status keys must include user and expire; clear on identity change/revoke and reject stale async completions.
- Consolidate guide data across /connect and /ask-ilwir/connect while preserving legacy entry links; provider UI labels are versioned guidance, not guaranteed permanent steps.
- User/staff guide capability list comes from registry; product create/edit/publish use existing typed store authority and preview/confirm/audit, not a generic z.any bypass.
- Event lineage uses domain-event+recipient+channel stable dedupe; provider attempt ids and redacted reason codes are observability, actual inbox/device reception remains separate evidence.
- Prayer-aware quiet mode must use optional local computation/settings only, never upload worship activity or infer faith from profile; if unenforced, honest unavailable copy is mandatory.
- Any next migration is forward-only/idempotent, lock_timeout≤8s, owner-applied; generated types are inspected, never hand-edited as a migration substitute.

## 13. Edge cases & alternative scenarios (≥10 per area; think one step ahead: concurrency, refunds, timezones/prayer times, deleted users, role changes mid-session, slow network, duplicate taps, locale switch, guest→signed-in)
1. Realtime echo after optimistic send: replace pending with persisted row, never duplicate message or increment unread twice.
2. Older read cursor arrives after newer device read: cursor remains monotonic.
3. Message has future client created_at: overwrite/refuse at server; ordering cannot be manipulated.
4. Member leaves/is removed while composer open: send denied, draft retained locally, no leaked subsequent messages.
5. Session cancels/locks mid-thread: explicit lifecycle read-only banner and recomputed badge eligibility.
6. More than 100 inbox summaries/history rows: page or visibly label limit; never use capped total as exact unread truth.
7. User A request resolves after logout/login B: actor mismatch rejects response and identity-bound cached MCP status is cleared.
8. Denied push permission: instructions only; no repeated permission prompt or false enable success.
9. Granted push permission but failed token persistence: setup incomplete; no delivered assertion.
10. FCM provider accepts but phone never receives: provider accepted evidence only; real-device item remains UNVERIFIED.
11. Duplicate paid webhook during mail outage: no payment rollback, duplicate receipt logical effect or duplicate merchant job.
12. User has both admin roles: one recipient/channel; store_manager not silently promoted.
13. Quiet hours span midnight in KL while server UTC differs: named timezone rule determines behavior and DST cases use IANA zones.
14. Prayer mode enabled but local authority/location unavailable: honest limitation, no fallback to someone else's city or worship telemetry.
15. Connector clipboard fails: not-copied state and selectable URL; next step not auto-marked complete.
16. Consent exists but safe read fails/revoked token: authorized/failed, not working; revocation hides stale success.
17. External AI service disallows embedding or plan lacks custom connectors: real browser and plan-dependent instructions, no bypass.
18. Ask retry after preview-confirm timeout: re-read owning record before retry; never silently repeat a mutation.
19. Snapshot stale/deleted/malformed: fallback action without fake AI claims, profile blanking or worship inference.
20. Denied GPS Ask query: ask for city or show global scope; do not invent nearby venues/mosques/distance.
21. K2 source extraction missing price/stock: preserve unknown and draft status; generated media cannot fill factual gaps.
22. Locale switch during voice/chat: preserve authored text, stop old speech, announce new UI state; numbers/URLs remain readable RTL.

## 14. Dependencies (other areas/PRDs, owner gates, external providers)
- PRD 01 supplies identity/locale and safe return route; PRD 02 excludes private ad placements; PRD 12 excludes all worship tracking and data enrichment.
- Commerce owns settlement/order snapshot/receipt capabilities; store/MCP owns G1–G10 mutation schemas, import readiness and audit.
- Sessions/clubs own participation/host/lifecycle authority; chat cannot loosen it for convenience.
- Owner supplies club schema application proof, approved QA sessions, device/token/provider config, consent/revoke test approval and email inbox observation.
- Provider UI/plan availability must be rechecked when implementing guides; no external connector/account is installed by this documentation task.

## 15. Metrics (North Star, inputs, guardrails; each with source table/event "exists file:line" or "missing")
- North Star: verified useful communication/action completion per explicit QA case, not invented engagement volume.
- Exists: unread snapshot parsing/total at src/lib/chats-unread-snapshot.ts:11-37; measure exact badge equality and actor isolation.
- Exists: own notification sources at src/routes/notifications.tsx:103-115; separate persisted/opened stamps from device delivery.
- Exists: mcp_tool_calls query at src/lib/mcp-connect.functions.ts:59-64; fresh successful read correlation is proposed, not proven by this timestamp alone.
- Exists: direct setup analytics_events inserts at src/routes/ask-ilwir.connect.tsx:62-74; must exclude sensitive prompts/tokens and never run in worship context.
- Exists: companion CustomEvent telemetry at src/components/ask-ilwir/FloatingAskPill.tsx:123-149; zero events required in Deen context.
- Missing/proposed: reception-confirmed device/inbox acceptance artifacts and snapshot-backed companion runtime proof; no fabricated delivery rate.
- Guardrails: zero settlement rollbacks on notification failure, zero duplicate logical recipients, zero unauthorized thread reads, zero worship telemetry/ad requests.

## 16. Risks (likelihood × impact, mitigation)
| Risk | Likelihood × impact | Mitigation |
|---|---|---|
| “sent” is misrepresented as received | High × High | Explicit persistence/provider/reception states and independent proof |
| Cached connector status leaks across accounts | Medium × High | User/client-scoped keys, cancellation and identity-switch tests |
| Companion copies faith data into sporting snapshot | Medium × High | Payload allowlist and strict Deen/context exclusion at all instrumentation seams |
| Same name “companion” hides different implementations | High × Medium | Separate real action pill, marketing page and reminder snapshot card |
| Guide exposes staff mutation to users | Medium × High | Capability listing plus independent execution authorization |
| F-W3/SupportChat local tests mistaken for live proof | High × High | Matched-build authorized support/receipt acceptance evidence |

## 17. Open questions / owner decisions (only genuinely open; cite contradiction IDs)
- C5: notification reliability remains runtime-evidence work; what actual test inbox/device is approved for one self-test? No real send occurs before approval.
- ORL C1/C2 and R1 R8: launch scope for snapshot/generative companion versus existing action helper; no model/provider assumed.
- ORL K1 user skills: approve exact user recipes in next 024; backend store parity stays within separate 021 MCP scope (C16).
- OL L038: confirm inbound support/legal/privacy mailbox reception; DNS alone is not proof.
- OL L007: confirm club-chat migration applied and member can open deployed room; schema file existence does not settle it.
- Prayer-aware hold versus quiet-hour suppression: approve local-only behavior/urgent exceptions without collecting worship signals; existing toggle cannot promise enforcement.
- Native Android push remains owner-gated; no Pro QA account exists, so Pro scenario stays BLOCKED.

## 18. Ledger traceability (every ledger row for this area → FR id or explicit non-goal/deferral with reason)
| Original row / lineage | FR or explicit disposition | PIP phase / evidence |
|---|---|---|
| ORL C1, OWNER_REQUEST_LEDGER.md:36 | MSG-FR-08 real pending/responsive/honest assistant; next 024 | P3 actual request/failure/cancel browser |
| ORL C2, OWNER_REQUEST_LEDGER.md:37 | MSG-FR-09 current-account action and optional snapshot readback; next 024 | P3 nonmocked action + own facts |
| ORL D2, OWNER_REQUEST_LEDGER.md:44 | MSG-FR-10 Connections→Ask with chat/setup already open; next 024 | P2 fresh route and mounted navigation |
| ORL D4, OWNER_REQUEST_LEDGER.md:46 | MSG-FR-11 guided automatic next step, no consent bypass; next 024 | P2 copy/consent/read/revoke journey |
| ORL K1, OWNER_REQUEST_LEDGER.md:101 | MSG-FR-12 user and staff guide separation; next 024 guide work | P2 roles matrix and forbidden execution |
| ORL K2, OWNER_REQUEST_LEDGER.md:102 | MSG-FR-13 existing importer reuse + reviewed photos/brand, not rebuild | P2 draft/readback; store owns backend |
| ORL D1/D3/D5/D6, OWNER_REQUEST_LEDGER.md:43-48 | MSG-FR-10/11 preserve Back, external browser, connected accounts and honest controls | P2/P4 |
| REQ-CHT-01/02/03, master ledger:124-126 | MSG-FR-01..03; old category claim reconciled with actual Chats/Requests source | P1/P4 |
| REQ-PAY-04, master ledger:51 | MSG-FR-04 settlement isolation; commerce authority dependency | P1/P4 |
| REQ-NOT-01/02/03, master ledger:167-169 | MSG-FR-04..06; C5 keeps delivery unverified until reception proof | P1/P4 |
| REQ-ADM-02, master ledger:146 | MSG-FR-14 support names and draft ownership, no broad admin rewrite | P1/P4 |
| REQ-UUX-01..04, master ledger:156-159 | MSG-FR-16 shared layout/RTL/a11y states | P4 matrix |
| OL L005 → specs/001-connected-competition-platform/tasks.md:289 | MSG-FR-05/06 real push + KL quiet-hours, OWNER gate retained | P4 device reception |
| OL L007 → specs/002-club-chat/tasks.md:140 | MSG-FR-02 migration application + deployed member room, OWNER gate | P1/P4 |
| OL L038 → specs/004-ilwir-experience-expansion/tasks.md:406 | MSG-FR-04/14 contact mailbox reception, external gate not code absence | P4 authorized inbox evidence |
| OL L052 → specs/004-ilwir-experience-expansion/tasks.md:831 | MSG-FR-02 future created_at rejection/overwrite | P1 DB negative control |
| OL L080 → specs/006-store-commerce-operations/tasks.md:149 | MSG-FR-04/05 real email, DNS is not reception | P4 |
| OL L102 → specs/006-store-commerce-operations/tasks.md:448 | MSG-FR-13 draft/validation/approval + outbox dependency; no importer rebuild | P2/store owning lane |
| OL L111 → specs/007-launch-readiness-programme/tasks.md:116 | MSG-FR-04/07 dispatch/campaign auth sub-obligation; admin lane owns campaigns | P1 security regression |
| OL L124/L125/L128/L133 → specs/007-launch-readiness-programme/tasks.md:195,197,210,224 | MSG-FR-16 strings/RTL/identity/light-mode; broader owner polish next | P4 |
| OL L131 → specs/007-launch-readiness-programme/tasks.md:215 | MSG-FR-05 native deep-link/push/camera proof; device gate retained | P4 separate native lane |
| OL L132 → specs/007-launch-readiness-programme/tasks.md:216 | MSG-FR-08/09 snapshot backing, useful fallback, existing membership seam | P3 next 024 |
| OL L173 → specs/012-final-release-convergence/tasks.md:327 | MSG-FR-05 OG-3 device reception remains external | P4 |
| OL L174 → specs/012-final-release-convergence/tasks.md:352 | MSG-FR-04 transactional coverage map, reconcile duplicate rather than erase obligation | P1/P4 |
| OL L188 → specs/018-phase-d-v4-remediation/tasks.md:76 | MSG-FR-05/16 D-198 token persistence, D-196 stamp guard, D-195 platform preservation | P1/P4 |
| F-011/D-198, research/R1-user-evidence.md:547-560 | MSG-FR-04/05; historical failure recheck, no broad current outage assumption | P1/P4 |
| 021 FR-013/014, spec.md:189-190 | MSG-FR-07 exact admin union and scoped roles | P1 021 |
| FR-016-01/05/06; US-1/2/12, specs/016-launch-money-and-growth/spec.md:19-20,30,35-40 | MSG-FR-04/05 minute drain, bounded retry, provider ID evidence | P1/P4 verification |
| FR-016-12/20, specs/016-launch-money-and-growth/spec.md:47-50 | MSG-FR-12/13 guidance on existing store/host authority; underlying product ops owned elsewhere | P2 next guides |
- R1 repeat R3/R7/R8 remain explicit: store-from-chat guidance, device proof, working companion; none is silently marked DONE by this PRD.
- R1 C14 locale contradiction delegates root fix to PRD 01; C5/C16 remain delivery and backend-parity evidence distinctions.

## 19. Sources
- Owner primary: OWNER_REQUEST_LEDGER.md:32-48,97-109; evidence/store-first/OWNER_REQUIREMENTS_LEDGER.md:51,124-126,146,167-169.
- Original FRs: specs/016-launch-money-and-growth/spec.md:19-30,35-50; OL original task lineage in section 18.
- Historical live/local distinction: HANDOFF.md:80-98; research/R1-user-evidence.md:533-573,641-683.
- Source: src/lib/chat-inbox-pages.ts:11-50; src/lib/chats-unread-snapshot.ts:3-37; src/routes/notifications.tsx:92-115; src/lib/notify.server.ts:43-111.
- Source: src/lib/notify-admins.server.ts:31-40; src/lib/push-test.functions.ts:24-67; src/components/notifications/PushSubscribeCard.tsx:47-94.
- Source: src/components/ask-ilwir/FloatingAskPill.tsx:123-149,664-755; src/lib/ask-ilwir/actions.functions.ts:1-49; src/components/profile/ReminderCompanionCard.tsx:1-17,101-111.
- Source: src/lib/mcp-connect.functions.ts:4-117; src/routes/settings.account.connections.tsx:122-172; src/routes/ask-ilwir.connect.tsx:62-180; src/routes/connect.tsx:68-199.
- External guidance reused from research/R2-competitive-consumer.md:415-453, with research-date provenance; no fresh vendor feature certification.
- [1] WhatsApp mute: https://faq.whatsapp.com/694350718331007
- [2] Spond messages: https://help.spond.com/app/en/articles/129677-messages
- [3] Pickleheads channel controls: https://www.pickleheads.com/pro
- [4] Discord onboarding: https://support.discord.com/hc/en-us/articles/11074987197975-Community-Onboarding-FAQ
- [5] Android notification channels: https://developer.android.com/develop/ui/views/notifications/channels
- [6] Contextual push guidance: https://www.nngroup.com/articles/push-notification/
- [7] Ad placement/private communication technical policy: https://support.google.com/adsense/answer/1346295

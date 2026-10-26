# SESSION BACKLOG — sessions, session page, lineup, reviews, session articles

Scope: every session-related open item in `specs/022-launch-exit-control-and-growth/tasks.md`, the session parts of
specs 023, 007 (rows cited by 022), 004 (rows cited by 022), 018, 012, 020, and the owner requests of 2026-10-26.
Specs 024 and 025 are listed only where a row touches sessions.

Read-only pass on branch `cloud/023` (2026-10-26). Nothing was edited, staged, committed, or run: no tests, no tsc,
no build, no network, no live database. Evidence is file reads, grep, and `git log -S`. The shared worktree has
uncommitted league-lane edits (`git status`); they were not touched.

Legend.
- DONE = code present and pinned by a behaviour test (renders, calls functions with a mock client, or runs PGlite SQL).
- SOURCE-PIN = a test that only reads source text. It is weaker evidence and is labelled wherever it is the only proof.
- PARTIAL = part of the row is in code. OPEN = not in code, or no test. BLOCKED = needs an owner or infra action first.
- UNVERIFIED — needs live check = needs the live DB, the deployed domain, a device, or a browser run.

---

## 1. Summary counts

- 022 open boxes now: **188** (`grep -c '^- \[ \]'`). `docs/agentic/OPEN_TASKS_INVENTORY.md` says 191 (stale).
- 022 open rows by scope: **session-owned 22**, adjacent (session-touching, owned by another lane) **15**, out of
  session scope **151** (144 distinct labels; five labels repeat). Total 188. The out-of-scope IDs are listed in §2c.
- Session-owned status (22 rows): DONE 1 (T348, session part) · PARTIAL 4 (T238, T292, T293, T296) ·
  OPEN, code 10 (T219, T231, T237, T290, T291, T294, T295, T302, T303, T346) · OPEN, live or owner gate 4
  (T130, T131, T305, T359) · BLOCKED 3 (T276 and T311 need an owner fixture; T297 needs a multi-connection Postgres).
- Checked 022 box contradicted or unpinned: 1 (T082, SB-22, PARTIAL: the code is mostly there but no test pins it).
- New findings not on any checklist: 3 (SB-23 in-app host move; SB-24 QA rule drift; SB-25 Home counts fail above 1000 rows).
- Spec 023: 1 open box (T27, SB-27). Other 023 items: decisions SB-26, SB-34, SB-35; live or unverified SB-28, SB-29;
  test gaps SB-30, SB-31, SB-32; human review SB-33.
- Test debt: 9 session suites never executed (50 skipped tests), 2 session tests red at baseline (SB-36, SB-37).
- Owner requests 1 to 8 (§3): DONE 6 (1, 2, 3, 5, 6, 8), PARTIAL 1 (4), IN FLIGHT elsewhere 1 (7).
- Backlog rows: SB-01 to SB-38 (SB-22 is the checked T082 row; SB-07 covers two 022 rows, T276 and T311).

---

## 2. Backlog table

Status values are as defined above. "Core-contract" means `node scripts/verify-session-core-contract.cjs` plus
`src/test/session-core-contract.test.ts`: YES = the row touches session_participants, join_session, check-in or QR, or
writes sessions; CONSERVATIVE = session UI or read path only, run it anyway; NO = not session data.

| ID | Source row | Title | Status | Evidence (file:line, test) | Brief summary (details in §2b) |
|---|---|---|---|---|---|
| SB-01 | 022 T130 (tasks.md:603) | Phase C gate: review and apply migrations; session ones are 20261022095000 (session_participants grants) and 20261022097000 (session_reviews) | OPEN, live gate | spec 023 spec.md:182 says 095000 was applied live 2026-10-26, no receipt; PHASE_STATE.md:105,107 blank; T130 text says 090000-096000, HANDOFF says 090000-098000 | Coordinator read-only check via Lovable query_database, then dry run, lock_timeout 8s, apply, re-read. Core-contract YES. UNVERIFIED — needs live check |
| SB-02 | 022 T131 (tasks.md:605) | Phase D v4 lanes on the published SHA, SESSIONS lane | OPEN, live | needs Owner Publish (T001); HANDOFF 2026-10-26: container cannot reach ilwirsports.app | Owner or coordinator after Publish. No code. Error-log diff must be zero new. UNVERIFIED — needs live check |
| SB-03 | 022 T219 (tasks.md:640) = 004 T113 (004 tasks.md:220) | Co-host grant and revoke UI in `sessions_.$sessionId.settings.tsx` | OPEN, code | settings route is 137 lines, no co-host UI; server fns exist: sessions.functions.ts:3110 grantSessionCoHost, :3121 revokeSessionCoHost (cores :3036, :3082; inputs :2987-2992); no component or MCP caller (grep; `git log -S grantSessionCoHost -- src/routes` empty); session-cohost.test.ts calls the server fns with a mocked admin client (BEHAVIOUR) | Build a host-only section: list active co-hosts, grant from the participant list (display names only), revoke. Files: settings route; NEW src/components/sessions/CoHostSection.tsx; NEW src/test/session-cohost-ui.test.tsx. Core-contract YES |
| SB-04 | 022 T231 (tasks.md:652) = 004 T161 (004 tasks.md:365) | Recurrence: generate occurrences, or make the badge honest | OPEN, code + owner decision | SessionChips.tsx:303-304 shows the Weekly chip for ANY non-null recurrence_rule; sessions.new.tsx:121-128 offers Daily, Weekly, Biweekly, Monthly; label "Weekly" at src/lib/i18n.tsx:587; no occurrence generator (grep "occurrence" empty); src/test/recurring-sessions.test.ts MISSING | Map each rule to its own label; unknown rule shows "Repeats"; no rule, no chip. Files: SessionChips.tsx; src/lib/i18n.tsx (7 locales); NEW src/test/recurring-sessions.test.ts. Owner picks the label route or occurrences (Q1). Core-contract CONSERVATIVE |
| SB-05 | 022 T237 (tasks.md:658) = 004 S-X33 (004 tasks.md:752) | Restore sessions-list scroll by content id, not pixel offset | OPEN, code | router.tsx:97-104 TanStack scrollRestoration keyed by pathname+search (pixel based); _tabs.sessions.tsx:1323-1331 virtualizer on document.scrollingElement; no id anchor (grep restore/anchor empty); no test | Capture first visible card id, restore after the query settles with scrollToIndex. Files: _tabs.sessions.tsx; NEW src/lib/sessions-scroll-anchor.ts; NEW src/test/sessions-scroll-restore.test.tsx. Core-contract CONSERVATIVE |
| SB-06 | 022 T238 (tasks.md:659) = 004 S-X34 | Preserve selected filters on the sessions list (club-tab half is the club lane) | PARTIAL | filters persist: URL search (_tabs.sessions.tsx:83 validateSearch; :290-302 hydrate URL, then storage, then defaults; :338-349 persist) and localStorage key "ilwir:sessions-filters:v1" (sessions-filter-persistence.ts:25); no test imports the persistence module (grep); negative control absent | Add the missing behaviour test and the negative control only; change code only if the test fails. Files: NEW src/test/sessions-filter-persistence.test.ts. Core-contract CONSERVATIVE |
| SB-07 | 022 T276 (tasks.md:697) and T311 (tasks.md:732) = 007 T074 (007 tasks.md:309), 007 cuj-2-play.md | CUJ-2 Play: find a session, RSVP, reload, see it in upcoming | BLOCKED, owner fixture | evidence/cuj-2-play.md verdict BLOCKED ("No sessions in your area yet" near KL); signed-out refusal control PASSED; e2e/cuj-2-play.spec.ts exists | Owner seeds one open session near KL, or grants the QA member a standing test session (Q7). Then run e2e/cuj-2-play.spec.ts on the live URL. No fabricated RSVP. Core-contract NO unless RSVP code changes (then YES) |
| SB-08 | 022 T290 (tasks.md:711) = 007 T025 (007 tasks.md:131) | Host never in the participant roster; appears exactly once as Host | OPEN, contract mismatch + test missing | src/test/session-host-not-participant.test.tsx MISSING; sessions.functions.ts:1687-1707 selects all session_participants rows with no host exclusion; SessionDetailParts.tsx:476-500 ParticipantsSection has no host filter and no Host label; only SessionChips.tsx:273-274 hostPlaying chip; 007 T026/T028 [x] rely on that chip | Exclude the host row from the roster list, keep the hostPlaying chip, leave occupancy alone. Files: SessionDetailParts.tsx; sessions.functions.ts (payload flag only); NEW src/test/session-host-not-participant.test.tsx. Decision Q2. Core-contract YES |
| SB-09 | 022 T291 (tasks.md:712) = 007 T027 (007 tasks.md:133) | include_host change moves the participant count by exactly one | OPEN, suspected gap | src/test/session-include-host-count.test.ts MISSING; host seat is created only by create_session_with_host_participant (migrations 20260703165623, 20260704045941; create-time test 021-ver-sessions-waitlist-sql.test.ts:140-146); session-manage.functions.ts:455-460 writes an audit line only; no migration reacts to include_host updates (grep). So a later flip does not seat or unseat the host (UNVERIFIED by test) | Forward-only migration with a host-only SECURITY DEFINER RPC that seats or unseats the host, refuses when full, and calls lock_timeout 8s. Files: NEW supabase/migrations/<ts>_session_include_host_seat.sql; session-manage.functions.ts; NEW src/test/session-include-host-count.test.ts (PGlite). Decision Q3. Core-contract YES; coordinator applies the migration |
| SB-10 | 022 T292 (tasks.md:713) = 007 T031 (007 tasks.md:137) | Participant action sheet: each action persists across reload; refused for non-host | PARTIAL | ParticipantActionSheet.tsx:18 kinds attend, noshow, remove, refund, message, profile; server fns host-ops.functions.ts:556 markNoShow, :604 markParticipantAttended, :654 markParticipantNoShow, :711 issueManualRefund, :833 removeParticipant; host-participant-actions.test.ts is SOURCE-PIN only (readFileSync, zero behaviour); the test file named in the row is MISSING | Add behaviour tests with a mock supabaseAdmin: each action writes once; non-host throws before any read or write; refund only sets refund_requested and moves no money. Files: NEW src/test/participant-action-sheet.test.tsx; NEW src/test/host-participant-actions-behaviour.test.ts. Core-contract YES |
| SB-11 | 022 T293 (tasks.md:714) = 007 T032 (007 tasks.md:138) | Every participant action is idempotent (second run is a no-op) | PARTIAL | host-participant-actions.test.ts:84 "already-attended short-circuits" is SOURCE-PIN; test file MISSING | Run each action twice; second call adds no audit row and no notification (dedupe key). Files: NEW src/test/participant-action-idempotent.test.ts. Core-contract YES |
| SB-12 | 022 T294 (tasks.md:715) = 007 T034 (007 tasks.md:140) | Every chip corresponds to a real record | OPEN, test missing | src/test/session-chip-states.test.tsx MISSING; SessionChips.tsx derives chips from input fields (273-304); role=list at :440 | Assert each chip key has a source field in the fixture; a chip with no source fails. Files: NEW src/test/session-chip-states.test.tsx. Core-contract CONSERVATIVE |
| SB-13 | 022 T295 (tasks.md:716) = 007 T038 (007 tasks.md:144) | Post-session recap surface, mounted on Home after the session ends | OPEN, no Home mount | post-session cards mount only on the session page (sessions.$sessionId.tsx:1334 SessionMvpBanner, :1768 SessionWrapupCard, :1771 SessionReviewCard); no mount in _tabs.index.tsx or components/home (grep); git log -S SessionWrapupCard in _tabs.index.tsx empty; test MISSING | Compact PostSessionRecapCard on Home for the viewer's latest ended session (hosted or attended, within REVIEW_WINDOW_DAYS = 14, session-reviews.functions.ts:28). Files: _tabs.index.tsx; home.functions.ts; NEW src/components/sessions/PostSessionRecapCard.tsx; NEW src/test/home-post-session-recap.test.tsx. Core-contract CONSERVATIVE |
| SB-14 | 022 T296 (tasks.md:717) = 007 T039 (007 tasks.md:145); FR-016 (007 spec.md:185) | Waitlist backfill on Out with T-60 confirmation and arrival-time prompt; escalation stops at messaging | PARTIAL | promotion on leave and refund exists: sessions.functions.ts:604-640 and :1072-1079 call promote_next_waitlist_player (migration 20260823190500_atomic_waitlist_promotion.sql, row lock); host-ops.functions.ts:773, :879; RSVP "out" path rsvp.functions.ts:74-112 does its own count, select, update (no RPC; `git log -S promote_next_waitlist_player -- src/lib/rsvp.functions.ts` empty); promoted player gets "Tap to confirm" copy (rsvp.functions.ts:119); 60-minute reminder window (session-reminders.ts:67); "session-arrival" is the 3-hour reminder email (email-templates/registry.ts:45), not an arrival prompt; no T-60 waitlist confirmation and no arrival-time prompt found | Route the RSVP out path through the atomic RPC with the same graceful fallback as sessions.functions.ts:616-630. Files: src/lib/rsvp.functions.ts; NEW src/test/session-waitlist-rsvp-out.test.ts; extend src/test/session-waitlist-wire.test.ts. The T-60 confirmation and arrival prompt wait for Q4. Escalation stop: messaging only (007 spec.md:185, :268). Core-contract YES |
| SB-15 | 022 T297 (tasks.md:718) = 007 T040 (007 tasks.md:146) | Two concurrent Out events must not fill one slot twice | BLOCKED, infra | 021-ver-sessions-waitlist-sql.test.ts:249 `it.todo("BLOCKED: concurrent join and promotion ... needs disposable multi-connection Postgres")`; PGlite is single-connection; FOR UPDATE asserted only as SOURCE-PIN (sessions-cancel-waitlist-integrity.test.ts:93-97); test file MISSING | Gated multi-connection test (skipIf no SESSION_TEST_PG_URL). Files: NEW src/test/session-waitlist-backfill.test.ts. A skipped run is reported BLOCKED, never PASS. Core-contract YES. Owner or infra decision Q17 |
| SB-16 | 022 T302 (tasks.md:723) = 007 T059 (007 tasks.md:210) | AvatarTier and VerifiedTick coverage audit across chat, rosters, leaderboards, search, notifications | OPEN | evidence/identity-coverage.md MISSING; AvatarTier used in LineupPitch.tsx:196, RsvpCard, ParticipantActionSheet, SessionDetailParts, HostAttendanceOverview, ChatBubble, PlayerChip; notifications: 0 avatar references (src/components/notifications, src/routes/notifications.tsx); HomeLeaderboardCard not in the AvatarTier user list; no search component found by name | Write the audit table; code changes only where the owner approves (Q9). Files: NEW specs/007-launch-readiness-programme/evidence/identity-coverage.md. Core-contract NO |
| SB-17 | 022 T303 (tasks.md:724) = 007 T061 (007 tasks.md:212) | Public play route and guest home reachable and crawlable; nonsense path 404 | OPEN, small | play.tsx:176 robots "index, follow" and :198 canonical exist; seo-private-routes.test.ts asserts only profile noindex and robots.txt; evidence/public-crawlability.md MISSING | Add play assertions to the existing test; live 404 probe is Phase D. Files: src/test/seo-private-routes.test.ts; NEW specs/007-launch-readiness-programme/evidence/public-crawlability.md. Core-contract NO |
| SB-18 | 022 T305 (tasks.md:726) = 007 T064 (007 tasks.md:215) | Native acceptance: verified push, deep link, camera and QR on real devices | OPEN, owner-gated | evidence/native-readiness.md MISSING; needs physical devices, none in the cloud | Owner runs device tests (Q18). Worker writes the criteria doc only. Core-contract NO for the doc; YES if any QR code changes. UNVERIFIED — needs live check |
| SB-19 | 022 T346 (tasks.md:767) = 012 T087 (012 tasks.md:671) | Six-width browser matrix for the 12 session-detail cases | OPEN | e2e/session-detail-settled-states.spec.ts MISSING (other session specs exist: session-core-live, session-lock-ui-parity, sessions-typed-search); 012 row is EXTERNAL_BLOCKED on OG-8 (browser needed; spec-addendum-2026-09-16.md:227-231); CLOUD_SESSION.md §6 says Playwright can be installed in the cloud | Write the 12 cases from spec-addendum §12.4 at 320, 360, 375, 390, 430, 768. Run locally against a dev server with QA fixtures; live run after Publish. Files: NEW e2e/session-detail-settled-states.spec.ts. Core-contract NO |
| SB-20 | 022 T348 (tasks.md:769) = 018 T031 (018 tasks.md:74); sub-rows 018 T060, T061, T063 checked (018 tasks.md:102-105) | Canonicals and real 404s on /sessions/<id> (session part) | DONE (session part) | sessions.$sessionId.tsx:182 non-UUID id throws notFound; :204 definitive miss throws notFound; :207-218 self canonical; pinned by seo-ux-fixes-1008.test.ts:71-94 (SOURCE-PIN); live 404 UNVERIFIED — needs live check | Tick the 022 T348 box for the session part with this evidence. League part is the league lane; PDP part is store. Core-contract NO |
| SB-21 | 022 T359 (tasks.md:780) = 020 T033 (020 tasks.md:57) | Phase D cases D/E/F/G/P: memberships, sessions, check-in, host tools | OPEN, live | no evidence file; needs Publish; docs/agentic/bus/PHASE_D_PROMPT_WEAK_MODEL.md has session cases S23-01 to S23-15 | Owner or coordinator after Publish. No code. UNVERIFIED — needs live check |
| SB-22 | 022 T082 (tasks.md:309), checked [x] | /sessions list roles (F3), named map markers (F4), 44 px targets | PARTIAL (test pin missing; dead code) | Code: no role=list left on _tabs.sessions.tsx (grep); /sessions/map markers have role="img", aria-label, title, 44px (sessions.map.tsx:672-715, DarkLeafletMap); the F3 test (022-ux-a11y.test.tsx:319) pins SessionChips, not the tab; the F4 test (:352) pins PremiumSessionMap; 13 min-h-11 matches in _tabs.sessions.tsx (not measured). Dead code: _tabs.sessions.tsx:41 imports SessionMapView, which nothing renders (grep); showMap (:325) and mapMarkers (:607) are unused; SessionMapView.tsx is unused. bus lane docs/agentic/bus/lanes/ux.md:64,69 still says BLOCKED (stale) | Add behaviour pins for the /sessions tab list, the /sessions/map marker names and the 44 px targets. Remove the unused import and state, or restore the map (owner choice). Files: _tabs.sessions.tsx; src/test/022-ux-a11y.test.tsx; SessionMapView.tsx (delete only if unused). Core-contract CONSERVATIVE |
| SB-23 | Owner request 4 (new) | Host can move players in the app | OPEN, new | lineup.functions.ts:111-121 hostMoveLineupSpot and lineup.server.ts:618-650 hostMoveSpot (service-role RPC host_move_lineup_spot) have no component caller (grep); MCP host_move_player exists (src/lib/mcp/tools/host-move-player.ts); server tests 023-mcp-lineup.test.ts, 023-session-lineup.pglite.test.ts (BEHAVIOUR) | Host Move action on each spot, reusing PickSpotSheet selection. Files: src/components/lineup/SessionLineupBlock.tsx (host branch); NEW src/components/lineup/HostMoveSheet.tsx; NEW src/test/023-host-move-ui.test.tsx. Core-contract YES |
| SB-24 | QA rule drift (new) | Session QA detection is not one rule | OPEN, new | recap-auto.server.ts:87-89 matches only the text "[qa]" (used :120, :262); automation.server.ts:39-42, home.functions.ts:83 and src/lib/mcp/tools/admin-qa-data-cleanup.ts:53 use a wider pattern (qa-, probe, klklkk, kll+); so a public session titled "qa-..." or "probe" gets no article, yet can get a recap page in the recap sitemap or IndexNow | One shared helper used by all three. Files: NEW src/lib/session-qa.ts; recap-auto.server.ts; automation.server.ts; home.functions.ts; NEW src/test/session-qa-rule.test.ts. Core-contract CONSERVATIVE |
| SB-25 | Home counts (new, latent) | Home hosted-sessions and MVP tiles error above 1000 rows | OPEN, latent | home.functions.ts:79 COUNT_PAGE = 1000; readEveryRow :95-104 returns row_count_mismatch when rows.length differs from count; countHostedSessions :111-122 and countMvpPlayers :146-156 use it; home-proof-tiles-real-counts.test.ts covers small counts and the error path only | Count with head:true and count:exact; QA filter as title filters. Files: src/lib/home.functions.ts; extend src/test/home-proof-tiles-real-counts.test.ts. Test: 1500 rows counted shows 1500, not the error. Core-contract CONSERVATIVE |
| SB-26 | 023 T26 (tasks.md:65) and FR-005, FR-024 (spec.md:369-377) | article_status enum for review and MCP tools | PARTIAL (deviation) | get-session-review-link.ts:98 and host-request-reviews.ts:60 return session_article_status (new enum); article_status keeps the old recap meaning; FR-024 wants article_status = pending, live_noindex, live_indexed, private_draft, none; PROGRESS T26b logs the deviation as a coordinator decision | Owner decides (Q5). Keep the additive field and amend the spec, or switch and update both tools and tests. Files if switched: the two tools; 023-mcp-review-links.test.ts; 023-mcp-session-article.test.ts. Core-contract NO |
| SB-27 | 023 T27 (tasks.md:201) | Marketing email sender, footer link, test-send to self | OPEN, owner decision | PROGRESS T27 PARTIAL: consent default OFF, signed unsubscribe, List-Unsubscribe headers, separate ledger, tests 023-marketing-*.test.ts; NOT built: campaign sender, footer link, test-send; no email sent | Owner approval first (Q6). Then: sender writes to the marketing ledger only; test-send to the owner's own address only; transactional path unchanged. Core-contract NO |
| SB-28 | 023 T24 wiring; HANDOFF 2026-10-26 NOT DONE | Session-article AI pass live: pg_cron job and route verification | OPEN, live | hook src/routes/api/public/hooks/session-articles.ts exists with requireCronAuth; pg_cron job NOT added; route 404s until Publish; without the job only template articles exist, AI prose is never written | After Publish: add pg_cron every 10 minutes with the vault cron_secret (same pattern as ilwir-publish-scheduled-articles); check 401 without the secret and 200 with it; read cron.job_run_details. Core-contract NO. UNVERIFIED — needs live check |
| SB-29 | 023 migrations (HANDOFF 2026-10-26; CLOUD_SESSION.md §4) | Live state of 20261026130000, 130100, 130200, 130300, 150000 | UNVERIFIED | HANDOFF says applied and tracked via Lovable query_database; CLOUD_SESSION.md §4 says pending; no receipt in the repo | Coordinator read-only check before any further DDL; do not re-apply. Core-contract YES for 130000 (session_lineup). UNVERIFIED — needs live check |
| SB-30 | 023 T25a; FR-022 (llms.txt) | llms.txt excludes non-indexable session articles (test gap) | OPEN, small | llms[.]txt.ts:65 applies .or(excludesNonIndexableSessionArticles); no test asserts llms output (023-session-article-page.test.ts covers sitemap-articles, sitemap index, journal) | Test the route handler with a fake client: filter applied, thin slug absent. Files: NEW src/test/023-session-article-llms.test.ts. Core-contract NO |
| SB-31 | 023 T25b follow-up (PROGRESS) | Public review list capped at 50, no paging | OPEN, follow-up | session-reviews.functions.ts:351 listPublicSessionReviews, :375 .limit(50), no offset; FR-023 wants 10 per page with load-more | Add offset and limit (default 10); load-more in SessionReviewsSection. Files: src/lib/session-reviews.functions.ts; src/components/articles/SessionReviewsSection.tsx; extend 023-session-article-reviews.test.tsx. Core-contract CONSERVATIVE |
| SB-32 | 023 T16 gaps (PROGRESS) | ManageSessionSheet FormatView: no render test; 375px not checked | OPEN, test | PROGRESS T16: "no render test of ManageSessionSheet FormatView; 375px not checked" | Files: NEW src/test/023-manage-format-view.test.tsx (football and futsal lineup block only; team count 2 to 4; save path). Core-contract CONSERVATIVE |
| SB-33 | 023 T20 (PROGRESS) | Native-speaker check of machine-drafted copy | OPEN, human | 135 keys machine-drafted in ms, ar, id, tr, ur, fr; priority ar and ur; Qibla and prayer matchday label | Owner or native reviewer (Q10). No worker change except fixes after review. Core-contract NO |
| SB-34 | 023 T15, T20 (PROGRESS) | WhatsApp list labels are English only | OPEN, decision | PROGRESS T20: whatsapp-list.ts labels not translated ("Venue:", "Open spots:", "Join:" at whatsapp-list.ts:48-60) | Owner decides (Q11). Core-contract NO |
| SB-35 | 023 T05, T23, T25; R5; FR-021 | Ended-state footer kept; host display label in article facts; AI-calls gating; main CTA position | DONE, with owner questions | T05: SiteFooterLinks kept (19 real links), empty gap removed (R5); T23: facts carry only the public host display label (session-article/facts.ts:240-241) and no attendee identities; AiConfirmCallsPanel.tsx:222-225 gates on the global flag ai_calls; the main CTA is a sticky bottom bar (SessionDetailActionBar.tsx, StickyBottomLayout variant cta) | Decisions Q12 to Q16. No code unless the owner decides. Core-contract NO |
| SB-36 | 023 PROGRESS baseline | Session suites never executed (skipped) | OPEN, infra | 9 files, all skipped at baseline, 50 tests: session-access-realtime (1), session-detail-cta (4), session-detail-hook-order (2), session-detail-projection-postgres (6), session-invite-flows (8), session-invite-revoke-flows (5), session-unlock-matrix (12), sessions-authorized-qr-path-postgres (5), sessions-effective-privilege-postgres (7) | Needs a disposable Postgres (Q17) and the test env. Do not delete the skips. Core-contract YES (QR and privilege suites) |
| SB-37 | 023 PROGRESS baseline | Session tests red at baseline | OPEN, test debt | session-grant-boundary.test.ts: 1 failed, 5 passed (scanner test timed out at 30 s); rls-session-chat-lifecycle.test.ts: hook timed out at 10 s | Find the root cause. Do not raise timeouts to hide it. Core-contract YES |
| SB-38 | Owner request 7 (HANDOFF 2026-10-26, in flight) | Review marks attendance for a joined player | IN FLIGHT elsewhere; not in this worktree | no migration 20261026160000 on disk; no uncommitted diff (git status); no session_attendance_claims in git history; current gate session-reviews.functions.ts:78-83 requires status attended plus attended_at (QR), else qr_verified_attendance_required; HANDOFF: XP NONE | Not duplicated here. Owner decides Q8 before merge. Core-contract YES when it lands |

Adjacent rows (session-touching, owned by another lane; not counted in the session 22):

| ID | Title | Owner lane | Why it touches sessions |
|---|---|---|---|
| T132 | TestSprite on live URL across every CUJ | Phase D | includes session CUJs |
| T201 | Six-width audit of changed customer and admin surfaces | UI | includes the session page |
| T242 | Message with a future timestamp (S-Y09) | chat | if the message is session chat it becomes a session row; table not confirmed (UNVERIFIED) |
| T266 | Email delivery unverified (S-X03) | notifications | session emails |
| T275 | Prayer times one minute late (S-G09) | worship | Matchday info shows prayer times |
| T278 | Bottom nav at most five items at 375 px (S-U01) | app shell | Sessions is a tab |
| T279 | Measure every tab-bar route (S-U07) | app shell | Sessions is a tab |
| T298 | Hardcoded strings on the seven main tabs (T051) | i18n | Sessions tab |
| T299 | RTL route by route at 375 px (T053) | i18n and UI | Sessions tab |
| T300 | XP sources need a real rule (T056) | XP | the review "+10 XP" promise (SessionReviewCard.tsx:68-72) must match the trigger |
| T304 | Structured data, sitemap, canonical on public routes (T062) | SEO | sessions sitemap (sitemap-sessions[.]xml.ts) |
| T307 | Light-mode parity on the seven main tabs (T066) | UI | Sessions tab |
| T318 | Synthetic transaction per CUJ after each publish (T086) | release | includes CUJ-2 |
| T337 | Device push proof (OG-3) | notifications | session reminders |
| T360 | Phase D I and N cases incl. native external-open | Phase D | QR and native paths |

Out of session scope (151 open rows; no session owner needed). Listed by ID in §2c.

---

## 2b. Briefs

Each brief is written for a weaker worker. Run lanes in §5 order. Write the failing test first, then the fix. Never
weaken a test, never delete a skip, never add a dependency (022 rules), never message the Lovable agent.

**SB-01 (T130), SB-02 (T131), SB-21 (T359), SB-18 (T305), SB-07 (T276, T311), SB-28, SB-29, SB-33, SB-34, SB-38**
These are owner or coordinator gates, not worker lanes. Steps are in §4 and §5.

**SB-03 Co-host UI.**
- Goal: the host can grant and revoke co-hosts from the settings page.
- Steps: (1) read `src/lib/sessions.functions.ts` lines 2987-2992 for the input shape of `GrantSessionCoHostInput` and `RevokeSessionCoHostInput`; (2) read `supabase/migrations/20260904030200_session_co_hosts.sql` for the table and the SELECT policy before reading co-hosts in the UI; (3) in `sessions_.$sessionId.settings.tsx` render `<CoHostSection sessionId isHost>` only when `isHost` is true; (4) `CoHostSection` lists active co-hosts (no phone, no email), offers "Add co-host" from the participant list (display names), and "Remove" for each; (5) call `grantSessionCoHost` and `revokeSessionCoHost` with `useServerFn`; show the server message on refusal.
- Files: `src/routes/sessions_.$sessionId.settings.tsx`; NEW `src/components/sessions/CoHostSection.tsx`; NEW `src/test/session-cohost-ui.test.tsx`.
- Acceptance: host sees the section; non-host sees nothing; grant then revoke calls the server fn with the right ids; a refusal shows its message.
- Risks: a co-host can scan check-ins, so the grant control must never render for a co-host. Do not show user ids or contact fields.
- Core-contract: YES. Lane L6.

**SB-04 Recurrence label (and owner choice).**
- Goal: the badge says exactly what the rule is.
- Steps: (1) in `SessionChips.tsx` replace the single `sessions.chip.weekly` push (about line 303) with a mapping from the rule string: `FREQ=DAILY` → daily, `FREQ=WEEKLY` → weekly, `FREQ=WEEKLY;INTERVAL=2` → biweekly, `FREQ=MONTHLY` → monthly, any other non-empty rule → repeats; (2) add the new keys to `src/lib/i18n.tsx` for all seven locales (en, ms, ar, id, tr, ur, fr), mark machine-drafted ones for native review; (3) if the owner chooses occurrences instead (Q1), stop and write a separate brief.
- Files: `src/components/sessions/SessionChips.tsx`; `src/lib/i18n.tsx`; NEW `src/test/recurring-sessions.test.ts`.
- Acceptance: each rule string maps to its label; no rule, no chip; the i18n no-missing-keys test stays green.
- Core-contract: CONSERVATIVE. Lane L2.

**SB-05 Sessions-list scroll by content id.**
- Goal: returning from a session card lands on the same card after data settles.
- Steps: (1) give each card `data-session-id`; (2) on leaving the list (pagehide, route change) store the first visible card id in `sessionStorage` under a key that includes the filter search string; (3) after the query settles (`isSuccess` and `list.length > 0`), find the index of that id and call the virtualizer's `scrollToIndex(index, {align:"start"})`; (4) guard every `window` and `sessionStorage` access with try/catch; (5) respect `prefers-reduced-motion` (no smooth scroll); (6) leave `scrollRestoration` for other routes alone.
- Files: `src/routes/_tabs.sessions.tsx`; NEW `src/lib/sessions-scroll-anchor.ts`; NEW `src/test/sessions-scroll-restore.test.tsx`.
- Acceptance: 30 cards, open card 18, return, card 18 is in the viewport after the data loads. Negative control: a different filter key does not restore it.
- Risks: virtualizer timing, SSR, the TanStack pixel restore running first. Test the order.
- Core-contract: CONSERVATIVE. Lane L3.

**SB-06 Filter persistence test.**
- Goal: pin the behaviour that already exists.
- Steps: (1) write the test with a memory router or history: set a sport filter and a fee filter, open a session, go back; (2) assert the same filters; (3) clear `localStorage`, reload the same URL, assert the URL filters still apply.
- Files: NEW `src/test/sessions-filter-persistence.test.ts`. Change code only if the test fails.
- Acceptance: both assertions pass. Negative control: an empty URL and empty storage give default filters.
- Core-contract: CONSERVATIVE. Lane L1.

**SB-08 Host not in the roster.**
- Goal: the roster lists players; the host appears once, as Host (chip).
- Steps: (1) in `SessionDetailParts.tsx` `ParticipantsSection` filter out the row whose `user_id` equals the session `host_id` before building the roster; the host chip is already shown by `SessionChips` (hostPlaying); (2) keep the participants payload unchanged except an added `host_id` field in `sessions.functions.ts` (around 1687-1707) if the component needs it; do not change any seat or count; (3) write the test first.
- Files: `src/components/sessions/SessionDetailParts.tsx`; `src/lib/sessions.functions.ts` (payload only); NEW `src/test/session-host-not-participant.test.tsx`.
- Acceptance: host playing: roster shows N players, no host row, hostPlaying chip once. Host not playing: no host chip, roster unchanged.
- Risks: occupancy and capacity must not change (SB-09 owns counts). Q2 must be answered first.
- Core-contract: YES. Lane L8 (after L7).

**SB-09 include_host seat sync.**
- Goal: flipping include_host changes the number of seated players by exactly one.
- Steps: (1) write the PGlite test first (`src/test/session-include-host-count.test.ts`): create a session with include_host false, flip on, assert one more seated; flip off, assert one fewer; a full session refuses the flip; (2) write a forward-only migration `supabase/migrations/<timestamp>_session_include_host_seat.sql` with a SECURITY DEFINER function `set_session_include_host(p_session_id uuid, p_include_host boolean)`: host-only check, `SET search_path = pg_catalog, public`, `SET lock_timeout = '8s'`, REVOKE from PUBLIC and anon, GRANT to authenticated; it inserts or deletes the host's `session_participants` row (status joined) and updates `sessions.include_host`; (3) in `session-manage.functions.ts` call the RPC when `include_host` changes instead of a plain update (around lines 455-460).
- Files: NEW migration; `src/lib/session-manage.functions.ts`; NEW `src/test/session-include-host-count.test.ts`.
- Acceptance: as above; a non-host call is refused; audit row written.
- Risks: session_participants writes. Never ALTER its column grants (migration 20261022095000 narrowed them). The coordinator applies the migration with a dry run first.
- Core-contract: YES. Lane L8. Decision Q3 first.

**SB-10 Action sheet tests.**
- Goal: prove each host action persists, and that a non-host is refused before any read or write.
- Steps: (1) read `src/lib/host-ops.functions.ts` functions markNoShow, markParticipantAttended, markParticipantNoShow, issueManualRefund, removeParticipant; (2) mock `supabaseAdmin` and the auth middleware; (3) for each: assert one write, the returned status, and that a non-host call throws before any call to `from`; (4) for `issueManualRefund`: assert it sets `refund_requested` only and calls no payment-provider function.
- Files: NEW `src/test/participant-action-sheet.test.tsx` (render the sheet, click each action, assert the server fn called); NEW `src/test/host-participant-actions-behaviour.test.ts`.
- Acceptance: all six kinds covered; the refund case moves no money.
- Core-contract: YES. Lane L9.

**SB-11 Idempotency tests.**
- Goal: a second identical action is a no-op.
- Steps: for each host action, call it twice with the same input against a mock that reflects the first write; assert the second returns the same result, adds no second audit row, and adds no second notification (dedupe key).
- Files: NEW `src/test/participant-action-idempotent.test.ts`.
- Core-contract: YES. Lane L9.

**SB-12 Chip-state tests.**
- Goal: no chip without a source field.
- Steps: build one fixture per chip group from `SessionChips.tsx` input type; assert the chip renders only when its source field is present; assert the label text.
- Files: NEW `src/test/session-chip-states.test.tsx`.
- Core-contract: CONSERVATIVE. Lane L2.

**SB-13 Home recap card.**
- Goal: after a session ends, Home shows the viewer a recap and review link.
- Steps: (1) in `home.functions.ts` add a viewer-scoped read: the most recent ended session where the viewer is host or has `attended` status, ended within `REVIEW_WINDOW_DAYS` (14); select only the session id, title, slug, end time, role; (2) `PostSessionRecapCard` shows the title, a link to `/session/<slug>/review`, and a link to `/sessions/<id>/recap`; (3) mount in `_tabs.index.tsx`; hidden when none.
- Files: `src/routes/_tabs.index.tsx`; `src/lib/home.functions.ts`; NEW `src/components/sessions/PostSessionRecapCard.tsx`; NEW `src/test/home-post-session-recap.test.tsx`.
- Acceptance: card shows for the latest ended session; hidden when none; never another person's name or data.
- Core-contract: CONSERVATIVE (read-only). Lane L4.

**SB-14 RSVP out path uses the atomic promotion.**
- Goal: every leave path promotes through the same locked RPC.
- Steps: (1) in `src/lib/rsvp.functions.ts` replace the block at about lines 74-112 (count, select, update to joined) with `admin.rpc("promote_next_waitlist_player", { p_session_id })`, copying the graceful fallback codes (PGRST202, 42883, 42704) from `sessions.functions.ts:616-630`; (2) keep the existing notification (`waitlist_promoted`), using the id the RPC returns; (3) write `src/test/session-waitlist-rsvp-out.test.ts` first: the RPC is called once; no `count` or `update` on `session_participants` in that path; the notification is sent once.
- Files: `src/lib/rsvp.functions.ts`; NEW `src/test/session-waitlist-rsvp-out.test.ts`; extend `src/test/session-waitlist-wire.test.ts`.
- T-60 confirmation and arrival prompt: do not build yet. Q4 needs the owner's spec text first. Escalation stop (007 spec.md:185, :268): messaging only (push, in-app, email through the existing pipeline); no player-facing calls; quiet hours and notification caps apply.
- Core-contract: YES. Lane L7.

**SB-15 Concurrency test (blocked).**
- Goal: prove two concurrent promotions for one free seat promote one player.
- Steps: (1) write `src/test/session-waitlist-backfill.test.ts` with `describe.skipIf(!process.env.SESSION_TEST_PG_URL)`; (2) open two pooled connections with a Postgres client already in package.json; seed one free seat and two waitlisted players; (3) run two `promote_next_waitlist_player` calls at once; assert exactly one `joined` promotion and one unchanged waitlist row.
- Files: NEW `src/test/session-waitlist-backfill.test.ts`.
- Acceptance: with the env var set, one promotion; without it, the suite reports skipped. Report skipped as BLOCKED, never PASS.
- Core-contract: YES. Lane L7 (test only). Infra decision Q17.

**SB-16 Identity audit.**
- Goal: a written table of where AvatarTier and VerifiedTick appear and do not.
- Steps: list each surface in chat, rosters, leaderboards, search, and notifications; for each record file:line and yes/no for AvatarTier and VerifiedTick; write the table to the evidence file.
- Files: NEW `specs/007-launch-readiness-programme/evidence/identity-coverage.md`.
- Code changes only after Q9 is answered.
- Core-contract: NO. Lane L12.

**SB-17 Play route test.**
- Goal: pin the play route as indexable and canonical.
- Steps: in `src/test/seo-private-routes.test.ts` read `src/routes/play.tsx` and assert `"index, follow"` and the canonical href; write the evidence file for the live 404 probe as Phase D.
- Files: `src/test/seo-private-routes.test.ts`; NEW `specs/007-launch-readiness-programme/evidence/public-crawlability.md`.
- Core-contract: NO. Lane L1.

**SB-19 Six-width matrix.**
- Goal: the 12 session-detail cases render with no horizontal scroll and a settled state at each width.
- Steps: (1) read the 12 cases in `specs/012-final-release-convergence/spec-addendum-2026-09-16.md` §12.4; (2) write `e2e/session-detail-settled-states.spec.ts` with Playwright, one test per case per width (320, 360, 375, 390, 430, 768); (3) assert `scrollWidth <= clientWidth`, no console error, the settled state text; (4) run locally against a dev server with QA fixtures (`npx playwright install chromium` once per session, CLOUD_SESSION.md §6); do not run against the live URL until Publish.
- Files: NEW `e2e/session-detail-settled-states.spec.ts`.
- Core-contract: NO. Lane L12.

**SB-22 Sessions tab and map pins; dead code.**
- Goal: pin what is built; remove what is dead.
- Steps: (1) add a render test that the Sessions tab list has no `role="list"` with non-listitem children; (2) add a source-plus-render pin that `/sessions/map` markers have `role="img"` and an aria-label; (3) measure nothing live; (4) in `_tabs.sessions.tsx` remove the unused `SessionMapView` import (line 41), and either remove `showMap` (line 325, persisted at 349 and 384) and `mapMarkers` (line 607) or wire them to a real map (owner choice, Q16 family); (5) delete `SessionMapView.tsx` only if nothing imports it.
- Files: `src/routes/_tabs.sessions.tsx`; `src/test/022-ux-a11y.test.tsx`; `src/components/sessions/SessionMapView.tsx` (delete only if unused).
- Acceptance: the new pins pass; grep shows no unused import.
- Core-contract: CONSERVATIVE. Lane L3.

**SB-23 In-app host move.**
- Goal: a host can move a player to another team or position from the lineup.
- Steps: (1) in `SessionLineupBlock.tsx` add a host-only Move action per spot; (2) `HostMoveSheet` reuses the team and slot picker from `PickSpotSheet` (team tabs, pitch slot list); (3) call `hostMoveLineupSpot` (lineup.functions.ts:111); show SLOT_TAKEN as "Just taken — pick another" (reuse the existing copy key); (4) write the test first: host sees Move; non-host never; SLOT_TAKEN message; the server fn is called with the right ids.
- Files: `src/components/lineup/SessionLineupBlock.tsx`; NEW `src/components/lineup/HostMoveSheet.tsx`; NEW `src/test/023-host-move-ui.test.tsx`.
- Risks: the player is already notified by the server ("Your host moved you"). Do not add a second notification.
- Core-contract: YES. Lane L10.

**SB-24 One QA rule.**
- Goal: the same session titles are QA in recap, article, home, and admin.
- Steps: (1) create `src/lib/session-qa.ts` exporting one pattern (the wider one used by automation.server.ts:39-42, with the `is_qa` and `qa` flags) and `isQaSessionRow(row)`; (2) replace the local rules in `recap-auto.server.ts:87-89`, `automation.server.ts:39-42`, and `home.functions.ts:83-85`; (3) write `src/test/session-qa-rule.test.ts`: "[QA] x", "qa-test", "probe run", "klklkk" are QA; "Qatar futsal night" is not; (4) check `src/test/022-rv-recap-sitemap.test.ts` stays green, since a stricter rule can drop recap pages from the sitemap.
- Files: NEW `src/lib/session-qa.ts`; `src/lib/recap-auto.server.ts`; `src/lib/session-article/automation.server.ts`; `src/lib/home.functions.ts`; NEW `src/test/session-qa-rule.test.ts`.
- Core-contract: CONSERVATIVE. Lane L5 (after L4).

**SB-25 Home counts above 1000 rows.**
- Goal: counts stay correct when the table exceeds PostgREST's default page.
- Steps: (1) in `home.functions.ts` replace `readEveryRow` for the hosted-sessions count and the MVP distinct count with a count query (`select("id", {count:"exact", head:true})`); (2) express the QA exclusion as title filters in the query, or keep the count and document the gap; (3) test first: a count of 1500 with 1000 returned rows shows 1500, not the error.
- Files: `src/lib/home.functions.ts`; extend `src/test/home-proof-tiles-real-counts.test.ts`.
- Risks: the MVP count is a distinct count over two tables; a head count cannot dedupe. Keep the distinct logic and document it, or add an RPC (forward-only migration, owner approval).
- Core-contract: CONSERVATIVE. Lane L4.

**SB-26 article_status (owner decision).** Keep `session_article_status` and amend FR-024 in spec.md, or switch `article_status` to the FR-005 enum (breaking change; grep consumers first). Tests if switched: `023-mcp-review-links.test.ts`, `023-mcp-session-article.test.ts`. Core-contract NO.

**SB-27 Marketing email (owner decision, Q6).** Do not build a sender before approval. If approved: a sender that writes only to the marketing ledger, test-send to the owner's own address only, no campaign send; a test proving the transactional path is untouched. Core-contract NO.

**SB-30 llms.txt test.** Call the route handler of `src/routes/llms[.]txt.ts` with a fake client returning one indexable and one thin session article; assert the `.or` filter is applied and only the indexable slug appears. Files: NEW `src/test/023-session-article-llms.test.ts`. Core-contract NO. Lane L1.

**SB-31 Review list paging.** Add `offset` and `limit` (default 10) to `listPublicSessionReviews` (session-reviews.functions.ts:351, :375); a load-more control in `SessionReviewsSection`; test: a second page loads; empty and error states kept. Files: the function file; `src/components/articles/SessionReviewsSection.tsx`; extend `023-session-article-reviews.test.tsx`. Core-contract CONSERVATIVE. Lane L11.

**SB-32 FormatView test.** Render `ManageSessionSheet` format step for football and futsal: lineup block shown; team count 2 to 4; saving calls the server fn. Check 375 px by a render with a narrow viewport class if the test harness allows; otherwise state UNVERIFIED. Files: NEW `src/test/023-manage-format-view.test.tsx`. Core-contract CONSERVATIVE. Lane L1.

**SB-36 Skipped suites.** Only after Q17 is answered: provide a disposable Postgres URL in the test environment; unskip nothing by editing the skip guard; run each of the 9 files and record pass or fail. Core-contract YES.

**SB-37 Red tests.** Reproduce `session-grant-boundary.test.ts` (scanner test) and `rls-session-chat-lifecycle.test.ts` (hook timeout) on their own; read the slow call; fix the cause (for example an unbounded query). Do not change timeouts. Core-contract YES.

---

## 2c. Out-of-scope open rows (151)

Grouped by owner (144 distinct labels, 151 lines). Store: T200, T203, T204, T205, T254-T265, T267-T274, T277, T280, T281, T326-T333, C2-06, C2-07. Teams and clubs: T210-T218, T220-T228, T234-T236, T239-T241, T282-T289, C3-E-e, C3-E-f, C3-E-g, C3-E-h, C3-E-i, C3-E1. Admin: T320-T323. Payments, HitPay and CI: T247-T253. XP, rating and chat: T244-T246, T301, T306. Baseline and research: T202, T206-T209, T232. Release, legal and CUJ gates: T001, T229, T230, T233, T243, T308-T310, T312-T317, T319, T324, T325, T334-T336, T338-T345, T347, T349-T358, T361. Infra and decisions: C3-A, C3-B, C3-C, DEC-2, DEC-3, Migration, Section.
Two out-of-scope rows touch session-adjacent data and are noted, not owned: `T316` (CUJ-8 worship; shares prayer data with Matchday info, see T275) and `T308` (final report format).
Full list (as in tasks.md): T001 T200 T202 T203 T204 T205 T206 T207 T208 T209 T210 T211 T212 T213 T214 T215 T216 T217 T218 T220 T221 T222 T223 T224 T225 T226 T227 T228 T229 T230 T232 T233 T234 T235 T236 T239 T240 T241 T243 T244 T245 T246 T247 T248 T249 T250 T251 T252 T253 T254 T255 T256 T257 T258 T259 T260 T261 T262 T263 T264 T265 T267 T268 T269 T270 T271 T272 T273 T274 T277 T280 T281 T282 T283 T284 T285 T286 T287 T288 T289 T301 T306 T308 T309 T310 T312 T313 T314 T315 T316 T317 T319 T320 T321 T322 T323 T324 T325 T326 T327 T328 T329 T330 T331 T332 T333 T334 T335 T336 T338 T339 T340 T341 T342 T343 T344 T345 T347 T349 T350 T351 T352 T353 T354 T355 T356 T357 T358 T361 C2-06 C2-07 C3-B C3-C C3-E-e C3-E-f C3-E-g C3-E-h C3-E-i C3-A DEC-2 DEC-3 Migration Section C3-E1.
(151 open lines are 144 distinct labels: C3-B and C3-C each appear three times, and C3-E-e, C3-E-h and C3-E-i twice, in tasks.md. The count is per line.)

Note for league lane: C3-E-e (season-wide player removal with a refund question) has a session analogue (`host_remove_player`,
MCP) and the same refund rule: a paid removal asks the refund question, and `issueManualRefund` never moves money.

---

## 3. Owner request verification (2026-10-26)

| # | Request | Verdict | Code evidence (file:line) | Test that pins it (kind) | Gap |
|---|---|---|---|---|---|
| 1 | Session article created automatically on create; AI prose via Lovable AI gateway from the session's own facts; failure classification and backoff | DONE in code; live AI pass UNVERIFIED | sessions.functions.ts:379-390 (non-critical hook calls createSessionArticleBestEffort, used by app and MCP via createSessionCore); automation.server.ts:135-160 (template article inserted as published or draft, ai_status pending); :303-307 (gateway https://ai.gateway.lovable.dev/v1/chat/completions, model google/gemini-2.5-flash, LOVABLE_API_KEY); :23-28 (aiStatusReason: 402 credits_exhausted, 429 rate_limited, 401/403 gateway_auth, other gateway_failed); :10-11 (MAX 5 attempts, retry delays 60/180/360/720 min); :472-473 (retries_exhausted terminal until facts change); facts.ts:240-241 | 023-session-article-create.test.ts (create gives one article; article failure keeps session; private gives draft; QA gives none; hook 401 without secret; AI failure keeps template) BEHAVIOUR (mock DB); 023-session-article-indexing.test.ts:227-296 (402 credits_exhausted, future retry, retries_exhausted after 5 attempts) BEHAVIOUR (fake PostgREST) | Cron not added (SB-28): AI prose is never written until it is; UNVERIFIED — needs live check |
| 2 | After the session ends a review link appears (host share and player surface) and is shareable to WhatsApp | DONE | SessionReviewCard.tsx:40-50 (story lookup, lazy import), :61-63 (review URL uses slug when present; wa.me link), :68-72 (XP promise only when hasVerifiedCheckIn), :74-79 (copy), :113-119 (WhatsApp button); mounted sessions.$sessionId.tsx:1771-1777 (ended = past and not cancelled) | 023-review-card.test.tsx:60-135 (not shown before end; +10 XP only with verified check-in; host link without XP; copy and wa.me carry the same link; story link null-safe) BEHAVIOUR | Browser check UNVERIFIED |
| 3 | Session story articles indexable only with unique content (sessionArticleIndexable); IndexNow pinged once per URL; sitemap and llms.txt exclude non-indexable; AdSense slot hidden on noindex | DONE; llms test gap | gates.ts:104-144 (readiness at least 60; near-duplicate under 0.35; private, cancelled, QA rejected; signal: verified check-in with 3 consented reviews, or host write-up 150+ words with a photo, or venue with 3 past sessions); automation.server.ts:634-660 (IndexNow once via indexnow_submitted_at, max 3 attempts); visibility.ts:35-37; sitemap-articles[.]xml.ts:22; sitemap[.]xml.ts:50; journal.functions.ts:122; llms[.]txt.ts:65; AdSlot.tsx:53-54 (noindex story hides slot); blog.$slug.tsx:99-102 (robots noindex,follow) | 023-session-article-pure.test.ts (gates) BEHAVIOUR; 023-session-article-indexing.test.ts:301-335 (IndexNow once) BEHAVIOUR; 023-session-article-page.test.ts:215-310 (exact filter; sitemap-articles and sitemap index behaviour; journal) BEHAVIOUR; 023-session-article-ads.test.tsx:45-80 (no ad unit on noindex) BEHAVIOUR | llms.txt exclusion has no test (SB-30) |
| 4 | Premium lineup pitch: photos in membership tier rings; tap a spot to take, unbook (release) or confirm; host can move players; formations (futsal GK + 1-2-1, football 4-3-3); WhatsApp list; payment tick rule | PARTIAL | Tier rings: LineupPitch.tsx:8-13 and :196-200 (AvatarTier, initial fallback). Take and confirm: PickSpotSheet.tsx:92-140 (join+claim or claim; SLOT_TAKEN). Release: SessionLineupBlock.tsx:184-207 then lineup.server.ts:426-434 then migration 20261026150000_lineup_release_spot.sql:8-48. Host move: lineup.functions.ts:111-121 and lineup.server.ts:618-650 (server only; no UI caller). MCP: host-move-player.ts. Formations: formations.ts:65 and :231-237 (futsal 5v5 = GK + 1-2-1; football 11v11 = 4-3-3). WhatsApp: whatsapp-list.ts:47-61; YoureInSheet.tsx:141; HostToolsSection.tsx:30. Tick: payment-tick.ts (FR-014 table, coordinator decision on needs_review) | Avatar rings: 023-lineup-pitch.test.tsx:310-390 BEHAVIOUR. Release: 023-lineup-server.test.ts:779-808 BEHAVIOUR (mock); 023-session-lineup.pglite.test.ts BEHAVIOUR (22 tests). Formations: 023-formations.test.ts BEHAVIOUR. WhatsApp: 023-whatsapp-list.test.ts (snapshot, no phone or email, wa.me encoding). Tick: 023-payment-tick.test.ts BEHAVIOUR (13 tests). Host move: server tests only (023-mcp-lineup.test.ts) | Host move UI missing (SB-23). Path deviation: spec FR-016 names src/components/sessions/lineup/, code is src/components/lineup/ (doc only) |
| 5 | Home tiles show real hosted-session and MVP counts | DONE; latent bug | home.functions.ts:111-122 (countHostedSessions: public, non-cancelled, non-QA, any status); :146-156 (countMvpPlayers: distinct session MVP awards plus tournament MVPs; league votes excluded); _tabs.index.tsx:781-782 (GlobalProofTiles fed by stats) | home-proof-tiles-real-counts.test.ts:131-200 BEHAVIOUR (mock); 021-home-tile-public-count.test.tsx | Above 1000 rows the tile shows the error state (home.functions.ts:79, :95-104) (SB-25) |
| 6 | /sessions tab always shows a host or create button (FAB, header pill, empty-state CTA) | DONE in code; browser UNVERIFIED | _tabs.sessions.tsx:1070 `<SessionsCreateFab hidden={filterSheetOpen}>` (hidden only by the filter sheet); :721 `<HostSessionPill />`; HostSessionCta at :1408, :1442, :1481, :1566 (non-error empty branches); commit 61e22212f (7 files, 531 insertions) | 023-sessions-host-cta.test.tsx:80-260: FAB rules and pill and CTA render (BEHAVIOUR); motion-gate checks are SOURCE-PIN | Never rendered in a browser at 375 px, RTL or reduced motion (HANDOFF). UNVERIFIED — needs live check |
| 7 | Review marks attendance for a joined player | IN FLIGHT elsewhere; not in this worktree | Not on disk: no migration 20261026160000; no uncommitted diff; no session_attendance_claims in git history. Current gate: session-reviews.functions.ts:78-83 requires status attended and attended_at (QR), else qr_verified_attendance_required | None yet | Not duplicated here. Conflict to resolve: AGENTS.md says attendance is QR-backed; see Q8 |
| 8 | Session page grouped and clear: HowThisSessionWorks, MatchdayInfo, HostToolsSection, SessionReviewCard | DONE in code; visual UNVERIFIED | sessions.$sessionId.tsx:1337 hero; :1644 HowThisSessionWorks (not for past sessions); :1646-1660 participants or lineup; :1705-1764 MatchdayInfo (collapsed by default: MatchdayInfo.tsx:12); :1766-1777 reviews and SessionReviewCard; :1800-1932 HostToolsSection (HostToolsSection.tsx:22 returns null unless host); :1854 AI calls (panel returns null unless global flag, AiConfirmCallsPanel.tsx:222-225); HowThisSessionWorks.tsx:20-28 (localStorage with try/catch). "Explore the network" is absent from the session page; the guest preview titles its link graph "Connected on ILWIR" (PublicSessionPreview.tsx:215-216). Main CTA is a sticky bottom bar (SessionDetailActionBar.tsx) | 023-session-page-order.test.tsx:293-370 BEHAVIOUR (order array hero, how-it-works, participants, matchday, reviews; host tools hidden for player and shown for host; guide dismiss; R3 flag); 023-ended-session-state.test.tsx BEHAVIOUR (4 tests) | 375 px and visual check UNVERIFIED — needs live check; CTA position is Q15 |

---

## 4. Questions for the owner

Each answer unblocks named rows. Recommendations are marked (rec).

- Q1 (SB-04) Recurrence: an honest label per rule now (rec), or generate future occurrences (new table and cron, larger)?
- Q2 (SB-08) In the participant roster, the host appears only as the Host chip, not as a row (rec), or the host row shows with a Host badge?
- Q3 (SB-09) Does include_host count the host toward capacity and seat or unseat the host on change (rec, matches FR-013 and contract C1), or is it display only? If it seats: refuse the change when the session is full (rec).
- Q4 (SB-14) Build the T-60 confirmation and the arrival-time prompt for waitlist promotion now? If yes, send the exact copy and timing. Confirm the escalation stop: messaging only (push, in-app, email), no player-facing calls (007 spec.md:185, :268), quiet hours and caps apply (rec).
- Q5 (SB-26) article_status: keep the additive session_article_status (rec; no consumer breaks), or switch article_status to the FR-005 enum?
- Q6 (SB-27) Marketing email: approve a campaign sender now, with a test-send to your own address only and no campaign send (rec: approve the sender code, no send), or defer past launch?
- Q7 (SB-07) CUJ-2 fixture: seed one open session near KL, or grant the QA member a standing test session (rec)?
- Q8 (SB-38, owner request 7) Review-claimed attendance: confirm it is a separate, non-QR record that never validates a session, never grants XP (HANDOFF: XP NONE), and never feeds attendance counts. AGENTS.md requires QR-backed attendance; the owner must accept the exception in writing before the migration lands.
- Q9 (SB-16) Identity rings: should notifications and the Home leaderboard get AvatarTier rings (rec: notifications no, leaderboards yes)?
- Q10 (SB-33) Who is the native-speaker reviewer for ms, ar, id, tr, ur, fr (session, lineup, review strings)? Priority: ar and ur.
- Q11 (SB-34) WhatsApp list text: keep English labels (rec: it is a group message), or translate the labels?
- Q12 (SB-35) Ended session pages: keep the global footer links (rec: SEO links), or remove them on session pages?
- Q13 (SB-35) Article facts show the host's public display name (facts.ts:240-241). Confirm this is acceptable (FR-021 says yes; T23 shorthand said no names).
- Q14 (SB-35) AI Confirm Calls: keep the global feature flag as the only gate (current, AiConfirmCallsPanel.tsx:222-225), or add the per-session ai_calls_enabled rule from FR-006?
- Q15 (SB-35) Main action: keep the sticky bottom bar (current, rec: it is always visible), or move it after the hero in document order (FR-007 item 2)?
- Q16 (SB-35) While the receipt check is queued or running, the payment tick reads "Payment check needed" (payment-tick.ts). Keep (rec: no false pass), or add a neutral "Checking receipt" label?
- Q17 (SB-15, SB-36, SB-37) Approve a disposable Postgres (CI service container or a provided URL) for the multi-connection test and the 9 skipped suites?
- Q18 (SB-18, SB-28, SB-29) Owner device tests (push, deep link, camera and QR); approval to add the pg_cron job for session articles after Publish; approval for the coordinator's read-only migration-state check.
- Q19 (T001, SB-02, SB-21) Owner Publish is the prerequisite for every live row. Nothing in this backlog goes live before it.

---

## 5. Suggested worker lanes

Rules: one active writer in this worktree (AGENTS.md). Run the lanes sequentially, in this order. Parallel work only in isolated git worktrees. After each lane: run the focused tests named in the lane, then `node node_modules/typescript/bin/tsc --noEmit -p .`. Where the core-contract column is YES, also run `node scripts/verify-session-core-contract.cjs` and `src/test/session-core-contract.test.ts`. Do not run a production build. Commit only the lane's files, with the attribution lines from the session instructions.

| Order | Lane | Rows | Allow-list (exact files) | Core-contract | Depends on |
|---|---|---|---|---|---|
| L1 | Test-only pins | SB-06, SB-17, SB-30, SB-32 | NEW src/test/sessions-filter-persistence.test.ts; NEW src/test/023-session-article-llms.test.ts; NEW src/test/023-manage-format-view.test.tsx; EDIT src/test/seo-private-routes.test.ts; NEW specs/007-launch-readiness-programme/evidence/public-crawlability.md | CONSERVATIVE (SB-06, SB-32) / NO | none |
| L2 | Chips and recurrence | SB-04, SB-12 | EDIT src/components/sessions/SessionChips.tsx; EDIT src/lib/i18n.tsx; NEW src/test/recurring-sessions.test.ts; NEW src/test/session-chip-states.test.tsx | CONSERVATIVE | Q1 for the label route |
| L3 | Sessions tab and map | SB-05, SB-22 | EDIT src/routes/_tabs.sessions.tsx; NEW src/lib/sessions-scroll-anchor.ts; NEW src/test/sessions-scroll-restore.test.tsx; EDIT src/test/022-ux-a11y.test.tsx; EDIT or DELETE src/components/sessions/SessionMapView.tsx (only if unused) | CONSERVATIVE | L1 (no shared files) |
| L4 | Home | SB-13, SB-25 | EDIT src/routes/_tabs.index.tsx; EDIT src/lib/home.functions.ts; NEW src/components/sessions/PostSessionRecapCard.tsx; NEW src/test/home-post-session-recap.test.tsx; EDIT src/test/home-proof-tiles-real-counts.test.ts | CONSERVATIVE | L3 |
| L5 | One QA rule | SB-24 | NEW src/lib/session-qa.ts; EDIT src/lib/recap-auto.server.ts; EDIT src/lib/session-article/automation.server.ts; EDIT src/lib/home.functions.ts (QA constant only); NEW src/test/session-qa-rule.test.ts | CONSERVATIVE | L4 (same file) |
| L6 | Co-host UI | SB-03 | EDIT src/routes/sessions_.$sessionId.settings.tsx; NEW src/components/sessions/CoHostSection.tsx; NEW src/test/session-cohost-ui.test.tsx | YES | none |
| L7 | Waitlist and RSVP | SB-14, SB-15 | EDIT src/lib/rsvp.functions.ts; EDIT src/test/session-waitlist-wire.test.ts; NEW src/test/session-waitlist-rsvp-out.test.ts; NEW src/test/session-waitlist-backfill.test.ts (skipIf) | YES | Q4 for the T-60 part (not in this lane) |
| L8 | Roster and seat | SB-08, SB-09 | EDIT src/components/sessions/SessionDetailParts.tsx; EDIT src/lib/sessions.functions.ts (payload only); EDIT src/lib/session-manage.functions.ts; NEW supabase/migrations/<timestamp>_session_include_host_seat.sql (coordinator applies: dry run, lock_timeout 8s); NEW src/test/session-host-not-participant.test.tsx; NEW src/test/session-include-host-count.test.ts | YES | L7; Q2 and Q3 |
| L9 | Participant action tests | SB-10, SB-11 | NEW src/test/participant-action-sheet.test.tsx; NEW src/test/host-participant-actions-behaviour.test.ts; NEW src/test/participant-action-idempotent.test.ts (source files read-only) | YES | L8 |
| L10 | Host move UI | SB-23 | EDIT src/components/lineup/SessionLineupBlock.tsx; NEW src/components/lineup/HostMoveSheet.tsx; NEW src/test/023-host-move-ui.test.tsx | YES | none (server exists) |
| L11 | Review list paging | SB-31 | EDIT src/lib/session-reviews.functions.ts; EDIT src/components/articles/SessionReviewsSection.tsx; EDIT src/test/023-session-article-reviews.test.tsx | CONSERVATIVE | none |
| L12 | Evidence and e2e files (no code) | SB-19, SB-16, SB-18 (criteria doc) | NEW e2e/session-detail-settled-states.spec.ts; NEW specs/007-launch-readiness-programme/evidence/identity-coverage.md; NEW specs/007-launch-readiness-programme/evidence/native-readiness.md | NO | Q9 for any code change (none here) |
| L13 | Test debt (infra-gated) | SB-36, SB-37, SB-15 final | the 9 skipped session files (wire the DB URL only; never remove a skip); EDIT src/test/session-grant-boundary.test.ts; EDIT src/test/rls-session-chat-lifecycle.test.ts | YES | Q17 approved; never before L8 |

Owner and coordinator gates, not lanes: SB-01 (coordinator read-only migration check and DDL if needed), SB-02 and
SB-21 (Phase D after Publish), SB-07 (owner fixture), SB-18 (owner device tests), SB-27 (owner decision on email),
SB-28 (cron after Publish), SB-29 (migration state), SB-33 (native review), SB-34 and SB-35 (copy and product
decisions), SB-38 (owner decision, then merge), and T001 Owner Publish. The coordinator restores the A-B-A guard in
`src/integrations/supabase/previewAuthStorage.ts` after any bot merge (AGENTS.md).

---

## 6. Conflicts found in the docs, and method limits

- Counts: `docs/agentic/OPEN_TASKS_INVENTORY.md` says 023 has 7 open and 022 has 191. The files now show 1 open box in 023 (T27) and 188 in 022.
- Migrations: CLOUD_SESSION.md §4 lists 20261026130000, 130100, 130200 as pending; HANDOFF 2026-10-26 says applied and tracked. No receipt in the repo (SB-29).
- Lane status: docs/agentic/bus/lanes/ux.md says T082 is BLOCKED on /sessions tab children and /sessions/map marker names; the code shows the /sessions/map markers named (sessions.map.tsx:672-715) and no role=list on the tab. The 022 box is checked (SB-22).
- Dead code on the Sessions tab: SessionMapView is imported but never rendered; showMap and mapMarkers are unused (SB-22).
- PROGRESS.md SHAs read "(see commit)" for many rows, so those SHAs cannot be checked here; the rows were checked by file and test instead.
- Test file names in rows that do not exist: session-host-not-participant.test.tsx, session-include-host-count.test.ts, participant-action-sheet.test.tsx, participant-action-idempotent.test.ts, session-chip-states.test.tsx, session-waitlist-backfill.test.ts, plus the e2e spec session-detail-settled-states.spec.ts and the recurring-sessions test.
- Spec path deviation (doc only): spec 023 FR-016 names src/components/sessions/lineup/; the code is in src/components/lineup/.
- 018 T031 converge note contradicts its sub-rows (T060, T061, T063 are checked); this backlog follows the sub-rows and their code.
- HANDOFF 2026-10-26 lists a "session backlog reconciliation" file at this exact path as in flight. This pass created the file (it did not exist when checked). If another writer also edits it, merge by row ID, never overwrite.

Method limits: no tests, tsc, build, install, network, live DB, or browser. Behaviour versus source-pin classification is by reading each test file and by counting readFileSync and render or PGlite markers. "git log -S" was used for history where noted. Live claims are marked UNVERIFIED.

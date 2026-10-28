# Tasks 023 (ordered; one commit per task; check the box + SHA when done)

Legend: **Files** = touch only these (+ their test). **Test first** = write it, see it FAIL, then implement.

## P1 — links never break
- [x] **T01 (FR-001, FR-004).** Un-nest the review and check-in routes. ✅ e86e917d9 (reconciled 2026-10-26)
  - **Files:**
    - `git mv` `src/routes/sessions.$sessionId.review.tsx` → `src/routes/sessions_.$sessionId.review.tsx`;
    - `git mv` `src/routes/sessions.$sessionId.checkin.tsx` → `src/routes/sessions_.$sessionId.checkin.tsx`;
    - change each `createFileRoute("/sessions/$sessionId/…")` to `createFileRoute("/sessions_/$sessionId/…")`;
    - regenerate `src/routeTree.gen.ts`.
  - **Test first:** `src/test/023-route-contract.test.ts`. Read `routeTree.gen.ts` as text and assert that no route
    whose id ends in `/review`, `/checkin` or `/recap` has `getParentRoute: () => SessionsSessionIdRoute`.
- [x] **T02 (FR-003).** Never return undefined from a queryFn. ✅ 01f065045 (reconciled 2026-10-26)
  - **Files:** `src/routes/sessions.$sessionId.tsx` (~line 319), plus any other hit of `return undefined` inside a
    `queryFn` found by
    `grep -rn "queryFn" src --include=*.tsx --include=*.ts -A12 | grep "return undefined"`.
  - **Fix:** `return qc.getQueryData(<same key>) ?? null;`
  - **Test:** `src/test/023-query-never-undefined.test.ts`. Extract the actor-changed handling into a tiny exported
    helper and test it.
- [x] **T03 (FR-002).** Slug review route. ✅ 15088e934 (reconciled 2026-10-26)
  - **Files:** new `src/routes/session_.$slug.review.tsx` and a regenerated route tree.
  - Reuse the slug lookup from `src/routes/session.$slug.tsx` (its loader). Reuse the review component exported from
    the review route; export it if it isn't exported.
  - **Test:** `src/test/023-slug-review-route.test.tsx`:
    - known slug → renders the review form;
    - unknown slug → not-found copy;
    - the route `head()` title is `Review · <title> — ILWIR SPORTS`.
- [x] **T04 (FR-005).** Slug review links and recap/article status in MCP. ✅ 44bd45d63 (reconciled 2026-10-26)
  - **Files:** `src/lib/mcp/tools/get-session-review-link.ts`, `src/lib/mcp/tools/host-request-reviews.ts`, and the
    article/recap rule source (grep `FR-073` or `indexable` in `src/lib/` and reuse it; do not re-implement it).
  - **Test:** `src/test/023-mcp-review-links.test.ts`:
    - the slug URL is used;
    - the id fallback is used when the slug is null;
    - `article_status` is `not_yet` with the reason when there are 0 reviews.
- [x] **T05 (FR-006).** Ended-state cleanup. — open: PROGRESS.md row T05 PARTIAL (57167a9ed): global footer kept and TSC retry pending ✅ 57167a9ed + 52b86549c (R5 spacing) — coordinator 2026-10-26
  - Find each block by grepping these literal strings:
    - `prayer reminders begin closer to kickoff`;
    - `HOUR-BY-HOUR` / `Hour-by-hour`;
    - `Warn players about weather`;
    - `AI Confirm Calls`;
    - `No nearby mosque markers found yet`;
    - the "Explore the network" wrapper (empty gap).
  - **Test:** `src/test/023-ended-session-state.test.tsx`. Render with `end_at` in the past and assert those strings
    are absent and the review/recap block is present. Negative control: a future `end_at` shows the forecast.

## P1b — every session gets an article (owner priority, do right after P1)
- [x] **T22 (FR-020 data).** Migration `supabase/migrations/20261026130200_session_articles.sql` (`articles.session_id` ✅ 1a8467660 (reconciled 2026-10-26)
  + unique partial index). **Test:** `src/test/023-session-articles.pglite.test.ts`: one row per session; a second
  insert for the same session fails; deleting the session nulls the link; anon cannot write.
- [x] **T23 (FR-021, FR-022 pure).** `src/lib/session-article/facts.ts`, `template.ts`, `gates.ts`. — open: PROGRESS.md row T23 PARTIAL (93d12834c): final TSC pending; FR-021 host-name question open
  **Test:** `src/test/023-session-article-pure.test.ts`: facts never contain names/phones/emails; template has all
  8 sections (section 8 only after end); prayer line omitted without verified data; `numbersAreGrounded` rejects an
  invented "RM25"; `slopLint` rejects "delve"; `sessionArticleIndexable` returns noindex+reason for a new thin
  session, index for an ended session with 3 consented reviews, noindex for private/cancelled/QA.
- [x] **T24 (FR-020 wiring).** Call the article step inside `createSessionCore` as non-critical (copy the welcome ✅ c3c0fee0a (reconciled 2026-10-26)
  message try/catch). New hook `src/routes/api/public/hooks/session-articles.ts` (AI pass, refresh, backfill, 20 per
  run) + regenerate the route tree. **Test:** `src/test/023-session-article-create.test.ts`: create → one article;
  article failure → session still created; private → draft; QA → none; hook without the cron secret → 401; AI
  failure → template kept, `ai_status` set.
- [x] **T25 (FR-021/022/023 page).** `blog.$slug.tsx`: session-article robots rule, `SportsEvent` JSON-LD, and the — open: PROGRESS.md has T25a and T25b DONE sub-rows but no parent T25 row ✅ 693be62a3 (T25a) + e72b7ab2f (T25b) — coordinator 2026-10-26
  Reviews section component `src/components/articles/SessionReviewsSection.tsx`. Sitemap: include only indexable
  session articles. **Test:** `src/test/023-session-article-page.test.tsx`: noindex head for thin; reviews listed
  (consented + visible only); write button only for eligible; empty/error states.
- [x] **T26 (FR-024/025).** Review card on the session page (host + players), XP label rule, MCP fields — open: PROGRESS.md has T26a and T26b DONE sub-rows but no parent row; article_status deviation (session_article_status) needs a decision ✅ 52b86549c (T26a) + 3480f9be2 (T26b; deviation: new enum returned as session_article_status, existing article_status kept) — coordinator 2026-10-26
  (`article_url`, new `article_status`), `get_session_article`, `admin_regenerate_session_article`,
  `host_create_session` returns `article_url`; nudges per FR-025. **Test:** `src/test/023-review-card.test.tsx` +
  extend `023-mcp-review-links.test.ts`: XP promise only with verified check-in; non-host/non-participant refused;
  regenerate needs confirm_token and writes audit.

## P2 — clear page
- [x] **T06 (FR-007).** Regroup `src/routes/sessions.$sessionId.tsx` into the FR-007 order. Add ✅ 52b86549c (reconciled 2026-10-26)
  `HowThisSessionWorks.tsx`, with its dismissal remembered in localStorage inside try/catch. Add a `MatchdayInfo`
  accordion and a `HostToolsSection` that wraps the existing host blocks. **Move JSX; do not rewrite the components
  inside.**
  - **Test:** `src/test/023-session-page-order.test.tsx`:
    - section order for a player;
    - host tools hidden for a player and shown for the host;
    - the guide is shown first time and hidden after dismiss.

## P3 — lineup data and rules
- [x] **T07 (FR-010).** `src/lib/lineup/formations.ts` with the FR-010 tables, slot x/y, `defaultFormation(sport, ✅ 2a8897ad2 (reconciled 2026-10-26)
  format)` and `defaultLimits(formation, capacity, teamCount)`.
  - **Test:** `src/test/023-formations.test.ts`:
    - every slot count equals the starters from `src/lib/play-format.ts`;
    - the defaults are 4-3-3 for football 11v11 and GK + 1-2-1 for futsal 5v5 (5 slots, not 4);
    - for EVERY formation: `sum(digits of name) + 1 === starters === slots.length` (futsal 4v4 is "2-1");
    - `defaultLimits` for team counts 2, 3 and 4, for both football and futsal;
    - an unknown format returns null.
- [x] **T08 (FR-014).** `src/lib/lineup/payment-tick.ts`. First read the real OCR fields in ✅ 2a8897ad2 (reconciled 2026-10-26)
  `src/lib/payments-flow.functions.ts` and the `record_receipt_ocr_result` migration, and write the field meanings
  at the top of the file.
  - **Test:** `src/test/023-payment-tick.test.ts`, one case per FR-014 row plus a flagged-receipt negative.
- [x] **T09 (FR-015).** `src/lib/lineup/whatsapp-list.ts`. ✅ 2a8897ad2 (reconciled 2026-10-26)
  - **Test:** `src/test/023-whatsapp-list.test.ts`:
    - exact text snapshot;
    - no phone, email or payment reference appears even when present in the input;
    - Arabic names render correctly;
    - the URL is encoded.
- [x] **T10 (FR-008, FR-009).** Migration `supabase/migrations/20261026130000_session_lineup.sql`: ✅ ff9a5fc7e (reconciled 2026-10-26)
  - tables, RLS, the claim RPC, the `join_and_claim` RPC (or the documented alternative), the host-move service RPC,
    and the free-spot trigger.
  - `SET lock_timeout = '8s'` at the top.
  - **Test:** `src/test/023-session-lineup.pglite.test.ts`. Copy the setup style of
    `src/test/022-c3-league-lifecycle.pglite.test.ts`.
    - **Must prove:**
      - claim works for a joined player;
      - an outsider is refused;
      - anon is refused;
      - two claims on one slot → one wins;
      - a SUB cap is respected;
      - leave → spot freed;
      - payment rejected → spot freed;
      - an ended session refuses claims;
      - joins locked refuses claims;
      - anon has no EXECUTE;
      - futsal with 4 teams: a claim on team_index 3 works; team_index 4 is refused;
      - lowering team_count while a player is in a removed team is refused (nobody dropped);
      - a formation change moves only players whose slot vanished, to SUB of the same team.
- [x] **T11 (FR-012).** Migration `20261026130100_session_private_links.sql` (table + RLS + host/staff write RPC). ✅ ff9a5fc7e (reconciled 2026-10-26)
  - **Test:** `src/test/023-private-links.pglite.test.ts`:
    - the host reads it;
    - an active player reads it;
    - a left player, an outsider and anon do not;
    - a bad URL is refused.
- [x] **T12.** `src/lib/lineup/lineup.server.ts` + `lineup.functions.ts`. Every function checks auth, then ✅ efbd2b87f (reconciled 2026-10-26)
  host/staff for host actions. Host moves and settings changes write `admin_audit_log` (copy the existing audit
  helper).
  - **Test:** `src/test/023-lineup-server.test.ts`, with mocked supabase in the style of the existing `022-c3-e-*`
    tests. Include a host-only negative.

## P4 — lineup UI and flows
- [x] **T13 (FR-016).** `LineupPitch.tsx` + `LineupTeamTabs.tsx`. ✅ efbd2b87f (reconciled 2026-10-26)
  - **Test:** `src/test/023-lineup-pitch.test.tsx`:
    - filled, empty and full slots;
    - the a11y list fallback;
    - 44 px targets (check the class);
    - pick mode is off for a guest.
- [x] **T14 (FR-013).** `PickSpotSheet.tsx` wired into the Join button in `sessions.$sessionId.tsx`. Free → the ✅ 6af8ee1b3 (reconciled 2026-10-26)
  join+claim server fn; paid → the existing payment stage after Confirm.
  - **Test:** `src/test/023-join-pick-confirm.test.tsx`:
    - free flow;
    - paid flow reaches the payment stage;
    - "just taken" retry;
    - lineup disabled → the old join path is unchanged (regression).
- [x] **T15 (FR-015).** `YoureInSheet.tsx`: tick + label, Share to WhatsApp, Open the group (copy first), and the — open: PROGRESS.md row T15+T16 PARTIAL; wave-3 items later covered by T14/T14b/T16-gaps rows but no T15 DONE row ✅ efbd2b87f + 6af8ee1b3 (ShareLineupButton wired in T14) — coordinator 2026-10-26
  "Share lineup" button in Host tools.
  - **Test:** `src/test/023-youre-in.test.tsx`:
    - the wa.me URL;
    - copy-then-open order;
    - the group button is hidden when there is no group link.
- [x] **T16 (FR-011).** `TeamsLineupStep.tsx` inside step 2 of `src/routes/sessions.new.tsx` and in the ✅ 2f328348f (reconciled 2026-10-26)
  edit-session sheet. It saves through the lineup server fn after the session is created.
  - **Test:** `src/test/023-wizard-lineup.test.tsx`:
    - football 11v11 defaults to 4-3-3 with 2 teams;
    - futsal 5v5 defaults to GK + 1-2-1 and the label shows "5 players";
    - the team picker offers 2, 3 and 4 for football AND futsal;
    - futsal 5v5 × 4 teams with capacity 16 shows the warning but still saves;
    - badminton shows nothing;
    - the step count is still 5.
- [x] **T17.** Guest preview: a read-only pitch in `PublicSessionPreview` (no names for private sessions — follow the ✅ efbd2b87f (reconciled 2026-10-26)
  existing privacy rule in that component).
  - **Test:** add to `023-lineup-pitch.test.tsx`.

## P5 — MCP
- [x] **T18 (FR-017).** The 8 tools plus the `host_create_session` / `host_session_options` / `session-create-guide.ts` ✅ 7406eae09 (reconciled 2026-10-26)
  lineup fields. Then:
  - update the MCP instructions text (search `src/lib/mcp/index.ts` for the "HOSTS:" paragraph);
  - update the registry counts/pins tests (grep `registry` in `src/test/` for the count test and update it);
  - add capability-matrix rows in `specs/005-mcp-staff-operations/capability-matrix.md`.
  - **Tests:** `src/test/023-mcp-lineup.test.ts` + `src/test/023-mcp-payment-by-name.test.ts`:
    - each write is preview → confirm → audit;
    - a reused token is refused;
    - a non-host is refused;
    - an admin is allowed on someone else's session;
    - the receipt link is host/staff only and expires;
    - no phone or email appears in any output.

## P6 — Flex visuals (read-only)
- [x] **T19 (FR-018).** `src/components/leagues/FlexHowItWorks.tsx`, `FlexMatchPath.tsx` and `FlexHeadToHead.tsx`. ✅ 9a95f3347 (reconciled 2026-10-26)
  Mount them on the Flex season page (find it with `grep -rln "flex_players" src/routes`) and on
  `src/routes/flexmatch.$leagueId.$matchId.tsx`.
  - **Test:** `src/test/023-flex-visuals.test.tsx`:
    - every real status maps to one step;
    - an unknown status shows a neutral state.
  - **The diff must not touch any `*.functions.ts`, `*.server.ts` or `supabase/` file for Flex.**

## P7 — finish
- [x] **T20 (FR-019).** i18n sweep for 7 locales; `i18n-no-missing-keys` green; list the machine-drafted keys in the ✅ 9009174d2 (reconciled 2026-10-26)
  report.
- [x] **T21.** Final gate: — open: final gate (tsc, review-diff, guard, regressions) has no PROGRESS.md row ✅ T21 gate run by the cloud coordinator: tsc 0, review-diff 0, PRE-PUSH GUARD OK, 406 tests in 31 023 files, 146/147 regression (1 pre-existing); HANDOFF 2026-10-26 — coordinator
  - tsc 0;
  - `node scripts/review-diff.cjs` 0 blocking;
  - `node scripts/pre-push-main-guard.cjs` → `PRE-PUSH GUARD: OK`;
  - re-run every `023-*` test;
  - re-run these session regression files: every `src/test/*session*`, `*join*`, `*checkin*`, `*review*`,
    `*payment*` file, one at a time;
  - `node scripts/verify-session-core-contract.cjs`.

## C5 leftover (last; only if everything above is done)
- [x] **T27 (spec 022 C5) Marketing email, safely.** done 2026-10-29 `w-ms-1028`: `src/test/023-marketing-send.test.ts` 20/20; `023-marketing-email` 13/13, `023-marketing-optin` 8/8, `023-marketing-unsubscribe-get` 2/2 still green. Sender in `src/lib/email/marketing-send.ts` (pure: consent → headers → claim → send → settle) wired to the real ledger and provider in `marketing-send.server.ts`. Order is the safety property: **consent is checked before the ledger is touched**, so a non-consenting user leaves no row and never reaches the provider; the `(campaign, user)` slot is claimed before the provider is called; every attempt settles `sent`/`suppressed`/`failed` and a `failed` row stays claimable, so a retry works and a duplicate cannot. New partial unique index `marketing_email_deliveries_campaign_user_live_idx` (migration `20261029120000`, **not applied** — coordinator applies) makes that a database guarantee, not just an in-process one; `failed` is excluded on purpose. Provider gets `purpose: "marketing"`, `label: "marketing:<campaign>"`, the `mu1` `unsubscribe_token`, RFC 2369/8058 headers built by the sender, and a stable `marketing:<campaign>:<user>` idempotency key. Footer copy (`why` + `unsubscribe`) in all 7 locales via `src/lib/i18n/domains/marketing.ts`, escaped, present in both HTML and text. Admin test-send lives on `/admin/email-health` and takes **no recipient parameter** — it reads the caller's own verified address and honours consent with no test exception, so `not_opted_in` is a real outcome. Negative control: disabling the consent gate fails exactly the two refusal tests, then the file was restored byte-identical. Also repaired a pre-existing defect found on the way: `023-marketing-email.test.ts` pinned `ROOT` to `/home/user/ilwirsports-9756ead5`, so its whole "transactional path untouched" block had never executed on this machine — now `process.cwd()`. NOT BUILT, deliberately: no campaign blast. A real audience send needs an owner decision and a reviewed recipient list; shipping one here would be the mass-mailing risk the spec forbids. — one-click unsubscribe route, `List-Unsubscribe` header, campaign email rows separate from transactional mail, test-send to self only. Read `evidence/phase-c5/messaging-inventory.md` first. NO real send to anyone. **Test:** consent off → excluded; unsubscribe token flips consent; transactional path untouched.

## Traceability
| FR | Tasks |
|---|---|
| 001 | T01 |
| 002 | T03 |
| 003 | T02 |
| 004 | T01, T04 |
| 005 | T04 |
| 006 | T05 |
| 007 | T06 |
| 008 | T10, T12 |
| 009 | T10, T12, T14 |
| 010 | T07, T16 |
| 011 | T16 |
| 012 | T11, T15 |
| 013 | T14 |
| 014 | T08, T13, T15 |
| 015 | T09, T15 |
| 016 | T13, T17 |
| 017 | T18 |
| 018 | T19 |
| 019 | T20 |
| 020 | T22, T24 |
| 021 | T23, T25 |
| 022 | T23, T25 |
| 023 | T25 |
| 024 | T26 |
| 025 | T26 |

| SC | Tasks |
|---|---|
| SC-1 | T01, T02, T03 |
| SC-2 | T04 |
| SC-3 | T05 |
| SC-4 | T10, T14, T15 |
| SC-5 | T08, T10 |
| SC-6 | T10, T14 |
| SC-7 | T18 |
| SC-8 | T21 |
| SC-9 | T22, T24 |
| SC-10 | T23, T24 |
| SC-11 | T23, T25 |

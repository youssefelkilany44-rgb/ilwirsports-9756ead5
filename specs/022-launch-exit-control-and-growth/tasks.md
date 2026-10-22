# Tasks — spec 022 (execution-grade for Haiku 5.5 max)

## Task format

**Line form:** `- [ ] T### [P] [US#] [Lane] Action — file(s)`

**Block fields:**
- **Why:** the root cause.
- **Surface:** what changes.
- **Keep:** the invariants that must hold.
- **Wrong:** the likely wrong implementation; do NOT do this.
- **Test:** the new test file name + command, `node node_modules/vitest/vitest.mjs run <file>`, then tsc on the
  touched files.
- **Skill:** the skill or expert to load with the Skill tool before editing.

**Rules for every task:**
- Read the owning code first; reuse the existing function.
- Write the failing test first, then the fix.
- No stubs, no TODOs, no weakened tests, no new dependency.
- Never touch secrets.
- Never message the Lovable agent.

**Evidence class:** every task ends as LOCAL_TESTED. Phase D lifts it to LIVE_DB_PROVEN or DEPLOYED_BROWSER_PROVEN.

---

## Phase 0 — Gate (Opus + owner; Phase B starts after T002)

- [ ] T001 [Gate] **Owner Publish** of the scrubbed branch. The push goes through `scripts/pre-push-main-guard.cjs`
  in Phase C; the owner then presses Publish in Lovable.
  - **Why:** 10 Phase D fixes in `e74ec359d` are undeployed.
  - **Test:** `/version.json` SHA = the pushed SHA.
- [x] T002 [Gate] **The owner answered the clarify questions on 2026-10-22** (`spec.md` §Clarifications):
  - refund: paid/fulfilled/partially_refunded only, cumulative ≤ paid;
  - public upcoming sessions indexable;
  - all flex steps built now;
  - HitPay flip only after Phase D = 100%, via `HITPAY_FLIP_PROMPT.md`.

## Lane S — store (US1)

- [x] T010 [P] [US1] [S] Record `member_discount_pct` on orders (PD D2-F2) — `src/lib/orders.functions.ts`, the
  `finalize_commerce_quote` caller.
  - **Why:** the snapshot stores the discount in cents but the pct column stays 0.
  - **Keep:** the quote engine is the single authority (Constitution II).
  - **Wrong:** recomputing the pct on the client; editing an applied migration.
  - **Test:** `src/test/022-s-member-discount-pct.test.ts`.
  - **Skill:** `engineering-payments-billing-engineer`.
- [x] T011 [P] [US1] [S] Make publish replay idempotent (PD D3-F1) — the `store_publish_product_with_confirmation`
  path in `src/lib/product-authority.server.ts`.
  - **Keep:** exactly one `store_audit_log` row per `idempotency_key`.
  - **Wrong:** a read-then-write dedupe without a unique constraint or lock.
  - **Test:** `022-s-publish-idempotent.test.ts`.
  - **Skill:** `database-migrations`.
- [ ] T012 [P] [US1] [S] Make package slot collision errors specific (PD D3-F2), and stop omitting `package_id` from
  unlinking all variants (PD D3-F3) — `src/lib/store/*package*`, `src/lib/mcp/tools/store-set-variants.ts`
  (read-only reference; a fix there is requested from the MCP lane).
  - **Wrong:** treating a missing `package_id` as `null` = unlink. Missing must mean "unchanged".
  - **Test:** `022-s-packages.test.ts`.
- [ ] T013 [P] [US1] [S] Show store_manager a denial notice, never the error boundary (PD D3-F5, D4-F4) —
  `src/routes/admin.store.*` beforeLoad gates and `src/lib/admin-route-gate*`.
  - **Keep:** server-side authority.
  - **Wrong:** hiding the nav only.
  - **Test:** `022-s-store-manager-gating.test.tsx`.
  - **Skill:** `react-patterns`.
- [ ] T014 [P] [US1] [S] Stop logging the preview-order empty state as an error (PD D3-F7) —
  `src/routes/admin.store.preview.checkout.tsx`.
  - **Test:** `022-s-preview-empty.test.tsx`.
- [ ] T015 [US1] [S] Stop paid orders being created without items (PD D3-F8) — a guard in the order creation path.
  Write a **read-only** list of the 12 bad sandbox orders to the evidence folder. Data repair is OWNER.
  - **Wrong:** deleting orders.
  - **Test:** `022-s-no-itemless-paid.test.ts`.
- [x] T016 [US1] [S] **Refund ceiling** (FR-012, PD P0 #5; owner rule Q1: allowed only when the order is paid,
  fulfilled or partially_refunded, and cumulative refunds ≤ amount paid) — migration `20261022091000_refund_ceiling.sql` plus the
  callers `store-refund-order.ts` and `admin.orders.$id.tsx`.
  - **Keep:**
    - status precondition per the owner's rule (T002);
    - `sum(refunds) + new ≤ amount_paid`;
    - `FOR UPDATE` row lock;
    - the existing host refund ledger RPC still passes.
  - **Wrong:** a client-side check; a check without a lock.
  - **Test:** PGlite `022-s-refund-ceiling.pglite.test.ts` with two concurrent refunds; re-run
    `phase-c-payer-payment-rpcs.test.ts`.
  - **Skill:** `engineering-payments-billing-engineer`, `database-migrations`.
- [x] T017 [US1] [S] Lane self-audit against spec/plan/tasks: no TODOs, no stale callers, no duplicate systems.

## Lane SE — sessions (US1)

- [x] T020 [P] [US1] [SE] Fix `/sessions` INP p98 > 1 s (PD D11-F1b) — `src/routes/sessions.index.tsx` and its tab
  and filter handlers.
  - **Why:** find the long task with a Performance trace from `scripts/qa/d11-inp.mjs`. Likely a synchronous filter
    or sort over the full list, or a map re-render, on the click.
  - **Surface:** `startTransition` / `useDeferredValue`, memoised derived lists, virtualised rows.
  - **Wrong:** a debounce that delays the visible tab switch.
  - **Test:** `022-se-sessions-filter-perf.test.tsx` (the filter is pure and memoised), then `d11-inp.mjs` in
    Phase D.
  - **Skill:** `react-performance`.
- [x] T021 [P] [US1] [SE] Remove the scaffold copy ("SOURCE PENDING", "FRESHNESS — Unknown", "DO NEXT — Audit this
  surface") from `/sessions/$id/info` and `/recap` (PD D5-F2) — find the component by grepping those literals. Gate
  it behind the staff lens or delete it.
  - **Test:** `022-se-no-scaffold-copy.test.tsx` asserts the literals are absent for a player.
- [x] T022 [P] [US1] [SE] Stop private hosts getting a dead `/join` link (PD D5-F1) — the share-link builder.
  - **Test:** `022-se-private-share-link.test.ts`.
- [x] T023 [P] [US1] [SE] Fix the "Account changed while loading sessions" race (PD D5-F3) — the sessions query key
  must include the user id, and an aborted fetch is ignored.
  - **Test:** `022-se-account-race.test.tsx`.
- [x] T024 [US1] [SE] Prepare the Phase D paid-join script: extend `scripts/qa/d5-*.mjs` into `d5-paid-join.mjs`
  covering QR receipt upload → host approve → refund on a paid seat → waitlist promote → leave → QR check-in.
  - Uses the saved states (`D:/qa-auth/*.json`, re-minted).
  - Never types into HitPay.
  - Sandbox only.
  - **Test:** a dry run with `--dry` prints the planned steps.
- [x] T026 [US1] [SE] Public session SEO (FR-059, owner Q2) — the head of `src/routes/sessions.$sessionId.tsx` plus
  `src/routes/sitemap-sessions[.]xml.ts`.
  - Open, public, upcoming sessions: `index,follow` + canonical + `SportsEvent` JSON-LD (`buildSportsEventJsonLd`).
  - Private, past, cancelled and QA-owned sessions: `noindex` and excluded from the sitemap.
  - **Wrong:** indexing private or QA sessions; leaking the roster or phone in JSON-LD.
  - **Test:** `022-se-session-indexing.test.ts`.
  - **Skill:** `seo`.
- [x] T025 [US1] [SE] Lane self-audit.

## Lane LG — flex league, team league, conduct (US1, US4)

- [x] T030 [US1] [LG] Make the flex flow reachable (PD D6-F1).
  - Readiness must refuse READY on an empty season; that fix is in `e74ec359d`, so verify it.
  - Write `scripts/qa/d6-flex-flow.mjs`: player A proposes → B accepts → venue → QR check-in → A reports → B
    confirms. A second match: dispute → staff resolves via `/admin/flex-disputes/$matchId`.
  - Uses saved states; it is a Phase D runner, so here it is a dry run only.
  - **Keep:** a fixture is created only through `proposeFlexMatch`; never seed via SQL.
- [x] T031 [US4] [LG] **Server-side conduct acceptance** (FR-040) — migration
  `20261022090000_league_conduct_acceptances.sql`, `src/lib/flex-leagues.functions.ts` (`joinFlexDivision`),
  `src/lib/leagues.functions.ts` (`registerForLeagueSeason`), `FlexJoinSheet.tsx`,
  `leagues.$leagueId.register.$seasonId.tsx`, `HonoursCodeOfConductModal.tsx`.
  - **Surface:**
    - the version hash = sha256 of the effective conduct text (the season `code_of_conduct_md` or the default);
    - the client sends `conduct_version_hash`;
    - the server function calls `accept_league_conduct` and refuses a stale or missing hash with
      `[conduct_required]`;
    - a backfill writes `legacy` for existing entries.
  - **Keep:** RLS own-rows; staff read.
  - **Wrong:** trusting a client boolean; blocking existing members.
  - **Test:** PGlite `022-lg-conduct-acceptance.pglite.test.ts` and `022-lg-conduct-gate.test.ts`.
  - **Skill:** `database-migrations`, `security-review`.
- [x] T032 [P] [US4] [LG] Localize the conduct and honours text (FR-041) in 7 languages — `src/lib/i18n.tsx`
  (conduct keys only), `src/lib/honours-code.ts`.
  - **Keep:** faith wording sincere; "under 18 with parent or guardian" kept.
  - **Wrong:** machine-translating without the existing i18n tone review.
  - **Test:** `022-lg-conduct-i18n.test.ts` (every key in all 7 locales).
  - **Skill:** `engineering-i18n-engineer`.
- [x] T033 [US1] [LG] Keep one `autoConfirmStaleMatchSheets` (FR-043) — keep the one in
  `league-sheet-confirm.functions.ts`. Point every caller at it, including `admin.leagues.$leagueId.tsx:17,349`, and
  delete the duplicate in `leagues.functions.ts:781`.
  - **Test:** `022-lg-single-auto-confirm.test.ts` (grep test: exactly one export).
- [x] T034 [US1] [LG] Make the organizer's team dispute resolution reachable in the console and audited (FR-044) —
  `leagues.$leagueId.console.tsx`, `league-sheet-confirm.functions.ts` (`reopenMatchSheet`).
  - **Test:** `022-lg-organizer-dispute.test.tsx`.
- [x] T035 [US1] [LG] Missing flex steps (FR-042). **Owner Q3: build all now.**
  - `rescheduleFlexMatch` (both players agree; history kept; cap of 2 reschedules).
  - Walkover / no-show: `reportFlexWalkover`. Needs the QR evidence that the reporter was present; the opponent
    can dispute within 48 h; staff confirms.
  - The organizer's flex season close button in the console (`closeFlexSeason`).
  - Archive + honours finalize: freeze standings and write the honours podium.
  - Each is server-authorized and audited.
  - **Test:** `022-lg-flex-steps.test.ts` plus PGlite where SQL is involved.
  - **Skill:** `security-review`, `database-migrations`.
- [x] T036 [P] [US4] [LG] Write `docs/journeys/flex-league.md` and `docs/journeys/team-league.md`: each step's
  route, server function, states and the conduct step. Add `022-lg-journey-routes-exist.test.ts`, which parses the
  docs and asserts every route file exists.
- [x] T037 [US1] [LG] Prepare the D7 runner `scripts/qa/d7-team-flow.mjs`: organizer generates fixtures → both
  captains sign → one disputes → organizer resolves → result → standings equal a recompute → close (dry run only).
- [x] T039 [US1] [LG] **Rules conformance to `10-COMPETITION-SYSTEM.md` §5–§6** (FR-046).
  - **Source:** `C:/Users/joo/Downloads/New folder/ILWIR-AUDIT/10-COMPETITION-SYSTEM.md`.
  - Write `022-lg-flex-rules.test.ts` with one case per rule:
    - divisions (V plays only V; B = C);
    - Honours 5 / 3 / 1 / 0;
    - cross-division ×2 / ×0.5;
    - same-opponent cap 2 / 4;
    - no report without full match-QR attendance;
    - 48 h confirm window + hourly auto-confirm;
    - dispute → organizer side by side;
    - top-N playoff seeding.
  - Use PGlite where the rule lives in an SQL trigger.
  - Fix mismatches. If code and doc disagree and the doc looks outdated, record an OWNER question; never silently
    change scoring.
  - Add the Quick Guide sheets ("how to report a result", "how scoring works") to the league and match pages if they
    are missing.
  - **UI copy:** never "Kotam"; use "Honours" and "Honours Board".
  - **Benchmark:** compare the join → match → report → standings screens with DeuceLeague.com and Kotam League (the
    owner-approved references, 2026-06-18). Each concrete gap (clarity, steps, empty states) becomes a fix task here.
    **No redesign for sport.**
  - **Skill:** `postgres-patterns`; expert `wb-expert-user-experience-researcher`.
- [x] T038 [US1] [LG] Lane self-audit.

## Lane SEC — security and privacy (US2, US1)

- [x] T040 [US1] [SEC] RPC exposure fix (PD D10-F1..F3) — migration `20261022092000_rpc_exposure_d10.sql`.
  - **Surface:**
    - revoke anon and authenticated EXECUTE on `store_recent_aov_cents` and `store_suggested_gwp_threshold_cents`
      (service_role keeps it);
    - `has_role(_user, _role)` and `get_active_membership_tier(_user)`: when `_user <> auth.uid()` and the caller
      is not staff, return false / null.
  - **First:** grep every caller of `has_role(` in `supabase/migrations` policies and in `src/`, and list them in
    the lane report.
  - **Wrong:** revoking `has_role` from authenticated (it breaks RLS).
  - **Test:** PGlite `022-sec-rpc-exposure.pglite.test.ts` (anon refused; self ok; staff ok; the policies using
    has_role still pass).
  - **Skill:** `security-review`, `database-migrations`.
- [x] T041 [P] [US1] [SEC] Restrict `session_participants` columns (PD D10-F5) — migration
  `20261022095000_session_participants_grants.sql`.
  - **Test:** `022-sec-participants-grants.pglite.test.ts`; also run `profiles-column-grants.test.ts`.
- [x] T042 [P] [US1] [SEC] Remove security comments from the client bundle (PD D10-F4).
  - **Surface:** move them to `.server.ts`, or strip them in the build config. Find the strings named in
    `d10-security-rls.md`.
  - **Test:** `022-sec-bundle-comments.test.ts`, which greps `src/**/*.tsx` client files for the strings.
- [x] T043 [US2] [SEC] Mask in `admin_select` (FR-036) — `src/lib/mcp/tools/admin-select.ts`, `_mask.ts`.
  - **Surface:** deny or mask `profiles.phone`, `email`, `country` and the bank fields; deny every worship /
    prayer / `deen_*` table (enumerate them from the migrations).
  - **Test:** `022-sec-admin-select-privacy.test.ts`.
  - **Skill:** `security-review`.
- [x] T044 [US2] [SEC] Prove a server-side role check in each `staff-surfaces.functions.ts` action (FR-037):
  `voidFlexMatch`, `forceConfirmFlexMatch`, `cancelStaffSession`, `featureStaffClub`, `suspendStaffClub`.
  - Add a missing check if one is absent.
  - **Test:** `022-sec-staff-surfaces-authz.test.ts` (player → refused, no write).
- [x] T045 [US2] [SEC] Lane self-audit.

## Lane MCP — full control tools (US2)

Every new tool:
- uses `requireAdmin` or `requireStaff`;
- takes a `reason: string (min 8)`;
- writes go through preview → `confirm_token`;
- calls the existing server function;
- is registered in `src/lib/mcp/index.ts`;
- has one test file `src/test/022-mcp-<tool>.test.ts` covering allowed, refused-for-player and audit-row-written.

**Skill:** `mcp-server-patterns`, `wb-expert-mcp-build-expert`.

- [ ] T050 [US2] [MCP] Add `reason` and `args_hash` to `mcp_tool_calls` — migration
  `20261022094000_mcp_tool_calls_reason.sql`, `src/lib/mcp/_telemetry.ts`.
  - **Keep:** never store raw args.
  - **Test:** `022-mcp-telemetry-reason.test.ts`.
- [ ] T051 [US2] [MCP] `admin_user_activity_timeline` (FR-020) wraps `listUserJourney`
  (`src/lib/admin-user-journey.functions.ts:410`) and `getPlayerActivity`.
  - **Keep:** no worship events; masked contact details.
- [ ] T052 [P] [US2] [MCP] `admin_live_pulse` and `admin_recent_signups` (FR-021) wrap `getLivePlayerPulse`
  (`admin-pulse.functions.ts:75`) plus a profiles `created_at` window. Masked.
- [ ] T053 [P] [US2] [MCP] `admin_errors` (FR-022): client_errors for all routes (grouped), `getErrorOccurrences`
  (`admin-truth.functions.ts:368`), SW errors, RPC errors, and `diff_against_baseline` using
  `evidence/phase-d/errors-baseline.json`.
- [ ] T054 [US2] [MCP] `admin_sessions` (list / search) and `admin_session_action` (cancel with a reason via
  `cancelStaffSession`) (FR-023). Also confirm the generic `admin_insert`/`admin_update`/`admin_delete` refuse
  `sessions`; add the block if it is missing.
- [ ] T055 [US2] [MCP] `staff_flex_match_action` (resolve / void / force_confirm) and `staff_close_flex_season`
  (FR-024), using `COMPETITION_ROLES`.
- [ ] T056 [US2] [MCP] `staff_team_league_action` (FR-025): generate_fixtures, approve_registration,
  reject_registration, enter_result, reopen_sheet.
- [ ] T057 [P] [US2] [MCP] `staff_club_action` (FR-026): feature, suspend, listing_kind.
- [ ] T058 [US2] [MCP] `store_create_article` and `store_delete_article`; gate `store_set_article_status` (FR-027).
  - **Surface:**
    - create = draft → `buildReadinessReport` → optional `schedule_at`;
    - set-status `scheduled` requires `published_at`;
    - publish requires score ≥ 60.
  - **Wrong:** bypassing the gate for MCP.
- [ ] T059 [US2] [MCP] `admin_qa_data_cleanup` (FR-028).
  - The dry run lists QA / test / probe rows: name patterns `[QA]`, `qa-`, `test`, `probe`, `klklkk`, `KLlll…`,
    plus the `account_classifications` test/internal owners.
  - Apply archives (never hard-deletes) one batch per confirm token.
  - **Wrong:** pattern-deleting real rows. Always list first.
- [ ] T060 [P] [US2] [MCP] `seo_route_audit` and `site_adsense_readiness` (FR-029). Server fetches its own public
  URLs only (allow-list `https://ilwirsports.app/*`, to prevent SSRF).
- [ ] T061 [P] [US2] [MCP] `admin_membership_action` (FR-030) wraps `membership-admin.functions.ts`.
- [ ] T062 [P] [US2] [MCP] `admin_campaign_action` (FR-031) wraps `campaigns.functions.ts` (create / update /
  cancel / schedule) and `announcements`.
- [ ] T063 [P] [US2] [MCP] `admin_feature_flags` (FR-032). Calls the ADM lane's new `feature-flags.functions.ts`, so
  it runs after T072.
- [ ] T064 [US2] [MCP] `admin_user_action` (FR-033): suspend and classify; grant_role and revoke_role are
  super_admin only and need a second confirm.
- [ ] T065 [P] [US2] [MCP] `admin_payments_action` (FR-034): manual approve/reject, payout mark, webhook retry.
  Also `admin_payments_health` (FR-016): names only, never values.
- [ ] T066 [P] [US2] [MCP] `admin_security_findings` (FR-035).
- [ ] T067 [P] [US1] [MCP] Fix inconsistent MCP error hints (PD D9-F1): normalize the `[code] tool: message — hint`
  text across tools.
  - **Test:** extend `mcp-tool-error-contract-d9.test.ts`.
- [ ] T068 [US2] [MCP] Lane self-audit. Update `src/lib/mcp/index.ts` server instructions so the assistant knows the
  new tools and the reason/confirm rules.

## Lane ADM — admin UI gaps (US2)

- [ ] T070 [P] [US2] [ADM] `/admin/sessions`: all-sessions list with search, filter by status/date/city, roster
  drawer and cancel with a reason (uses `cancelStaffSession`). Add to the `admin.tsx` nav.
  - **Test:** `022-adm-sessions.test.tsx`.
  - **Skill:** `react-patterns`, `accessibility`.
- [ ] T071 [P] [US2] [ADM] `/admin/promo-codes` and `/admin/signups`: list and act through the existing server
  functions.
  - **Test:** `022-adm-promo-signups.test.tsx`.
- [x] T072 [US2] [ADM] Move feature flags to a server function (FR-032): new `src/lib/feature-flags.functions.ts`
  (admin check + audit). `admin.features.tsx` stops writing from the browser client.
  - **Test:** `022-adm-feature-flags.test.ts`.
- [ ] T073 [P] [US2] [ADM] UI for `archiveCompetitionTestData` (owner-confirmed, dry-run first) on
  `admin.leagues.index.tsx`.
  - **Test:** `022-adm-archive-test-data.test.tsx`.
- [ ] T074 [US2] [ADM] Lane self-audit.

## Lane UX — performance and accessibility (US1)

- [ ] T080 [P] [US1] [UX] `/leagues` CLS 0.222 → < 0.1 (PD D11-F1a): reserve image and card dimensions, skeleton
  heights. **Skill:** `web-perf`.
- [ ] T081 [P] [US1] [UX] `/` LCP 2.67 s → < 2.5 s (PD D11-F2): preload the hero, size the image, defer non-critical
  scripts. **Skill:** `frontend-lighthouse`.
- [ ] T082 [P] [US1] [UX] a11y (PD D11-F3..F6): `/sessions` aria-required-children, named map markers, 44 px
  targets, label-content-name, heading order on `/`.
  - **Test:** `022-ux-a11y.test.tsx` with `axe-core` on the rendered components.
  - **Skill:** `accessibility`.
- [x] T083 [P] [US1] [UX] Stop the consent-route `beforeLoad` console error (PD D9-F2b), and add `attempt` to
  `nearest_mosque_retry` (PD D8-F3).
  - **Test:** `022-ux-consent-and-mosque.test.ts`.
- [ ] T084 [US1] [UX] Lane self-audit.

## Lane MEM — membership truth (US1)

- [x] T090 [US1] [MEM] Expiry and supersede (FR-011) — migration `20261022093000_membership_expiry_supersede.sql`
  plus the tier resolver.
  - **Surface:**
    - stale `active` rows past `period_end` become `expired` (a job with an advisory lock; no TRUNCATE);
    - a new active row supersedes older ones;
    - the resolver picks the highest valid unexpired row (the `021-7a` test already covers the picker).
  - **Test:** PGlite `022-mem-expiry.pglite.test.ts`.
  - **Skill:** `database-migrations`, `engineering-payments-billing-engineer`.
- [x] T091 [US1] [MEM] Lane self-audit. Write a read-only list of the 3 accounts affected live; the cleanup is OWNER.

## Lane AD — AdSense, SEO and content engine (US5)

- [x] T100 [P] [US5] [AD] `public/robots.txt`: add an explicit `User-agent: Mediapartners-Google` allow group. Move
  `public/seo-findings.json`, `seo-audit-history.json` and `sport-hub-qa-*.json` out of `public/` (update their
  readers) or disallow them.
  - **Test:** `022-ad-robots.test.ts`.
- [ ] T101 [P] [US5] [AD] New pages `/cookies`, `/disclaimer` and `/editorial-policy` in the same layout as `/privacy`
  (KILANY (M) SDN BHD). Add footer links. Make `/faq` indexable. Add them to the sitemap.
  - **Wrong:** invented legal claims. Restate what `privacy.tsx` and `terms.tsx` already say, and mark anything new
    "[OWNER REVIEW]".
  - **Test:** `022-ad-trust-pages.test.tsx`.
  - **Skill:** `seo`.
- [ ] T102 [P] [US5] [AD] Founder author page in `authors.$slug.tsx`: bio from `docs/content/owner-notes.md`
  (owner-written), `Person` JSON-LD via `buildFounderPersonNode`, and an editorial-policy link on `blog.$slug.tsx`.
  - **Test:** `022-ad-author.test.tsx`.
- [ ] T103 [US5] [AD] Data-driven city/sport pages (FR-053): replace the hard-coded "RM10–RM30" and the template
  FAQs in `$sportCity.tsx`, `SportLanding.tsx` and the static city routes with a server read (min/max session price,
  counts, the next 3 sessions). Keep noindex for empty pages.
  - **Test:** `022-ad-city-data.test.ts`.
- [ ] T104 [US5] [AD] Template product articles become noindex until enriched (`metadata.auto=true` and no
  `metadata.enriched`). Deleting a product unpublishes its article (PD D11-F9) — `publish-effects.server.ts`.
  - **Test:** `022-ad-product-article.test.ts`.
- [ ] T105 [US5] [AD] Point the publish cron at the production host (FR-055) — migration
  `20261022096000_publish_cron_host.sql`.
  - **Test:** a PGlite or SQL text test asserts no `lovable.app` host remains.
- [x] T106 [US5] [AD] AdSense review-window loader flag (FR-057), `src/lib/ads-config.ts`: when
  `ADS_REVIEW_MODE=1`, the loader script is injected site-wide with no ad units. Document it for the owner.
  - **Test:** `022-ad-review-mode.test.ts`.
- [x] T107 [US5] [AD] Make the content engine runnable. `.claude/skills/ilwir-article-engine/SKILL.md` exists; add
  `docs/content/RUN_ARTICLE_ENGINE.md` with:
  - the one-line prompt;
  - how to schedule it every 2 days (Claude `schedule` routine, or paste into any task runner);
  - how to pause it.
  - It depends on T058 (MCP `store_create_article`).
- [ ] T109 [US5] [AD] AEO/GEO (FR-058).
  - Answer-first summary blocks on blog guides and sport-city hubs.
  - `FAQPage` / `HowTo` JSON-LD only where the content is real.
  - `Organization.sameAs` consistent (the `__root.tsx` org node).
  - `src/routes/llms[.]txt.ts` covers hubs and indexable public sessions.
  - Entity naming consistent: ILWIR SPORTS; KILANY (M) SDN BHD.
  - **Test:** `022-ad-aeo.test.ts`.
  - **Skill:** `marketing-aeo-foundations`, `marketing-agentic-search-optimizer`, `marketing-ai-citation-strategist`;
    expert `wb-expert-brand-geo-visibility-analyst`.
- [ ] T108 [US5] [AD] Lane self-audit.

## Lane HP — HitPay live (US3, owner-gated)

- [x] T110 [P] [US3] [HP] Fix the stale docs (FR-015): the OWNER_REQUEST_LEDGER HitPay row must say `HITPAY_LIVE_*`;
  correct the runbook's line citations; reconcile with `docs/HITPAY_GO_LIVE.md` and
  `docs/ai/HITPAY_PRODUCTION_CUTOVER.md` (one canonical doc; the others link to it).
- [x] T111 [US3] [HP] Write `docs/hitpay-live-checklist.md`: a numbered owner checklist with exact clicks and
  expected screens.
  - Gates G1–G6 come from the runbook.
  - Then: business verified; Card, FPX and DuitNow on; Recurring on; live webhook URL plus 5 events; paste the 3
    `HITPAY_LIVE_*` secrets.
  - Then: dry check on `/admin/payments-health`; set `HITPAY_MODE=live`; Publish; RM 1 test; refund; membership
    test.
  - Then: rollback.
- [x] T112 [US3] [HP] Make `/admin/payments-health` show live-credential presence (names only) and the current mode.
  Read-only.
  - **Test:** `022-hp-health.test.tsx`.
- [x] T113 [US3] [HP] Keep `specs/022-launch-exit-control-and-growth/HITPAY_FLIP_PROMPT.md` (the one-time occasion
  prompt, run only after Phase D = 100%) current with what T114 finds.
- [x] T114 [US3] [HP] Research the latest **official** HitPay material:
  - docs and API changes;
  - the live vs sandbox hosts;
  - webhook events and signature;
  - test cards;
  - any HitPay CLI;
  - the HitPay MCP connector tools;
  - HitPay agent skills (and the repo `.claude/skills/hitpay`).
  - Write `docs/hitpay-latest.md` with source URLs and access dates.
  - Any change that affects `src/lib/hitpay-mode.ts` or `api.public.webhooks.hitpay.ts` becomes a NEW-TASK.
  - **DONE** — `docs/hitpay-latest.md`, accessed 2026-10-22, ten sections with per-page "last modified"
    dates. Nothing found that changes `hitpay-mode.ts` or the webhook route's verification (both are
    already correct, and the salt resolution is ahead of the documented single-salt model). One NEW-TASK
    raised: **T190**, the deprecated `webhook` parameter, appended under "Phase R — appended" and closed.
  - **Skill:** `hitpay`; agent `researcher`.

## Lane REC — reconciliation of older specs (US6)

- [ ] T120 [US6] [REC] Build `reconciliation.md`. Take the inventory (202 open tasks across specs 001–020, 140
  checklist items, 27 OWNER_REQUEST_LEDGER rows, 7 store-first rows, 204 `open-ledger.json` rows, 368
  `missing-ledger-dispositions.json` gaps) and work in batches of 25.
  - Each row: `source:line | text | disposition (CLOSED-PROVEN / STALE / OWNER / NEW-TASK) | evidence`.
  - The evidence must be a file:line, a test name or a live SELECT result. **Negative control** before any "absent".
- [x] T121 [US6] [REC] Close the known stale rows with proof (FR-061): the spec-021 migrations applied (SELECT
  `supabase_migrations.schema_migrations` 20261017090000..20261020090000 = 15); the ledger N1; HANDOFF "not applied"
  lines.
- [ ] T122 [US6] [REC] For every NEW-TASK row, append a task to this file under "Phase R — appended" using the same
  contract. `speckit-converge` picks them up.

## Lane RV — reviews, recaps, article social, journal (US7)

- [ ] T140 [US7] [RV] `session_reviews` schema + RPCs (FR-070) — migration `20261022097000_session_reviews.sql`.
  - **Surface:**
    - the table plus RLS: the reviewer owns their row; public read only `status='visible' AND consent_public`;
      staff read all;
    - `submit_session_review(session_id, stars, tags, text, consent)` SECURITY DEFINER pinned to `auth.uid()`,
      which checks a QR-verified attendance row, the 14-day window, not-host and the unique pair;
    - `reply_session_review` (host, once);
    - `moderate_session_review` (staff, reason, audited).
  - **Wrong:**
    - trusting a client flag for attendance;
    - letting the host review themselves;
    - an XP grant inside the client.
  - **Test:** PGlite `022-rv-session-reviews.pglite.test.ts` (each refusal path plus the happy path).
  - **Skill:** `database-migrations`, `security-review`.
- [ ] T141 [US7] [RV] Rating-neutral review XP (FR-071) via the existing XP authority (find the award function the
  QR check-in uses).
  - +10 once per (session, reviewer), whatever the stars.
  - **Test:** `022-rv-review-xp.pglite.test.ts`, which proves 1★ and 5★ get the same XP.
- [ ] T142 [US7] [RV] Review UI: an animated star picker + tags + text on the session page after the session ends,
  with the XP disclosure line.
  - Reduced motion and RTL respected; 375 px first.
  - **Test:** `022-rv-review-ui.test.tsx`.
  - **Skill:** `awwwards-ui`, `motion-ui`, `emil-design-eng`, `no-ai-slop`, `accessibility`.
- [ ] T143 [US7] [RV] Host nudges (FR-072): a "Collect reviews" card (WhatsApp share deep link) and the player
  prompt, through the existing notifications path (cap 2).
  - **Test:** `022-rv-nudges.test.ts`.
- [ ] T144 [US7] [RV] Premium recap page (FR-073) — `src/routes/sessions.$sessionId.recap.tsx` and its components.
  - The index/noindex rule follows the threshold.
  - `SportsEvent` + `aggregateRating` per the guidelines.
  - The "Turn into article" button calls `store_create_article` through the engine.
  - **Coordination:** this file belongs to lane SE. Lane RV takes it over for T144, and SE finishes T021 first;
    write that in `lanes/rv.md`.
  - **Test:** `022-rv-recap.test.tsx`.
- [ ] T145 [US7] [RV] Article social (FR-074) — migration `20261022098000_article_comments_reactions.sql`.
  - The comment and reaction tables plus RLS, rate limit and the moderation RPC.
  - The premium article layout in `blog.$slug.tsx`. Lane AD owns that file and finishes T102 first; RV takes over
    after.
  - **Test:** PGlite `022-rv-comments.pglite.test.ts` + `022-rv-article-layout.test.tsx`.
- [ ] T146 [US7] [RV] `/journal` hub (FR-075): upgrade `blog.index.tsx` (AD hands it over after T101) into the
  premium hub with live counts only.
  - **Test:** `022-rv-journal.test.tsx`.
  - **Skill:** `awwwards-ui`, `high-end-visual-design`, `design-taste-frontend`.
- [ ] T147 [US7] [RV] MCP content tool files (FR-076): `src/lib/mcp/tools/get-session-reviews.ts`,
  `host-request-reviews.ts`, `admin-reviews-moderate.ts`, `share-article.ts`, `admin-article-comments-moderate.ts`.
  - Write a REQUEST to lane MCP to register them in `index.ts`.
  - **Test:** `022-rv-mcp-content.test.ts` (allowed / refused / audited).
- [ ] T148 [US7] [RV] Connector guide page (FR-076) at `src/routes/settings.account.connections.tsx`: what the ILWIR
  MCP does, tools by role, example prompts.
  - **Test:** `022-rv-connector-guide.test.tsx`.
- [ ] T180 [US7] [RV] Guest and signed-in reviews (FR-084) — extend T140's migration and RPCs before they are
  applied (one file, `20261022097000`).
  - **Surface:**
    - `reviewer_kind` (`verified` / `member` / `guest`) and `verified_attendance boolean`, set **server-side** from
      the QR attendance row;
    - guest fields (`guest_name`, `guest_email_hash`; the email is never stored in plain text and never shown);
    - status `pending` for guests;
    - `submit_guest_session_review` (anon + Turnstile token verified server-side through
      `src/lib/turnstile.functions.ts`, rate limit per IP-hash and email-hash);
    - aggregate = verified reviews only.
  - **Wrong:** trusting a client "verified" flag; storing the guest email in plain text; counting guest reviews in
    `aggregateRating`.
  - **Test:** PGlite `022-rv-guest-reviews.pglite.test.ts` and `022-rv-turnstile-guest.test.ts`.
  - **Skill:** `security-review`, `database-migrations`.
- [ ] T181 [US7] [RV] Blue tick, unverified tip and sign-in nudge in the review UI.
  - Reuse the VerifiedTick visual.
  - The plain-text tip for joined-but-unscanned reviewers (the spec FR-084 wording).
  - The calm sign-in nudge, with the draft kept through sign-in (sessionStorage) and a return to the form.
  - The guest form: name, email, Turnstile.
  - All 7 locales via i18n keys. **REQUEST to LG** for the i18n file, or add the keys in RV's own namespace file if
    i18n supports splitting; check first.
  - **Test:** `022-rv-review-ui-kinds.test.tsx`.
  - **Skill:** `better-writing` (microcopy), `accessibility`, `product-behavioral-nudge-engine` (ethical nudges
    only).
- [ ] T182 [US7] [RV] Review photos go to the Gallery (FR-085): up to 4 photos via `src/lib/gallery.ts`, in a
  session-linked album (album type `session`).
  - The "Saved to your Memories… Profile → Gallery" line.
  - The recap shows only consented photos; staff can hide.
  - **Test:** `022-rv-review-photos-gallery.test.ts`.
- [ ] T183 [US7] [RV] Review deep link and MCP tool (FR-086): route `src/routes/sessions.$sessionId.review.tsx`
  (opens the sheet; signed-out lands on the guest form) and the tool file
  `src/lib/mcp/tools/get-session-review-link.ts` (REQUEST to MCP to register it).
  - It returns the link, the WhatsApp text and the OG image.
  - **Test:** `022-rv-review-link.test.ts`.
- [ ] T184 [US7] [RV] Auto recap on session end (FR-087).
  - Hook into the existing session-completion path: find where status becomes completed/ended (a cron or trigger)
    and build the recap data there.
  - A new `src/routes/sitemap-recaps[.]xml.ts` lists qualifying recaps only.
  - IndexNow ping on qualify (key file served from `public/`; the key value is non-secret by design).
  - Internal links from the host profile, the city hub and `/journal`.
  - **Wrong:** indexing every recap; making uniqueness depend on the title.
  - **Test:** `022-rv-auto-recap.test.ts` and `022-rv-recap-sitemap.test.ts`.
  - **Skill:** `seo`; expert `wb-expert-seo-expert`.
- [ ] T185 [US7] [RV] Inline review moderation in the staff lens (FR-089).
  - **Surface:**
    - a `ReviewStaffChip` (hide / restore / delete) on every review render site (session, recap, host profile,
      article comments), shown only when `useStaffLens()` is ON **and** `getMyStaffStatus` confirms a role;
    - `moderate_session_review(review_id, action hide|restore|soft_delete|purge, reason)`, which is server-authorized:
      hide/restore for moderator and up, soft_delete/purge for admin only;
    - reason required (≥ 8 chars); one `admin_audit_log` row per action;
    - aggregate recomputed in the same transaction;
    - soft-deleted reviews are recoverable for 30 days on a new `/admin/reviews` list (filter: hidden / deleted /
      pending guest);
    - the same for article comments.
  - **Wrong:**
    - client-only gating;
    - a hard delete without the soft-delete step;
    - a stale aggregate or a stale JSON-LD count after a hide.
  - **Test:** PGlite `022-rv-review-moderation.pglite.test.ts` (player refused / moderator hide ok / moderator
    delete refused / admin delete ok / aggregate updated / audit row) and `022-rv-staff-chip.test.tsx` (hidden when
    the lens is off or the role is missing).
  - **Skill:** `security-review`, `react-patterns`.
- [ ] T149 [US7] [RV] Lane self-audit + TIER PERK IDEAS in `lanes/rv.md`.

## Lane DX — diagnostics and staff lens UX (US8)

- [x] T150 [US8] [DX] The `DiagnosticsCard` component (FR-077) in `src/components/staff/DiagnosticsCard.tsx`.
  - Plain-language names, a status chip, seconds with a threshold, counts, and on failure "What this means / What to
    do / Copy error".
  - Replace the Home feed diagnostics panel. Find it by the literal "Home feed diagnostics" and migrate the other
    admin diagnostic panels to the card.
  - **Test:** `022-dx-diagnostics-card.test.tsx`.
  - **Skill:** `better-interface`, `make-interfaces-feel-better`, `accessibility`.
- [x] T151 [US8] [DX] Per-user error view on member profiles in the staff lens: "This member hit N errors today",
  readable causes from `client_errors` (no PII, no stack).
  - **DONE `052ffc11c`** — reads `client_error_occurrences` (see the ledger for why `client_errors` is the wrong
    table); groups by `source::message`; caps at 500 rows / 200 messages and prints "capped" instead of a
    number that looks exact; stack, context and the UA hash are never selected. 19/19.
  - It reuses the admin error functions; the server checks the staff role.
  - **Test:** `022-dx-user-errors.test.ts`.
- [x] T152 [US8] [DX] Staff lens toggle redesign (FR-078): `StaffLensToggle.tsx`, `StaffLensBanner.tsx`,
  `use-staff-lens.ts`.
  - The pill toggle, the first-use explainer, the "Back to member view" banner, the kill switch kept.
  - Diagnostics render only when the lens is ON and staff is server-confirmed.
  - **Test:** `022-dx-staff-lens.test.tsx`.
- [x] T153 [US8] [DX] Lane self-audit.

## Lane SM — MCP store and sessions final stage (US9)

SM owns the existing tool files `src/lib/mcp/tools/store-*.ts`, `admin-*product*.ts`, `publish-product-page.ts`,
`attach-product-media-with-confirmation.ts`, `host-*.ts` and `draft-edit-*.ts`, for bug fixes. New tools stay with
lane MCP.

- [ ] T160 [US9] [SM] Store contract matrix (FR-079): `src/test/022-sm-store-mcp-matrix.test.ts`.
  - It drives the MCP tool handlers against a fake Supabase and an in-memory feed builder.
  - Every product type × every action asserts the propagation targets (PDP data, grid, quote price, feeds, sitemap
    entry, JSON-LD, article state, one audit row, cache invalidation).
  - Write it first (red), then fix each gap. Store lib fixes go through a REQUEST to lane S.
  - **Skill:** `mcp-server-patterns`, `engineering-payments-billing-engineer`.
- [ ] T161 [US9] [SM] Price-edit propagation: an edited price must change the PDP, the cart quote, the feeds and
  JSON-LD on the next read (no stale cache).
  - Find the caches (react-query keys, `store-public-catalogue-eligibility.ts`, the feed builder) and add the
    invalidation.
  - **Test:** `022-sm-price-propagation.test.ts`.
- [ ] T162 [US9] [SM] Sessions contract matrix (FR-080): `src/test/022-sm-session-mcp-matrix.test.ts`. Every host
  tool action asserts the propagation targets. Fix the gaps.
- [ ] T163 [US9] [SM] Raw DB errors never reach the caller: every tool maps Postgres codes to
  `[code] tool: message — hint` (extends the D9 contract).
  - **Test:** `022-sm-error-mapping.test.ts`.
- [ ] T164 [US9] [SM] Phase D live runners: `scripts/qa/dsm-store-mcp-live.mjs` and `dsm-session-mcp-live.mjs`.
  - They use only `[QA]`-titled fixtures created and archived by the run itself.
  - Dry-run mode for Phase B.
- [ ] T165 [US9] [SM] Lane self-audit.

## Lane RF — refactor (FR-081), runs after the other lanes converge

- [ ] T170 [RF] Dead and duplicate code sweep: the `knip`/`ts-prune` style listing via the `refactor-cleaner` agent.
  Remove only provably unused code (0 importers, 0 route refs). Tests stay green; bundle size before and after.
  - **Skill:** `code-simplifier`.

## Lane RS — audience research (FR-082), docs only

- [ ] T175 [RS] `docs/research/audience-2026-10.md`: cited deep research.
  - It covers motivations, trust, money anxiety, sisters' privacy, faith fit, WhatsApp-group pain points, review
    psychology, and the benchmarks (Kotam, DeuceLeague, Playtomic).
  - End with 10 concrete recommendations mapped to tasks. Any new one becomes a Phase R task.
  - **Skill:** `deep-research`; experts `wb-expert-user-experience-researcher`, `wb-expert-malaysia-marketing-expert`.

## Phase C and Phase D hooks (not Phase B)

- [ ] T130 [Phase C] Review: `review` + `security-review` + `code-reviewer`. Gate. Apply migrations 090000–096000
  live (dry run → apply → re-read). Push through the guard. Owner Publish.
- [ ] T131 [Phase D] Run the v4 lanes on the published SHA: AUTH, GATE, SESSIONS, STORE, PAY, MCP, MEMBERSHIPS,
  FLEX, TEAM, SECURITY, DESIGN/I18N/PERF, SEO. Use the T024/T030/T037 runners and the existing `scripts/qa/*`.
  - The error-log diff must be 0 new.
  - The Senior Product Experience Auditor score must be ≥ 80.
- [ ] T132 [Phase D] TestSprite on the live URL across every CUJ (extend the 4 plans in `.testsprite/`), then
  `speckit-converge` over 021 and 022.

## Phase R — appended by reconciliation (T122)

### T190 — raised by HP T114 (HitPay research), not by reconciliation

- [x] T190 [US3] [HP] Stop sending the deprecated `webhook` parameter on payment-request creation.
  - **Source:** <https://docs.hitpayapp.com/apis/guide/online-payments> FAQ — *"the `webhook` parameter in the
    payment request API is **deprecated** and should not be used"*. Accessed 2026-10-22. Recorded in
    `docs/hitpay-latest.md` §5.1.
  - **Why it is not merely cosmetic:** delivery is now governed entirely by the dashboard endpoints
    (Developers → Webhook Endpoints). An ignored parameter is ignored — but the line read like the thing that
    delivers the event. Remove or rename the dashboard endpoint and the code looks correct while every
    payment silently stops confirming.
  - **Fix:** delete `webhook:` from the `URLSearchParams` body at all three create sites
    (`commerce-payment.server.ts`, `entry-checkout.server.ts`, `club-fees.functions.ts`) and leave a comment
    at each naming the dashboard path as the only place delivery is configured. Drop the now-dead 4th
    `origin` parameter of `startQuotedStorePayment` (it existed only to build that URL) and its two call
    sites, so nobody rebuilds the deprecated URL through it later.
  - **Test:** `022-hp-deprecated-webhook-param.test.ts`.
  - **Skill:** `hitpay`.
  - **Negative control:** the RED was 7 failures — 3 × "deprecated webhook parameter still sent", 3 × "has no
    pointer to where webhooks are now configured", 1 × "is not merely renamed". The three "still sends the
    fields that actually create the request" assertions passed throughout, so the RED was about the
    deprecated key and not about an unreadable file.
  - **Also asserted:** the fix is not a rename (no other key carries the webhook URL as a value) and not a
    gutted body (`amount`, `currency`, `reference_number`, `redirect_url` all survive).

### Appended by T120/T122

(empty until T120 runs)

## Traceability (FR → tasks)

| FR | Tasks |
|---|---|
| FR-001 | T001, T131 |
| FR-002 | T030 |
| FR-003 | T020 |
| FR-004 | T021, T022, T023 |
| FR-005 | T024, T131 |
| FR-006 | T037, T131 |
| FR-007 | T010, T011, T012, T013, T014, T015 |
| FR-008 | T040, T041, T042 |
| FR-009 | T026, T080, T081, T082 |
| FR-010 | T067, T083 |
| FR-011 | T090, T091 |
| FR-012 | T016 |
| FR-013 | T132 |
| FR-014 | T111 |
| FR-015 | T110 |
| FR-016 | T065, T112 |
| FR-017 | T111, HITPAY_FLIP_PROMPT.md |
| FR-018 | T113, T114 |
| FR-020..FR-035 | T050–T066 (one tool per task) |
| FR-036 | T043 |
| FR-037 | T044 |
| FR-038 | T070, T071, T073 |
| FR-040 | T031 |
| FR-041 | T032 |
| FR-042 | T035 |
| FR-043 | T033 |
| FR-044 | T034 |
| FR-045 | T036 |
| FR-046 | T039 |
| FR-050 | T100 |
| FR-051 | T101 |
| FR-052 | T102 |
| FR-053 | T103 |
| FR-054 | T104 |
| FR-055 | T105 |
| FR-056 | T107 |
| FR-057 | T106 |
| FR-058 | T109 |
| FR-059 | T026 |
| FR-060 | T120 |
| FR-061 | T121 |
| FR-062 | T122 |
| FR-070 | T140 |
| FR-071 | T141 |
| FR-072 | T142, T143 |
| FR-073 | T144 |
| FR-074 | T145 |
| FR-075 | T146 |
| FR-076 | T147, T148 |
| FR-077 | T150, T151 |
| FR-078 | T152 |
| FR-079 | T160, T161, T163, T164 |
| FR-080 | T162, T163, T164 |
| FR-081 | T170 |
| FR-082 | T175 |
| FR-083 | AD lane T107 (engine) + spec rule (no paid traffic) |
| FR-084 | T180, T181 |
| FR-085 | T182 |
| FR-086 | T183 |
| FR-087 | T184 |
| FR-088 | spec rule + T143, T184 (real-traffic loop) |
| FR-089 | T185 |

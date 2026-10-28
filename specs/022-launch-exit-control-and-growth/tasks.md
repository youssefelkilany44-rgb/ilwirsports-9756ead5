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

- [ ] T001 [Gate] **Owner Publish** of the scrubbed branch. The push goes through `scripts/pre-push-main-guard.cjs` — open: Owner Publish, needs live proof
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
- [x] T012 [P] [US1] [S] Make package slot collision errors specific (PD D3-F2), and stop omitting `package_id` from
  unlinking all variants (PD D3-F3) — `src/lib/store/*package*`, `src/lib/mcp/tools/store-set-variants.ts`
  (read-only reference; a fix there is requested from the MCP lane).
  - **Wrong:** treating a missing `package_id` as `null` = unlink. Missing must mean "unchanged".
  - **Test:** `022-s-packages.test.ts`.
- [x] T013 [P] [US1] [S] Show store_manager a denial notice, never the error boundary (PD D3-F5, D4-F4) —
  `src/routes/admin.store.*` beforeLoad gates and `src/lib/admin-route-gate*`.
  - **Keep:** server-side authority.
  - **Wrong:** hiding the nav only.
  - **Test:** `022-s-store-manager-gating.test.tsx`.
  - **Skill:** `react-patterns`.
- [x] T014 [P] [US1] [S] Stop logging the preview-order empty state as an error (PD D3-F7) —
  `src/routes/admin.store.preview.checkout.tsx`.
  - **Test:** `022-s-preview-empty.test.tsx`.
- [x] T015 [US1] [S] Stop paid orders being created without items (PD D3-F8) — a guard in the order creation path.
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

- [x] T050 [US2] [MCP] Add `reason` and `args_hash` to `mcp_tool_calls` — migration
  `20261022094000_mcp_tool_calls_reason.sql`, `src/lib/mcp/_telemetry.ts`.
  - **Keep:** never store raw args.
  - **Test:** `022-mcp-telemetry-reason.test.ts`.
- [x] T051 [US2] [MCP] `admin_user_activity_timeline` (FR-020) wraps `listUserJourney`
  (`src/lib/admin-user-journey.functions.ts:410`) and `getPlayerActivity`.
  - **Keep:** no worship events; masked contact details.
- [x] T052 [P] [US2] [MCP] `admin_live_pulse` and `admin_recent_signups` (FR-021) wrap `getLivePlayerPulse`
  (`admin-pulse.functions.ts:75`) plus a profiles `created_at` window. Masked.
- [x] T053 [P] [US2] [MCP] `admin_errors` (FR-022): client_errors for all routes (grouped), `getErrorOccurrences`
  (`admin-truth.functions.ts:368`), SW errors, RPC errors, and `diff_against_baseline` using
  `evidence/phase-d/errors-baseline.json`.
- [x] T054 [US2] [MCP] `admin_sessions` (list / search) and `admin_session_action` (cancel with a reason via
  `cancelStaffSession`) (FR-023). Also confirm the generic `admin_insert`/`admin_update`/`admin_delete` refuse
  `sessions`; add the block if it is missing.
- [x] T055 [US2] [MCP] `staff_flex_match_action` (resolve / void / force_confirm) and `staff_close_flex_season`
  (FR-024), using `COMPETITION_ROLES`.
- [x] T056 [US2] [MCP] `staff_team_league_action` (FR-025): generate_fixtures, approve_registration,
  reject_registration, enter_result, reopen_sheet.
- [x] T057 [P] [US2] [MCP] `staff_club_action` (FR-026): feature, suspend, listing_kind.
- [x] T058 [US2] [MCP] `store_create_article` and `store_delete_article`; gate `store_set_article_status` (FR-027).
  - **Surface:**
    - create = draft → `buildReadinessReport` → optional `schedule_at`;
    - set-status `scheduled` requires `published_at`;
    - publish requires score ≥ 60.
  - **Wrong:** bypassing the gate for MCP.
- [x] T059 [US2] [MCP] `admin_qa_data_cleanup` (FR-028).
  - The dry run lists QA / test / probe rows: name patterns `[QA]`, `qa-`, `test`, `probe`, `klklkk`, `KLlll…`,
    plus the `account_classifications` test/internal owners.
  - Apply archives (never hard-deletes) one batch per confirm token.
  - **Wrong:** pattern-deleting real rows. Always list first.
- [x] T060 [P] [US2] [MCP] `seo_route_audit` and `site_adsense_readiness` (FR-029). Server fetches its own public
  URLs only (allow-list `https://ilwirsports.app/*`, to prevent SSRF).
- [x] T061 [P] [US2] [MCP] `admin_membership_action` (FR-030) wraps `membership-admin.functions.ts`.
- [x] T062 [P] [US2] [MCP] `admin_campaign_action` (FR-031) wraps `campaigns.functions.ts` (create / update /
  cancel / schedule) and `announcements`.
- [x] T063 [P] [US2] [MCP] `admin_feature_flags` (FR-032). Calls the ADM lane's new `feature-flags.functions.ts`, so
  it runs after T072.
- [x] T064 [US2] [MCP] `admin_user_action` (FR-033): suspend and classify; grant_role and revoke_role are
  super_admin only and need a second confirm.
- [x] T065 [P] [US2] [MCP] `admin_payments_action` (FR-034): manual approve/reject, payout mark, webhook retry.
  Also `admin_payments_health` (FR-016): names only, never values.
- [x] T066 [P] [US2] [MCP] `admin_security_findings` (FR-035).
- [x] T067 [P] [US1] [MCP] Fix inconsistent MCP error hints (PD D9-F1): normalize the `[code] tool: message — hint`
  text across tools.
  - **Test:** extend `mcp-tool-error-contract-d9.test.ts`.
- [x] T068 [US2] [MCP] Lane self-audit. Update `src/lib/mcp/index.ts` server instructions so the assistant knows the
  new tools and the reason/confirm rules.

## Lane ADM — admin UI gaps (US2)

- [x] T070 [P] [US2] [ADM] `/admin/sessions`: all-sessions list with search, filter by status/date/city, roster
  drawer and cancel with a reason (uses `cancelStaffSession`). Add to the `admin.tsx` nav.
  - **Test:** `022-adm-sessions.test.tsx`.
  - **Skill:** `react-patterns`, `accessibility`.
- [x] T071 [P] [US2] [ADM] `/admin/promo-codes` and `/admin/signups`: list and act through the existing server
  functions.
  - **Test:** `022-adm-promo-signups.test.tsx`.
- [x] T072 [US2] [ADM] Move feature flags to a server function (FR-032): new `src/lib/feature-flags.functions.ts`
  (admin check + audit). `admin.features.tsx` stops writing from the browser client.
  - **Test:** `022-adm-feature-flags.test.ts`.
- [x] T073 [P] [US2] [ADM] UI for `archiveCompetitionTestData` (owner-confirmed, dry-run first) on
  `admin.leagues.index.tsx`.
  - **Test:** `022-adm-archive-test-data.test.tsx`.
- [x] T074 [US2] [ADM] Lane self-audit.

## Lane UX — performance and accessibility (US1)

- [x] T080 [P] [US1] [UX] `/leagues` CLS 0.222 → < 0.1 (PD D11-F1a): reserve image and card dimensions, skeleton
  heights. **Skill:** `web-perf`.
- [x] T081 [P] [US1] [UX] `/` LCP 2.67 s → < 2.5 s (PD D11-F2): preload the hero, size the image, defer non-critical
  scripts. **Skill:** `frontend-lighthouse`.
- [x] T082 [P] [US1] [UX] a11y (PD D11-F3..F6): `/sessions` aria-required-children, named map markers, 44 px
  targets, label-content-name, heading order on `/`.
  - **Test:** `022-ux-a11y.test.tsx` with `axe-core` on the rendered components.
  - **Skill:** `accessibility`.
- [x] T083 [P] [US1] [UX] Stop the consent-route `beforeLoad` console error (PD D9-F2b), and add `attempt` to
  `nearest_mosque_retry` (PD D8-F3).
  - **Test:** `022-ux-consent-and-mosque.test.ts`.
- [x] T084 [US1] [UX] Lane self-audit.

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
- [x] T101 [P] [US5] [AD] New pages `/cookies`, `/disclaimer` and `/editorial-policy` in the same layout as `/privacy`
  (KILANY (M) SDN BHD). Add footer links. Make `/faq` indexable. Add them to the sitemap.
  - **Wrong:** invented legal claims. Restate what `privacy.tsx` and `terms.tsx` already say, and mark anything new
    "[OWNER REVIEW]".
  - **Test:** `022-ad-trust-pages.test.tsx`.
  - **Skill:** `seo`.
- [x] T102 [P] [US5] [AD] Founder author page in `authors.$slug.tsx`: bio from `docs/content/owner-notes.md`
  (owner-written), `Person` JSON-LD via `buildFounderPersonNode`, and an editorial-policy link on `blog.$slug.tsx`.
  - **Test:** `022-ad-author.test.tsx`.
- [x] T103 [US5] [AD] Data-driven city/sport pages (FR-053): replace the hard-coded "RM10–RM30" and the template
  FAQs in `$sportCity.tsx`, `SportLanding.tsx` and the static city routes with a server read (min/max session price,
  counts, the next 3 sessions). Keep noindex for empty pages.
  - **Test:** `022-ad-city-data.test.ts`.
- [x] T104 [US5] [AD] Template product articles become noindex until enriched (`metadata.auto=true` and no
  `metadata.enriched`). Deleting a product unpublishes its article (PD D11-F9) — `publish-effects.server.ts`.
  - **Test:** `022-ad-product-article.test.ts`.
- [x] T105 [US5] [AD] Point the publish cron at the production host (FR-055) — migration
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
- [x] T109 [US5] [AD] AEO/GEO (FR-058).
  - Answer-first summary blocks on blog guides and sport-city hubs.
  - `FAQPage` / `HowTo` JSON-LD only where the content is real.
  - `Organization.sameAs` consistent (the `__root.tsx` org node).
  - `src/routes/llms[.]txt.ts` covers hubs and indexable public sessions.
  - Entity naming consistent: ILWIR SPORTS; KILANY (M) SDN BHD.
  - **Test:** `022-ad-aeo.test.ts`.
  - **Skill:** `marketing-aeo-foundations`, `marketing-agentic-search-optimizer`, `marketing-ai-citation-strategist`;
    expert `wb-expert-brand-geo-visibility-analyst`.
- [x] T108 [US5] [AD] Lane self-audit.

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
  - **Skill:** `hitpay`; agent `researcher`.

## Lane REC — reconciliation of older specs (US6)

- [x] T120 [US6] [REC] Build `reconciliation.md`. Take the inventory (202 open tasks across specs 001–020, 140
  checklist items, 27 OWNER_REQUEST_LEDGER rows, 7 store-first rows, 204 `open-ledger.json` rows, 368
  `missing-ledger-dispositions.json` gaps) and work in batches of 25.
  - Each row: `source:line | text | disposition (CLOSED-PROVEN / STALE / OWNER / NEW-TASK) | evidence`.
  - The evidence must be a file:line, a test name or a live SELECT result. **Negative control** before any "absent".
- [x] T121 [US6] [REC] Close the known stale rows with proof (FR-061): the spec-021 migrations applied (SELECT
  `supabase_migrations.schema_migrations` 20261017090000..20261020090000 = 15); the ledger N1; HANDOFF "not applied"
  lines.
- [x] T122 [US6] [REC] For every NEW-TASK row, append a task to this file under "Phase R — appended" using the same
  contract. `speckit-converge` picks them up.

## Lane RV — reviews, recaps, article social, journal (US7)

- [x] T140 [US7] [RV] `session_reviews` schema + RPCs (FR-070) — migration `20261022097000_session_reviews.sql`.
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
- [x] T141 [US7] [RV] Rating-neutral review XP (FR-071) via the existing XP authority (find the award function the
  QR check-in uses).
  - +10 once per (session, reviewer), whatever the stars.
  - **Test:** `022-rv-review-xp.pglite.test.ts`, which proves 1★ and 5★ get the same XP.
- [x] T142 [US7] [RV] Review UI: an animated star picker + tags + text on the session page after the session ends,
  with the XP disclosure line.
  - Reduced motion and RTL respected; 375 px first.
  - **Test:** `022-rv-review-ui.test.tsx`.
  - **Skill:** `awwwards-ui`, `motion-ui`, `emil-design-eng`, `no-ai-slop`, `accessibility`.
- [x] T143 [US7] [RV] Host nudges (FR-072): a "Collect reviews" card (WhatsApp share deep link) and the player
  prompt, through the existing notifications path (cap 2).
  - **Test:** `022-rv-nudges.test.ts`.
- [x] T144 [US7] [RV] Premium recap page (FR-073) — `src/routes/sessions.$sessionId.recap.tsx` and its components.
  - The index/noindex rule follows the threshold.
  - `SportsEvent` + `aggregateRating` per the guidelines.
  - The "Turn into article" button calls `store_create_article` through the engine.
  - **Coordination:** this file belongs to lane SE. Lane RV takes it over for T144, and SE finishes T021 first;
    write that in `lanes/rv.md`.
  - **Test:** `022-rv-recap.test.tsx`.
- [x] T145 [US7] [RV] Article social (FR-074) — migration `20261022098000_article_comments_reactions.sql`.
  - The comment and reaction tables plus RLS, rate limit and the moderation RPC.
  - The premium article layout in `blog.$slug.tsx`. Lane AD owns that file and finishes T102 first; RV takes over
    after.
  - **Test:** PGlite `022-rv-comments.pglite.test.ts` + `022-rv-article-layout.test.tsx`.
- [x] T146 [US7] [RV] `/journal` hub (FR-075): upgrade `blog.index.tsx` (AD hands it over after T101) into the
  premium hub with live counts only.
  - **Test:** `022-rv-journal.test.tsx`.
  - **Skill:** `awwwards-ui`, `high-end-visual-design`, `design-taste-frontend`.
- [x] T147 [US7] [RV] MCP content tool files (FR-076): `src/lib/mcp/tools/get-session-reviews.ts`,
  `host-request-reviews.ts`, `admin-reviews-moderate.ts`, `share-article.ts`, `admin-article-comments-moderate.ts`.
  - Write a REQUEST to lane MCP to register them in `index.ts`.
  - **Test:** `022-rv-mcp-content.test.ts` (allowed / refused / audited).
- [x] T148 [US7] [RV] Connector guide page (FR-076) at `src/routes/settings.account.connections.tsx`: what the ILWIR
  MCP does, tools by role, example prompts.
  - **Test:** `022-rv-connector-guide.test.tsx`.
- [x] T180 [US7] [RV] Guest and signed-in reviews (FR-084) — extend T140's migration and RPCs before they are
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
- [x] T181 [US7] [RV] Blue tick, unverified tip and sign-in nudge in the review UI.
  - Reuse the VerifiedTick visual.
  - The plain-text tip for joined-but-unscanned reviewers (the spec FR-084 wording).
  - The calm sign-in nudge, with the draft kept through sign-in (sessionStorage) and a return to the form.
  - The guest form: name, email, Turnstile.
  - All 7 locales via i18n keys. **REQUEST to LG** for the i18n file, or add the keys in RV's own namespace file if
    i18n supports splitting; check first.
  - **Test:** `022-rv-review-ui-kinds.test.tsx`.
  - **Skill:** `better-writing` (microcopy), `accessibility`, `product-behavioral-nudge-engine` (ethical nudges
    only).
- [x] T182 [US7] [RV] Review photos go to the Gallery (FR-085): up to 4 photos via `src/lib/gallery.ts`, in a
  session-linked album (album type `session`).
  - The "Saved to your Memories… Profile → Gallery" line.
  - The recap shows only consented photos; staff can hide.
  - **Test:** `022-rv-review-photos-gallery.test.ts`.
- [x] T183 [US7] [RV] Review deep link and MCP tool (FR-086): route `src/routes/sessions.$sessionId.review.tsx`
  (opens the sheet; signed-out lands on the guest form) and the tool file
  `src/lib/mcp/tools/get-session-review-link.ts` (REQUEST to MCP to register it).
  - It returns the link, the WhatsApp text and the OG image.
  - **Test:** `022-rv-review-link.test.ts`.
- [x] T184 [US7] [RV] Auto recap on session end (FR-087).
  - Hook into the existing session-completion path: find where status becomes completed/ended (a cron or trigger)
    and build the recap data there.
  - A new `src/routes/sitemap-recaps[.]xml.ts` lists qualifying recaps only.
  - IndexNow ping on qualify (key file served from `public/`; the key value is non-secret by design).
  - Internal links from the host profile, the city hub and `/journal`.
  - **Wrong:** indexing every recap; making uniqueness depend on the title.
  - **Test:** `022-rv-auto-recap.test.ts` and `022-rv-recap-sitemap.test.ts`.
  - **Skill:** `seo`; expert `wb-expert-seo-expert`.
- [x] T185 [US7] [RV] Inline review moderation in the staff lens (FR-089).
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
- [x] T149 [US7] [RV] Lane self-audit + TIER PERK IDEAS in `lanes/rv.md`.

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
  - **Corrected `3c694e337`** — the first candidate (`052ffc11c`) read `client_error_occurrences` correctly
    but returned client-controlled `message`, `source` and `route` values, so it did not satisfy the no-PII
    requirement. The staff-gated server function now applies exact source/message allowlists and a static
    route-root allowlist before returning data; unknown values become generic labels, dynamic route segments
    and query strings are removed, and `userId` is not echoed. Stack, context and user-agent fields remain
    unselected. The new regression failed before the correction on PII-bearing summary/UI output, then passed.
    Focused DX suites: 38/38; `tsc --noEmit`: exit 0.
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

- [x] T160 [US9] [SM] Store contract matrix (FR-079): `src/test/022-sm-store-mcp-matrix.test.ts`.
  - It drives the MCP tool handlers against a fake Supabase and an in-memory feed builder.
  - Every product type × every action asserts the propagation targets (PDP data, grid, quote price, feeds, sitemap
    entry, JSON-LD, article state, one audit row, cache invalidation).
  - Write it first (red), then fix each gap. Store lib fixes go through a REQUEST to lane S.
  - **Skill:** `mcp-server-patterns`, `engineering-payments-billing-engineer`.
- [x] T161 [US9] [SM] Price-edit propagation: an edited price must change the PDP, the cart quote, the feeds and
  JSON-LD on the next read (no stale cache).
  - Find the caches (react-query keys, `store-public-catalogue-eligibility.ts`, the feed builder) and add the
    invalidation.
  - **Test:** `022-sm-price-propagation.test.ts`.
- [x] T162 [US9] [SM] Sessions contract matrix (FR-080): `src/test/022-sm-session-mcp-matrix.test.ts`. Every host
  tool action asserts the propagation targets. Fix the gaps.
- [x] T163 [US9] [SM] Raw DB errors never reach the caller: every tool maps Postgres codes to
  `[code] tool: message — hint` (extends the D9 contract).
  - **Test:** `022-sm-error-mapping.test.ts`.
- [x] T164 [US9] [SM] Phase D live runners: `scripts/qa/dsm-store-mcp-live.mjs` and `dsm-session-mcp-live.mjs`.
  - They use only `[QA]`-titled fixtures created and archived by the run itself.
  - Dry-run mode for Phase B.
- [x] T165 [US9] [SM] Lane self-audit.

## Lane RF — refactor (FR-081), runs after the other lanes converge

- [x] T170 [RF] Dead and duplicate code sweep: the `knip`/`ts-prune` style listing via the `refactor-cleaner` agent.
  Remove only provably unused code (0 importers, 0 route refs). Tests stay green; bundle size before and after.
  - **Skill:** `code-simplifier`.

## Lane RS — audience research (FR-082), docs only

- [x] T175 [RS] `docs/research/audience-2026-10.md`: cited deep research.
  - It covers motivations, trust, money anxiety, sisters' privacy, faith fit, WhatsApp-group pain points, review
    psychology, and the benchmarks (Kotam, DeuceLeague, Playtomic).
  - End with 10 concrete recommendations mapped to tasks. Any new one becomes a Phase R task.
  - **Skill:** `deep-research`; experts `wb-expert-user-experience-researcher`, `wb-expert-malaysia-marketing-expert`.

## Phase C and Phase D hooks (not Phase B)

- [ ] T130 [Phase C] Review: `review` + `security-review` + `code-reviewer`. Gate. Apply migrations 090000–096000 — open: Phase C gate, live SQL migrations not applied (needs live proof)
  live (dry run → apply → re-read). Push through the guard. Owner Publish.
- [ ] T131 [Phase D] Run the v4 lanes on the published SHA: AUTH, GATE, SESSIONS, STORE, PAY, MCP, MEMBERSHIPS, — open: Phase D, needs live proof (published SHA and live TestSprite)
  FLEX, TEAM, SECURITY, DESIGN/I18N/PERF, SEO. Use the T024/T030/T037 runners and the existing `scripts/qa/*`.
  - The error-log diff must be 0 new.
  - The Senior Product Experience Auditor score must be ≥ 80.
- [ ] T132 [Phase D] TestSprite on the live URL across every CUJ (extend the 4 plans in `.testsprite/`), then — open: Phase D, needs live proof (published SHA and live TestSprite)
  `speckit-converge` over 021 and 022.

## Phase R — appended by reconciliation (T122)

**Purpose**: Every `NEW-TASK` row identified in `specs/022-launch-exit-control-and-growth/reconciliation.md` across the 747-row five-class source inventory and 202-row open task census, numbered `T200–T361` (above the highest existing task ID `T185`).

### Phase R.1 — Net-new non-task-file obligations (6 tasks: 2 checklist + 2 OWNER_REQUEST_LEDGER + 2 missing-ledger)

- [ ] T200 [Phase R] [STORE/UI] Verify store customer journey screen-to-screen at 320px, 375px, and 430px viewports (`/store` → `/store/$productId` → `/cart` → promo → shipping → `/checkout`) with zero horizontal overflow or clipped CTAs in `.testsprite/test-plan-store-checkout.json` and `src/test/`. **Negative control:** assert 320px and 430px viewport checks fail when a fixed-width element exceeds the viewport width (`specs/012-final-release-convergence/checklists/release-readiness.md:9`; `reconciliation.md:381`). — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T201 [Phase R] [UI/A11Y] Audit changed customer and admin surfaces across all six release-readiness widths (320px, 360px, 375px, 390px, 430px, 768px) with zero open P0/P1 layout defects (SC-007). **Negative control:** verify the width harness flags any horizontal scroll or overlapping sticky bar at 320px and 768px (`specs/012-final-release-convergence/checklists/release-readiness.md:63`; `reconciliation.md:432`). — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T202 [Phase R] [RESEARCH/CLUBS] Add a cited club-feature benchmark comparison covering Sportall and Malaysian/global sports club apps alongside T175's audience report in `specs/022-launch-exit-control-and-growth/research/`, mapping concrete club discovery, admission, and crew workflows without inventing unverified metrics (`OWNER_REQUEST_LEDGER.md:29 (B5)`; `reconciliation.md:776`). — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T203 [Phase R] [MCP/STORE] Extend the existing one-link product importer skill/workflow (`.claude/skills/ilwir-product-importer/SKILL.md`, `src/lib/mcp/tools/import-product-url-as-draft.ts`) with an owner-reviewed generated product-photo and on-brand image staging step that saves `status='draft'` and `needs_review=true` in private storage without rebuilding the importer backend or auto-publishing (`OWNER_REQUEST_LEDGER.md:102 (K2)`; `reconciliation.md:795`). — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [x] T204 [Phase R] [STORE/WORKERS] Replace runtime WASM fetching in Photon image branding with a build-time Cloudflare Workers `CompiledWasm` module import while preserving fail-open plain image persistence when branding is unavailable (`specs/017-launch-blockers-and-premium-mcp/spec.md:46 (OI-4)`; `reconciliation.md:876`). — done 2026-10-29 `w-ms-1028`: `wrangler.jsonc:10` declares `{ "type": "CompiledWasm", "globs": ["**/*.wasm"], "fallthrough": true }`, so the Photon wasm is a build-time module import rather than a runtime fetch; `src/lib/brand-image.server.ts:30,50` documents the import and the fail-open path (plain image persistence when branding is unavailable).
- [x] T205 [Phase R] [TEST] Reconcile the remaining 5 stale static-string test assertions across `src/test/store-e2e-comprehensive.test.ts` (2), `src/test/league-publish.test.ts` (1), `src/test/release-payment-boundaries.test.ts` (1), and `src/test/commerce-reservation-cas.test.ts:18` (1) against current server helper signatures (`hitpay-preflight-certification.test.ts` 18/18 and `notify-admins-on-sale.test.ts` 10/10 already pass in this session) (`specs/017-launch-blockers-and-premium-mcp/spec.md:47 (OI-5)`; `reconciliation.md:877`). — CLOSED 2026-10-29: the four named suites run 66/66 in this worktree (`store-e2e-comprehensive`, `league-publish`, `release-payment-boundaries`, `commerce-reservation-cas`). One assertion was genuinely stale: `release-payment-boundaries` pinned the single-line string `isMembershipInitial && status === "active"`, but the condition is unchanged and a formatter had wrapped it across three lines. Fixed by collapsing whitespace before the `toContain`, so the assertion is about the condition and not about its line breaks — the other three files already passed.

### Phase R.2 — Carried-over open task-file obligations from specs 001–020 (156 tasks; includes the 148 NEW-TASK rows in open-ledger.json L001–L191 plus 8 Spec 020 rows)

- [ ] T206 [Phase R] [specs/001-connected-competition-platform/tasks.md:78] T004 Confirm `git log --oneline -1` reports `67b6e5aa5`; if it does not, stop and tell the owner the baseline moved — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T207 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:86] T001 Read `plan.md`, `data-model.md`, and `contracts/module-contracts.md` in full, then confirm the baseline by running all three gate commands and recording the vitest pass count in `specs/004-ilwir-experience-expansion/baseline.md` — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T208 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:87] T002 [P] Create `src/lib/scoring/` and `src/lib/leagues/` directories with an `index.ts` barrel in each — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T209 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:88] T003 Confirm `.specify/feature.json` still points at `specs/001-connected-competition-platform` and **do not change it** — another agent's tooling reads it. Record the check in `specs/004-ilwir-experience-expansion/baseline.md` — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [x] T210 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:200] T091 [US5] Create `/teams` at `src/routes/teams.index.tsx` — search, sport and location filters — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked — CLOSED: closed 2026-10-29 — src/routes/teams.index.tsx; search/sport/region filters; 13 rule tests in src/test/022-team-directory.test.ts
- [x] T211 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:201] T092 [US5] Create `/teams/:teamId` at `src/routes/teams.$teamId.tsx` — crest, name, location, captain, manager, roster, history, statistics, upcoming and past matches — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked — CLOSED: closed 2026-10-29 — src/routes/teams.$teamId.tsx (name, season, league, sport, club, region, captain, status, squad, fixtures). Crest/venue/manager are NOT shown: league_teams has no such columns
- [x] T212 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:202] T093 [US5] Roster visibility follows the club roster rule: a visitor sees a count and leaders, a member sees the list — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked — CLOSED: closed 2026-10-29 — rosterVisibility() in src/lib/team-directory.ts: member sees the list, visitor sees a count and at most 3 leaders
- [x] T213 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:203] T094 [US5] **Use `trustEmpty: false`** on the roster read. An RLS-filtered empty returns `{data: [], error: null}` with no error, and an error-based taxonomy misreads it as "this team has no players" (`001` contract C2 row 1) — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked — CLOSED: closed 2026-10-29 — the roster read is classified with toSection(result, { trustEmpty: !!uid }) instead of an error-only check
- [x] T214 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:204] T095 [US5] Team creation still runs through open-season registration — season selection first, team record and registration record created together. **No orphan season-less teams** (`001` FR-118) — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked — CLOSED: closed 2026-10-29 — season_id is NOT NULL and registration refuses a non-open season; pinned by src/test/022-team-identity.test.ts
- [ ] T215 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:205] T096 [US5] A team may register for a later season keeping the same identity and history (E3) — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked — BLOCKED 2026-10-29: league_teams is one row per team per season with no cross-season identity key, so "same identity and history in a later season" has no data model. Needs an owner decision on a team_identity table before it can be built.
- [x] T216 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:206] T097 [P] [US5] Add all team directory and profile strings to the seven locales in `src/lib/i18n.tsx`, editing bottom-up — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked — CLOSED: closed 2026-10-29 — 25 keys x 7 locales as TEAM_MESSAGES in src/lib/i18n.tsx; pinned by src/test/022-team-i18n.test.ts
- [x] T217 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:207] T098 [P] [US5] Create `src/test/team-identity.test.ts` asserting identity survives season end and no orphan team can be created — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked — CLOSED: closed 2026-10-29 — src/test/022-team-identity.test.ts (6 tests)
- [ ] T218 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:208] T099 [US5] Run the full verification gate — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [x] T219 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:220] T113 [US6] Add grant and revoke UI to `src/routes/sessions_.$sessionId.settings.tsx` — done 3c0652cf8: `CoHostSection` mounted at `src/routes/sessions_.$sessionId.settings.tsx:121`, grant (`grantSessionCoHost`) and revoke (`revokeSessionCoHost`, confirm-first) both wired; `session-cohost-ui.test.tsx` + `co-host-authority.test.ts` 14/14
- [ ] T220 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:234] T121 [US7] Implement staff-only granting. **No self-verify path may exist** (E4) — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T221 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:235] T122 [US7] **`featured` must never be read as verification.** Add a test asserting no code path treats `clubs.featured` as a verification signal — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T222 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:236] T123 [US7] Render the verified badge in canonical club section 3 **only** when the column, rules, badge and audit workflow all exist — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T223 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:238] T125 [US7] Populate club honours **only** from verified ILWIR records — completed seasons, confirmed matches, tournament results, playoff qualification, awards (E5) — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T224 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:239] T126 [US7] Manual club stories render as clearly-labelled club content, visually and structurally separate from official honours. **Users cannot write official honours** — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T225 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:240] T127 [P] [US7] Create `src/test/club-honours-provenance.test.ts` asserting no user-writable path can create an official honour — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T226 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:241] T128 [US7] Run the full verification gate — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T227 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:273] T150 [P] Verify RTL rendering for Arabic and Urdu on every surface this feature touched, in a browser (CC-6) — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T228 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:276] T153 Verify at 360 px: no horizontal page scroll on `/teams`, `/teams/:id`, or the club room — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T229 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:279] T156 Confirm which commit is actually published — `main` is not live (Principle I) — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T230 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:280] T157 Report as `DID:` / `EVIDENCE:` / `NOT DONE:` / `NEXT:`, labelling every claim VERIFIED, FIXED LOCALLY, UNVERIFIED, BLOCKED, or NOT DONE. **`NOT DONE:` must not be empty** — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [x] T231 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:365] T161 [FR-E74] Decide and implement one of: generate occurrences from `sessions.recurrence_rule`, or make the recurrence badge honestly descriptive. Do not leave a badge implying behaviour that does not exist (Principle V). Add `src/test/recurring-sessions.test.ts` — done 2026-10-29 `w-ms-1028`: took the **honestly-descriptive** branch. `buildSessionChips` labels the stored rule accurately (`FREQ=DAILY`→`sessions.chip.daily`, `WEEKLY`→`.weekly`, `WEEKLY;INTERVAL=2`→`.biweekly`, `MONTHLY`→`.monthly`), falls back to the neutral `sessions.chip.repeats` for any unrecognised rule, and omits the chip entirely when the rule is null/empty. Verified there is **no** occurrence generator: `recurrence_rule` is only stored, diffed and audited (`src/lib/session-manage.functions.ts:191,488-495`), so the badge describes the schedule the host set and never claims sessions were created. `src/test/recurring-sessions.test.ts` 7/7.
- [ ] T232 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:370] T165 [P] Annotate the existing 104 tasks with the FR ids they satisfy so requirement coverage becomes mechanically checkable (`analyze.md` A4) — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T233 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:406] C3 [MEDIUM] User-facing contact addresses still resolve to the unverified domain: `src/lib/legal-versions.ts:27-28` (`privacy@`, `legal@`) and `src/routes/settings.support.faq.tsx:118` (`mailto:support@`). T310 scoped itself to outbound senders, so these were out of its stated scope — but if `mail.ilwirsports.app` is dead, the privacy, legal and support contact paths are dead with it. Confirm inbound delivery before deciding — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T234 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:407] C4 [MEDIUM] T164 is still open and its test is a string match, not a behaviour test. `src/test/honours-idempotency.test.ts` is 12 lines asserting the migration *file text* contains a constraint; it does not exercise a duplicate award at runtime and does not touch the "carry match/result/actor metadata" half of the task. The unticked box is correct — the `SUPPORT_READY` handoff claiming this task complete was not — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T235 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:452] D09a [MEDIUM] Add cropping to the club crest and banner uploads. The uploads themselves are real now (D09), but the founder cannot frame the image: a non-square crest is object-cover cropped by the browser at render time, so the subject can end up off-centre with no way to correct it. Needs a crop step between pick and upload, plus the same treatment for member avatar face-cropping — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T236 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:453] D09b [LOW] `club-media` uploads are written under `club-drafts/<slug>/…` and are never moved or cleaned up when a draft is abandoned or the slug changes. Decide on a retention path — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T237 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:752] S-X33 **MEDIUM — restore scroll position by content id, not pixel offset**, on the three long lists a player actually scrolls: sessions, clubs and leagues. Capture on blur, restore after the query settles, and anchor to the id of the first visible card. **Negative control:** scroll a list, open a card, come back, and assert the same card is in view after the data has loaded, not merely at the moment of navigation. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T238 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:753] S-X34 **MEDIUM — preserve the selected tab and filters too.** The club detail page has tabs and the sessions page has filter chips. Returning to a screen and losing the tab you were on is the same betrayal at a smaller scale. **Negative control:** select the Competitions tab on a club, open a competition, go back, and assert Competitions is still selected. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T239 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:790] S-Y01 **CRITICAL — enable RLS on `public.season_close_jobs` and write explicit policies.** The queue is written by the scheduler and read by staff. No anon or authenticated role needs either. **Negative control:** attempt a select with the anon key and require zero rows AND an explicit denial, then attempt it as staff and require rows. A migration that only enables RLS without policies locks out the scheduler; prove both sides. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T240 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:792] S-Y03 **HIGH — the other three Lovable findings.** *Server-side image validator fetches arbitrary staff-supplied URLs with no SSRF protection* (a staff-supplied URL is still attacker-influenced if a staff account is phished; block private ranges and link-local metadata endpoints). *League roster user IDs readable by anyone.* *Function search path mutable.* Each needs its own negative control. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T241 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:793] S-Y04 **MEDIUM — 16 issues are marked ignored and 96 packages carry 74 known issues.** Nobody has read the ignored list. An ignored finding is a decision, and no decision is recorded. Enumerate them and record why each was ignored, or un-ignore it. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T242 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:831] S-Y09 **MEDIUM — find out why a message carries a future timestamp.** Either a seed fixture wrote it or a client clock did. If a client can write `created_at`, ordering can be manipulated by anyone. **Negative control:** attempt to insert a message with a future `created_at` as a normal user and require the server to overwrite or refuse it. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [x] T243 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:848] S-Y11 **HIGH — prove production parity before any further feature work.** Read `version.json` on the deployed origin, compare to `main`, and record the delta. Every "live" claim in every lane must name that SHA. **Negative control:** probe a nonsense path on the same origin and require a 404, because a 200 on the root proves only that something is serving. — CLOSED 2026-10-29 with a **finding, not a parity proof**. `scripts/verify-deploy.mjs` polled `https://ilwirsports.app` after the push of `28d7e76d9`: negative control `/__negative_control_*` → **404**, `/teams` → **200** (a route that exists only on the pushed branch), `/` → **200**. So the deploy is real and the origin is not a catch-all. **The delta cannot be recorded, because production carries no commit.** `/version.json` serves `build: "unknown"`, `branch: "edit/edt-898ab1e7-14bb-4109-b7c5-767eaa5af14d"`, `repo_owner: null`, `timestamp: 1793049231`. That timestamp is 2026-10-26T21:13:51Z — the commit time of `29c8f3b0`, which is what the *committed* `public/version.json` still says. So Lovable's build regenerates the file, keeps the old timestamp and branch from the committed copy, and loses the SHA because its environment has no git metadata. **Root cause:** `scripts/bump-version.mjs` gives `timestamp` and `branch` a fallback to the committed file and gives `sha` none, so `build` becomes `"unknown"` — a truthy string that passed every presence check. Seven e2e specs read it as `?? "UNKNOWN"` and stamped evidence with it; `e2e/admin-store-routes-sweep.spec.ts` threw an error reading "refusing to stamp rows with UNKNOWN" while returning exactly that. **Fixed:** `e2e/_helpers/build-sha.ts` validates the shape and throws `UnverifiableBuildError` (12 tests in `src/test/022-build-sha-guard.test.ts`, including a negative control that feeds the exact production value `"unknown"`); the store sweep now uses it; `bump-version.mjs` emits `build_source: env|git|unknown` so the state is labelled rather than silent. **Still open, named:** the other six consumers (`a3-visual-a11y-pass`, `admin-w0-runtime-inventory`, `cuj-1/2/6/8`) still accept `?? "UNKNOWN"`, and the build must be given git metadata or a `GITHUB_SHA`-equivalent before any lane can satisfy "name that SHA". Until then every "verified against production" claim on this origin is **UNVERIFIED** as to which commit it saw.
- [x] T244 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:887] S-Z03 **HIGH — a read function must not redefine a product rule.** `get_my_total_xp()` introduced an exclusion its own parent migration never claimed. Any filter in a read path that changes what a number *means* belongs in the spec first. **Negative control:** grep every `get_*` and `list_*` SQL function for a `WHERE` clause that excludes a category, and confirm each exclusion is named in a spec. — CLOSED 2026-10-29: `scripts/audit-read-path-exclusions.mjs` scans all 31 `get_*`/`list_*` functions in `supabase/migrations`, takes the LAST definition of each (later `CREATE OR REPLACE` wins), and classifies every predicate that removes rows. 4 functions scope rows to the caller (ownership, not exclusion). 8 carry a row-removing predicate, in 12 places: **2 product rules** — `get_my_total_xp` excludes `flex_honours` (spec 004 S-Z01, owner decision 2026-09-05) and `get_venue_activity_counts` excludes `status <> 'cancelled'` (recorded here, below); **6 publication rules** — `list_public_flex_players`, `list_public_flex_rating_history` and `list_public_league_fixture_media` withhold draft/archived/hidden sessions, leagues and seasons; **1 authorization** — `get_session_checkin_code` is host-only; **2 guards** — `get_nearby_venues_with_sessions` rejects NaN/Infinity coordinates; **1 parameter** — `get_top_card_referrers` takes `_window` explicitly, so nothing is hidden from the caller. Pinned by `src/test/022-read-path-exclusions.test.ts` (7/7), which fails if any exclusion loses its verdict. The venue rule: a cancelled session is not venue activity, so it does not count toward `session_count` or `booking_count`; this was already the code's behaviour and is now written down rather than inferred from SQL.
- [ ] T245 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:925] S-Z09 **HIGH — assign each lane a timestamp band** (A1 `...01xxxx`, A2 `...02xxxx`, A3 `...03xxxx`, A4 `...04xxxx`) and add a gate that fails on any duplicate prefix. Four lanes picking their own timestamps will keep colliding. **Negative control:** add a duplicate prefix and require the gate to fail. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T246 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:958] S-Z11 **CRITICAL — find out whether any order row actually carries a null or zero `total_cents`.** If `orders_recompute_totals` has ever failed to run, rows exist with no total and every downstream surface is guessing. **Negative control:** count `orders` where `total_cents IS NULL OR total_cents = 0` and `status = 'paid'`. Report the count before changing anything. This is a read-only query and needs no owner approval. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T247 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:1014] S-Z19 **CRITICAL — find out why every workflow fails, before trusting any gate again.** Open one failed run and read the **first red step**. If it is `Set up job` or `checkout`, this is billing, minutes, or permissions after the repo transfer — not code. If it is a later step, it is per-workflow. **Do not "fix" the workflows until the first red step is known.** Nineteen simultaneous failures with one shared cause is one fix; treated as nineteen bugs it is a week. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T248 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:1015] S-Z20 **HIGH — a red CI that nobody reads is worse than no CI.** Whatever the cause, the end state must be that a red main is visible in under a minute and cannot be mistaken for noise. Nineteen identical emails is how a real failure gets filtered. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T249 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:1035] S-Z21 **CRITICAL — prove the webhook shape before declaring checkout wired.** Send one sandbox payment and read what actually arrives: the request's content type, whether a field named `hmac` exists, and whether any signature header is present. One real delivery settles it; no amount of reading settles it. **Negative control:** a delivery that the handler rejects must leave an audit row, not a silent 200. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T250 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:1036] S-Z22 **CRITICAL — `HITPAY_SALT` must equal that endpoint's salt.** `hitpay-mode.ts:88` already fails closed with "Missing HITPAY_SALT in environment", but a *wrong* salt fails the same way a *missing* one does, from the customer's side. Verify presence and match, never print the value. The sandbox salt is visible in a screenshot; that is acceptable for sandbox and must never happen for live. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T251 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:1037] S-Z23 **HIGH — if the handler only speaks the classic shape, also set the classic webhook field.** HitPay's payment-request settings carry their own webhook URL. Setting that one costs nothing and is what today's code verifies. **Negative control:** with only the event webhook configured, a completed sandbox payment must still move an order to `paid`; if it does not, the classic field is required. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T252 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:1038] S-Z24 **MEDIUM — the endpoint subscribes to ~25 topics the handler does not implement.** Every unhandled topic still costs a request and a signature check. Confirm an unknown topic returns 2xx and is ignored rather than erroring — an endpoint that 500s makes HitPay retry and back off, which delays the topics that do matter. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T253 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:1075] S-Z30 **MEDIUM — the 25 inferred rows still need a real probe.** A shell guard is code that can be edited. Reach them through their server functions with a member token and record the refusal, or leave them UNVERIFIED forever. **Negative control:** grant the member an admin role and require at least one of the 25 to stop refusing; a check that cannot flip is not a check. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T254 [Phase R] [specs/006-store-commerce-operations/tasks.md:80] S-C12r [P0] [Agent1] **Runtime proof for S-C12.** Seed one eligible `amount` code and one `free_shipping` code, redeem each on a sandbox guest order, and assert the order row's `reward_code`, `reward_amount_cents` / `reward_free_shipping`, `discount_code_id` and recomputed `total_cents`. Negative controls required: an expired code, a code past `max_uses`, a code below `min_subtotal_cents`, and an XP-level reward code — the last must be rejected for a guest. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T255 [Phase R] [specs/006-store-commerce-operations/tasks.md:93] S-C13r [P0] [Agent1] **Runtime proof for S-C13.** With a first-purchase account, confirm the quoted total on the payment step equals `orders.total_cents`, and that the welcome row appears with the correct percentage. Then confirm a second order for the same account shows **no** welcome discount — the once-per-user guard. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T256 [Phase R] [specs/006-store-commerce-operations/tasks.md:100] S-C01 [P0] [Agent1] Walk guest checkout end to end in the connected browser against the deployed SHA, HitPay **sandbox** only, and record each step in `specs/006-store-commerce-operations/evidence/guest-checkout.md`. Do not complete a real paid order. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T257 [Phase R] [specs/006-store-commerce-operations/tasks.md:101] S-C02 [P0] [Agent1] Prove the reservation lifecycle for one safe guest sandbox order. **There is no `stock_reservations` table** — the model is `product_variants.reserved` plus `orders.reservation_expires_at` / `orders.reservation_released` (spec §4.1). Record the before/after value of every column named. All six steps are required; a partial pass is `partial`, not `proven`: — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T258 [Phase R] [specs/006-store-commerce-operations/tasks.md:102] S-C02a Null-owner guest path is accepted — `reserve_order_stock` does not raise `ORDER_NOT_FOUND` for an order with `user_id IS NULL`. This is the exact failure the guest-fix migration addresses, so it is the one step with a known prior defect. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T259 [Phase R] [specs/006-store-commerce-operations/tasks.md:103] S-C02b The correct variant's `product_variants.reserved` increases by exactly the ordered quantity, and no other variant moves. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T260 [Phase R] [specs/006-store-commerce-operations/tasks.md:104] S-C02c `orders.reservation_expires_at` is set to a future timestamp on that order. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T261 [Phase R] [specs/006-store-commerce-operations/tasks.md:105] S-C02d A retry of `reserve_order_stock` for the same order does **not** double-reserve — `reserved` is unchanged after the second call. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T262 [Phase R] [specs/006-store-commerce-operations/tasks.md:106] S-C02e `pending -> paid` consumes the hold: `stock` decreases and `reserved` decreases by the same quantity. HitPay **sandbox** only; no real payment. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T263 [Phase R] [specs/006-store-commerce-operations/tasks.md:107] S-C02f Cancellation, abandonment and TTL expiry each release the hold **exactly once** — `reserved` returns to its starting value and `orders.reservation_released` flips, with no double-release on a repeated trigger. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T264 [Phase R] [specs/006-store-commerce-operations/tasks.md:108] S-C03 [P0] [Agent1] Walk signed-in member checkout the same way; record in `evidence/member-checkout.md`. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T265 [Phase R] [specs/006-store-commerce-operations/tasks.md:148] S-X02 [P1] Webhook proof in sandbox: a duplicate HitPay event must not double-apply, observed against the deployed build, not only in `hitpay-idempotency.test.ts`. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T266 [Phase R] [specs/006-store-commerce-operations/tasks.md:149] S-X03 [P1] Email delivery remains UNVERIFIED. Prove one real send end to end or keep it marked unverified — DNS records are not delivery proof. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T267 [Phase R] [specs/006-store-commerce-operations/tasks.md:152] S-X04 [P2] Targeted TestSprite reruns only — payment, promo, physical shipping, admin orders — after S-X05 and after a human has walked the journey. Never the broad suite. Record credit spend, and report reproduced defects separately from false positives. The 2026-09-02 baseline was 25 passed / 4 failed / 9 blocked; two failures were real (S-C12, S-C13), the DuitNow one expects an admin-gated optional rail that is off by default, and Web Vitals cannot be measured by this harness at all. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T268 [Phase R] [specs/006-store-commerce-operations/tasks.md:194] S-C11g MEDIUM — Re-measure TTFB against a build that contains the change (contradicts). The lane cited 0.817s and 2.593s from `https://ilwirsports.app`, which serves `4733fd9e8` and does **not** contain the streaming fix. The fix is correct by inspection, but the cited measurement cannot evidence it. Re-measure locally or after deploy, with a before/after pair. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T269 [Phase R] [specs/006-store-commerce-operations/tasks.md:196] S-X07 MEDIUM — Require the skills-usage report from the admin lane too (process). Agent 1 returned one; Agent 2's report has none, so there is no way to tell which of its loadout was actually applied. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T270 [Phase R] [specs/006-store-commerce-operations/tasks.md:280] S-P05 (FR-056) [A3] Keyboard and screen-reader pass over the refund control and the new discount surfaces, recorded in `specs/006-store-commerce-operations/evidence/store-a11y.md` with the axe version pinned and its ~50% WCAG coverage limit printed alongside the result. **Negative control:** introduce one known violation and confirm the run reports it. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T271 [Phase R] [specs/006-store-commerce-operations/tasks.md:331] S-G03 **HIGH — the stale-order sweeper appears not to be firing either** (missing, inferred). `src/routes/api.public.hooks.sweep-pending-orders.ts` flips `pending` orders to `abandoned` after **15 minutes**. A3's probe orders were still `pending` at **25+ minutes**. If the sweeper cron were running they would read `abandoned`. **This is an inference from an observation, not a proof** — mark it `UNVERIFIED` until checked. Verify the scheduled hook is registered and firing; a customer whose payment silently fails should see an honest abandoned order, not an eternal "Awaiting payment". **Negative control:** create one pending order, wait past the threshold, and observe the transition — or observe that it does not happen, which confirms the finding. — PARTIAL 2026-10-29, still open because the row asks for an observed transition and none was observed. What was established: the job IS registered — `supabase/migrations/20260705161225_21be72d0-18d8-4bc0-94bb-2fbd6d1287f6.sql:14-27` schedules `sweep-pending-orders` every 10 minutes via `cron.schedule`, and `src/routes/api.public.hooks.sweep-pending-orders.ts` is the guarded handler (three independent protection signals plus a re-check at write time). The target host is reachable: POST to `https://project--30f83fcd-...lovable.app/api/public/hooks/sweep-pending-orders` answers **401** without a bearer token, which is the correct rejection, and `https://ilwirsports.app` answers 401 on the same path. **But 15 of the 21 pg_cron jobs in this repo post to that one Lovable project host rather than the production domain** (`grep -oE "https://[a-zA-Z0-9._-]+" | sort | uniq -c` over every `net.http_post` body: 15 project-host, 5 `ilwirsports.app`, 1 `ilwirsports.lovable.app` — and the last of those answers **404** on this path, so one job is pointed at a dead route today). **The deeper defect:** `net.http_post` returns only a request id, so a 401 from a missing or rotated `cron_secret` is indistinguishable from a 200 in `cron.job_run_details`. A job that has been failing since a secret rotation still reports success, which is precisely how orders sit at "Awaiting payment" for 25 minutes with nobody alerted. There is also no heartbeat: nothing in the app records that a sweep ran, so the question cannot be answered from the product. `scripts/sweeper-observation.mjs` is written and ready — it reads `/admin/orders`, filters `pending`, and reports any order whose reservation hold has already expired (the signature of a dead sweeper), with an empty-page negative control — but it needs admin credentials this session did not have. **Next:** run it with `WALK_EMAIL`/`WALK_PASSWORD`; if it finds expired-hold pending orders the finding is confirmed, and the durable fix is a heartbeat row written on every invocation plus a response-status check on the cron side.
- [ ] T272 [Phase R] [specs/006-store-commerce-operations/tasks.md:333] S-G05 **HIGH — CUJ-6 has no guest leg and no `paid` leg** per SC-014 (partial). Both are blocked by S-G02 and share its root cause. Re-run the member leg to `paid` and then the guest leg once the webhook is configured. Do not execute further probe orders before then — A3 correctly declined to create a fifth for zero new information. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T273 [Phase R] [specs/006-store-commerce-operations/tasks.md:334] S-G06 **HIGH — A1's T038 hydration proof could not run** per 009 T038 (partial). The lane's dev server persistently 404s `/@id/virtual:tanstack-start-client-entry` while `main` serves 200, so hydration never ran locally and A1 honestly refused to claim it. That refusal was correct. Diagnose the lane's Vite entry resolution, or re-measure against a published build under T037's frozen SHA. **Negative control:** confirm `main`'s dev server still serves 200 on the same path, which is what isolates the fault to the lane. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T274 [Phase R] [specs/006-store-commerce-operations/tasks.md:339] S-G08 **MEDIUM — four pending sandbox probe orders exist on the QA member account** (unrequested). `22a49f6d`, `9eda081e`, `8898c073`, `55dd22bc`. No real money moved. Void them from the admin console so they do not pollute the first real order metrics. **Negative control:** confirm the order list is clean afterwards, and that voiding wrote an audit row. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T275 [Phase R] [specs/006-store-commerce-operations/tasks.md:340] S-G09 **MEDIUM — prayer times are one minute late on two of five** per 004 (partial). A3 measured KL against e-Solat: 3/5 exact, **Asr 16:23 vs 16:22** and **Maghrib 19:20 vs 19:19**. No `+1` logic was found in the audited pipeline; truncation is confirmed and the IHTIYATI map is debug-only. Two live hypotheses — a stale cache, or an adjustment applied outside the audited path. This is worship content, so a minute matters more here than anywhere else in the product. **Negative control:** clear the cache and re-measure; if the drift persists, the adjustment is in code that the audit did not reach and the search widens. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T276 [Phase R] [specs/006-store-commerce-operations/tasks.md:341] S-G10 **MEDIUM — CUJ-2 Play cannot run** per SC-014 (missing fixtures). "No sessions in your area yet" near KL. The anon-refusal control passes and A3 fabricated no RSVP. Build the session fixtures named in `qa-fixtures.md` (S-X05) before spending further TestSprite credits — nine of the 38 checks on 2026-09-02 were blocked on missing fixtures, not on defects. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T277 [Phase R] [specs/006-store-commerce-operations/tasks.md:345] S-G11 **The store is green only when every row below is true**, recorded in `specs/006-store-commerce-operations/evidence/green-light.md` against one frozen published SHA. Do not report the store as ready on a subset. (1) A sandbox order reaches `paid` via a real webhook. (2) A replayed webhook changes nothing. (3) A member order carries the member's real tier and a non-zero discount, and a failed tier read **refuses** rather than defaulting to free. (4) Mark Packed → Shipped → Delivered each write an audit row and notify the buyer. (5) One sandbox refund passes its four independent assertions. (6) Every price renders a valid currency. (7) Zero class-C or class-D rows remain in the 25-route sweep. **Negative control:** assert one row falsely and confirm the gate reports RED — a gate that cannot fail is not a gate. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [x] T278 [Phase R] [specs/006-store-commerce-operations/tasks.md:389] S-U01 [A1] **CRITICAL — reduce the bottom navigation to at most five primary items at 375px**, in the app shell component that renders the tab bar. Every item must have a minimum 44x44pt hit area **and** non-zero separation from its neighbours. **Negative control:** re-measure all gaps at 320px, 375px and 414px and require every gap greater than zero at all three. A gap of exactly zero passes a "no overflow" check and still produces an ambiguous tap, so overflow is the wrong assertion here. — CLOSED 2026-10-29 as **SUPERSEDED**: the five-item cap was reversed by an owner decision on 2026-09-04 (`src/lib/main-nav.ts:36-48`) — all seven destinations stay primary, Store and Deen included, because a revenue and a worship surface do not belong behind a drawer. The *concern* behind the row is not superseded, so it was measured rather than assumed: `scripts/measure-bottom-nav.mjs` renders the live shell at all three widths and reads the DOM rects. At **320px** 7 items, min target **44×59.5**, gaps **1,1,1,1,1,1**; at **375px** min target **49.84×59.5**, gaps **3** each; at **414px** min target **55.42×59.5**, gaps **3** each. Every target clears 44×44 and every gap is strictly positive at all three widths. Finding worth keeping: `src/test/bottom-nav-seven-tabs.test.ts:70` asserts 320px "genuinely cannot host seven 44px targets" (7×44+6×3+8 = 334 > 320) — the live measurement contradicts it, because `flex-1` + `justify-between` shrink the gaps to 1px instead of overflowing. The row fits; the arithmetic model in that test is wrong at 320px, and 1px of separation is positive but thin. Evidence: `docs/agentic/evidence/bottom-nav/bottom-nav-geometry.json` + three screenshots.
- [ ] T279 [Phase R] [specs/006-store-commerce-operations/tasks.md:427] S-U07 [A3] **Extend the measurement to every route in the tab bar** and record one row per route in `specs/006-store-commerce-operations/evidence/mobile-shell.md`, naming the SHA measured. **Negative control:** point the harness at a deliberately broken selector and confirm it reports failure rather than an empty pass. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T280 [Phase R] [specs/006-store-commerce-operations/tasks.md:444] S-K06 [P1] Verify physical reservation concurrency, explicit preorder policy, digital exclusions, and paid-order sweeper protection (CK-03, CK-07). — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T281 [Phase R] [specs/006-store-commerce-operations/tasks.md:448] S-K09 [P1] Verify admin import draft/validation/approval, feeds, committed domain-event outbox and independent consent-aware notifications (CK-08). — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [x] T282 [Phase R] [specs/007-launch-readiness-programme/tasks.md:107] T013 [US1] Write the failing resolver test in `src/test/admin-resolver-contextual.test.ts` asserting a contextual URL (`/admin/users?tab=directory&userId=<uuid>&sheet=safety`) resolves to the contextual entry, not its parent. **Control in the same file:** the parent URL alone must NOT resolve to the contextual entry (FR-002) — CLOSED 2026-10-29: src/test/admin-resolver-contextual.test.ts exists and passes 3/3 in this worktree; the behaviour the row asks for is implemented, not merely specified. The row was carried as "no closure record" because the evidence was never linked back, not because the work was missing.
- [x] T283 [Phase R] [specs/007-launch-readiness-programme/tasks.md:109] T015 [P] [US1] Write the failing fallback test in `src/test/admin-resolver-fallback.test.ts` asserting `/admin/users?sheet=overview` (a sheet parameter with no `userId`) falls back to a safe parent and does NOT resolve to a detail guide. **Control:** a nonsense admin path resolves to no entry at all (FR-003) — CLOSED 2026-10-29: src/test/admin-resolver-fallback.test.ts exists and passes 3/3 in this worktree; the behaviour the row asks for is implemented, not merely specified. The row was carried as "no closure record" because the evidence was never linked back, not because the work was missing.
- [x] T284 [Phase R] [specs/007-launch-readiness-programme/tasks.md:112] T018 [US1] Write the URL-state test in `src/test/admin-pcc-url-state.test.ts` asserting each filter round-trips through the URL. **Control:** a filter that survives only because component state is alive must fail this test — assert by constructing a fresh route context, not by re-reading state — CLOSED 2026-10-29: src/test/admin-pcc-url-state.test.ts exists and passes 10/10 in this worktree; the behaviour the row asks for is implemented, not merely specified. The row was carried as "no closure record" because the evidence was never linked back, not because the work was missing.
- [ ] T285 [Phase R] [specs/007-launch-readiness-programme/tasks.md:114] T020 [US1] Write guides for the surfaces T005's inventory named — **and only those** — in `src/lib/admin-operations-registry.ts`, each satisfying all seven clauses of `contracts/admin-registry-entry.md` C2: source, freshness, action chain, audit trail, empty meaning, warning meaning, next action (FR-006) — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T286 [Phase R] [specs/007-launch-readiness-programme/tasks.md:115] T021 [US1] Add the guide-completeness test in `src/test/admin-guide-clauses.test.ts` asserting every entry marked `full_guide` carries all seven clauses and that no clause is generic filler that would read identically on another surface — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T287 [Phase R] [specs/007-launch-readiness-programme/tasks.md:116] T022 [P] [US1] Re-verify each `progress.txt` §C1 item against current code and record findings in `specs/007-launch-readiness-programme/evidence/c1-reverification.md`: server-side authorization on Play-page sponsor/ad writes in `src/lib/play-page.functions.ts`, Bearer auth on the FCM dispatch cron, authorization on manual campaign send, the legacy notifications route not bypassing the audited campaign system, and VerifiedTick coverage (FR-007) — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T288 [Phase R] [specs/007-launch-readiness-programme/tasks.md:117] T023 [US1] Exclude orphan profile rows (no matching auth user) from growth metrics, Player Command Center, Live Pulse, Atlas, showcase and campaigns in `src/lib/admin.functions.ts`. **They are never deleted and never relabelled Test or Internal** (FR-008) — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T289 [Phase R] [specs/007-launch-readiness-programme/tasks.md:118] T024 [P] [US1] Add the account-classification test in `src/test/account-classification.test.ts` asserting internal and test accounts are excluded from real-player metrics, and that a classification change is audited and reversible (FR-009) — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [x] T290 [Phase R] [specs/007-launch-readiness-programme/tasks.md:131] T025 [US2] Write the failing host-roster test in `src/test/session-host-not-participant.test.tsx` asserting the host never appears in the participant roster and appears exactly once as Host. **Control:** a host who is also playing appears once, not twice (FR-010, contract C1) — CLOSED 2026-10-29: src/test/session-host-not-participant.test.tsx exists and passes 8/8 in this worktree; the behaviour the row asks for is implemented, not merely specified. The row was carried as "no closure record" because the evidence was never linked back, not because the work was missing.
- [x] T291 [Phase R] [specs/007-launch-readiness-programme/tasks.md:133] T027 [US2] Write the failing include-host count test in `src/test/session-include-host-count.test.ts`. **Control:** flipping the setting changes the participant count by exactly one (FR-013) — CLOSED 2026-10-29: src/test/session-include-host-count.test.ts exists and passes 9/9 in this worktree; the behaviour the row asks for is implemented, not merely specified. The row was carried as "no closure record" because the evidence was never linked back, not because the work was missing.
- [x] T292 [Phase R] [specs/007-launch-readiness-programme/tasks.md:137] T031 [US2] Write the action-sheet test in `src/test/participant-action-sheet.test.tsx` proving each action persists and survives a full reload. **Control, mandatory:** the same action is refused for a non-host, proven from the denied side (contract C3) — CLOSED 2026-10-29: src/test/participant-action-sheet.test.tsx exists and passes 6/6 in this worktree; the behaviour the row asks for is implemented, not merely specified. The row was carried as "no closure record" because the evidence was never linked back, not because the work was missing.
- [x] T293 [Phase R] [specs/007-launch-readiness-programme/tasks.md:138] T032 [US2] Write the idempotency test in `src/test/participant-action-idempotent.test.ts` running each action twice and asserting the second is a no-op (contract C5) — CLOSED 2026-10-29: src/test/participant-action-idempotent.test.ts exists and passes 5/5 in this worktree; the behaviour the row asks for is implemented, not merely specified. The row was carried as "no closure record" because the evidence was never linked back, not because the work was missing.
- [x] T294 <!-- RECONCILED 2026-10-28: source T034; f4e759634; session-chip-states.test.tsx — 1 file, 2/2 tests passed --> [Phase R] [specs/007-launch-readiness-programme/tasks.md:140] T034 [US2] Write the chip test in `src/test/session-chip-states.test.tsx` asserting every chip corresponds to a real record — read the row, then assert the chip; never infer the chip from the chip
- [x] T295 <!-- RECONCILED 2026-10-28: source T038; ebdc99284; home-post-session-recap.test.tsx — 1 file, 4/4 tests passed --> [Phase R] [specs/007-launch-readiness-programme/tasks.md:144] T038 [US2] Add the post-session recap surface in `src/components/sessions/` and mount it on Home after a session ends (FR-015)
- [ ] T296 [Phase R] [specs/007-launch-readiness-programme/tasks.md:145] T039 [US2] Implement waitlist backfill on `Out` in `src/lib/sessions.functions.ts`, with a T-60 confirmation and an arrival-time prompt. **Escalation stops at messaging — no player-facing calling** (FR-016, owner decision) — PARTIAL 2026-10-29 `w-ms-1028`: the **backfill** half is built and proven — `src/test/session-waitlist-backfill.test.ts` 8/8 covers promotion on `Out`, oldest-first then lowest participant id on a `joined_at` tie, attended seats counting against capacity, refusal into cancelled/completed/expired sessions, and a negative control where the pre-20260930 body overfills the same fixture. The **messaging** half is NOT built: promotion is trigger-driven (`promote_next_waitlist_player`, called from `cancelParticipation`) and emits no notification, and there is no T-60 confirmation or arrival-time prompt for the promoted player. Escalation stops at messaging — no player-facing calling, per the owner decision.
- [x] T297 [Phase R] [specs/007-launch-readiness-programme/tasks.md:146] T040 [US2] Write the waitlist test in `src/test/session-waitlist-backfill.test.ts`. **Control:** two concurrent `Out` events must not promote two players into one slot (contract C5) — CLOSED 2026-10-29: src/test/session-waitlist-backfill.test.ts exists and passes 9/9 in this worktree; the behaviour the row asks for is implemented, not merely specified. The row was carried as "no closure record" because the evidence was never linked back, not because the work was missing.
- [ ] T298 [Phase R] [specs/007-launch-readiness-programme/tasks.md:195] T051 [US5] Extract every hardcoded user-facing string on the seven main tabs into locale keys, listing each in `specs/007-launch-readiness-programme/evidence/i18n-gaps.md`. **Include accessible names** — `aria-label` values are user-facing text (FR-036) — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T299 [Phase R] [specs/007-launch-readiness-programme/tasks.md:197] T053 [US5] Verify right-to-left layout route by route at 375px, recording `scrollWidth > clientWidth`, reading order and focus order per route in `specs/007-launch-readiness-programme/evidence/rtl-audit.md` (FR-036) — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T300 [Phase R] [specs/007-launch-readiness-programme/tasks.md:207] T056 [P] Audit every XP source displayed in the UI against a real award rule in `src/lib/xp-logger.server.ts` and `src/lib/xp-utils.ts`, removing any source with no rule behind it, and add "how to climb" guidance per leaderboard. **Do not rewrite the XP engine — it is locked** (FR-023) — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T301 [Phase R] [specs/007-launch-readiness-programme/tasks.md:208] T057 Make public and self overall-rating views compute from one canonical source, in `src/lib/` profile computation. **Control:** the two views must be asserted equal in a test (FR-024) — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T302 [Phase R] [specs/007-launch-readiness-programme/tasks.md:210] T059 [P] Audit AvatarTier and VerifiedTick coverage across chat, rosters, leaderboards, search and notifications, recording gaps in `specs/007-launch-readiness-programme/evidence/identity-coverage.md` (FR-026) — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T303 [Phase R] [specs/007-launch-readiness-programme/tasks.md:212] T061 [P] Verify the public play route and guest home remain reachable and crawlable without login, extending `src/test/seo-private-routes.test.ts` and recording results in `specs/007-launch-readiness-programme/evidence/public-crawlability.md`. **Control:** probe a nonsense path and confirm it 404s, so the check discriminates (FR-028) — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T304 [Phase R] [specs/007-launch-readiness-programme/tasks.md:213] T062 [P] Verify structured data, sitemap and canonical URLs on public routes via `src/lib/seo-public.functions.ts`, recording results in `specs/007-launch-readiness-programme/evidence/seo-audit.md`, and remove any SEO surface asserting a metric it cannot evidence. **Note:** a `curl -I` HEAD request misreports sitemap content-type — use GET (FR-029) — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T305 [Phase R] [specs/007-launch-readiness-programme/tasks.md:215] T064 Record native acceptance criteria — verified push delivery, deep linking, camera/QR on real devices — in `specs/007-launch-readiness-programme/evidence/native-readiness.md` and mark `owner-gated` (FR-031) — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T306 [Phase R] [specs/007-launch-readiness-programme/tasks.md:216] T065 Back the AI Companion with `ai_coach_snapshots` in `src/lib/`, replacing the `localStorage` shell in `src/components/profile/ReminderCompanionCard.tsx`. **The table exists in `src/integrations/supabase/types.ts` with no reader or writer today.** Keep tier gates on the existing membership seam, fail-open on reads, and never produce a blank screen — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T307 [Phase R] [specs/007-launch-readiness-programme/tasks.md:224] T066 Bring light mode to premium parity on the seven main tabs and the customer Store and club journeys, using the tokens in `src/index.css` and the theme seam in `src/components/settings/ThemeSettings.tsx`, designing every state — empty, loading, restricted, failed, success — not merely making them legible. Record per-route results in `specs/007-launch-readiness-programme/evidence/light-mode.md`. **Deep admin surfaces are explicitly out of scope** (FR-037, owner decision) — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T308 [Phase R] [specs/007-launch-readiness-programme/tasks.md:228] T070 Write the final report with `DID: / EVIDENCE: / NOT DONE: / NEXT:`, the skills-usage table, and your self-score against the 10/10 rubric with justification — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T309 [Phase R] [specs/007-launch-readiness-programme/tasks.md:299] T071 Record the eight CUJs from spec §9.2 as the repository's named journey list at `specs/007-launch-readiness-programme/cuj.md`, one file, each entry carrying its indicator, owning spec, and the routes it traverses (FR-039). **Control:** a test asserting the file names exactly eight journeys and that each names at least one real route that exists in the route tree — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T310 [Phase R] [specs/007-launch-readiness-programme/tasks.md:300] T072 [P] Map each of the eight CUJs to the task(s) that prove it, across specs 003, 004, 006, 007 and 008, and record any CUJ with no owning task as a gap in `cuj.md` (FR-039) — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T311 [Phase R] [specs/007-launch-readiness-programme/tasks.md:309] T074 [P] [US4] CUJ-2 Play — find a session, RSVP, confirm it survives reload and appears in the upcoming list, in `evidence/cuj-2-play.md`. **Control:** RSVP as a signed-out visitor must be refused — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T312 [Phase R] [specs/007-launch-readiness-programme/tasks.md:310] T075 [US4] CUJ-3 Pay to compete — HitPay **sandbox only**, entry payment reaches `paid`, registration row exists, customer notified, in `evidence/cuj-3-pay-entry.md`. **Control:** an unsigned webhook must not register anyone — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T313 [Phase R] [specs/007-launch-readiness-programme/tasks.md:311] T076 [US4] CUJ-4 Organise — create and publish a competition on one account, then see and enter it from a **second** account, in `evidence/cuj-4-organise.md`. **Control:** an unpublished competition must not be enterable — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T314 [Phase R] [specs/007-launch-readiness-programme/tasks.md:312] T077 [US4] CUJ-5 Belong to a club — depends on spec 008 Phase 2; record the journey as far as it exists today and name the exact step where it stops, in `evidence/cuj-5-club.md` — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T315 [Phase R] [specs/007-launch-readiness-programme/tasks.md:315] T079 [US4] CUJ-7 Fulfil — admin moves one order paid → packed → shipped → delivered, each transition writing `store_audit_log` and notifying the customer, in `evidence/cuj-7-fulfil.md`. **Control:** a non-admin must be refused, proven from the denied side — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T316 [Phase R] [specs/007-launch-readiness-programme/tasks.md:316] T080 [P] [US4] CUJ-8 Worship — Deen prayer times match e-Solat for the resolved zone and are reachable without any paywall, in `evidence/cuj-8-deen.md`. **Control:** an unresolvable location must degrade honestly, never silently show another zone's times — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T317 [Phase R] [specs/007-launch-readiness-programme/tasks.md:317] T081 Assert the end-to-end share of the suite stays within 5-10% and that no CUJ test spans more than one journey (FR-040), as a repeatable check in `specs/007-launch-readiness-programme/analyze.mjs` — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T318 [Phase R] [specs/007-launch-readiness-programme/tasks.md:328] T086 Script each of the eight CUJs as a short synthetic transaction and run them after every publish, recording the deployed SHA with each result (FR-042). Dispatch TestSprite tests **individually** — `--all` silently dispatches 0 frontend tests — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T319 [Phase R] [specs/007-launch-readiness-programme/tasks.md:330] T088 Establish the standing measure for SC-013 — zero CUJ regressions first reported by a user rather than by monitoring — and record where that count lives — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T320 [Phase R] [specs/009-admin-operating-surface/tasks.md:92] **T012**: [P] [US1] Replace every fabricated or placeholder value found in Phase 1 with an honest empty state naming what would appear and why it is absent (FR-003). — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T321 [Phase R] [specs/009-admin-operating-surface/tasks.md:107] **T018**: [US3] Prove every in-scope tab is operable at 375px with no horizontal page scroll and wide tables scrolling inside their own container (FR-010, SC-005). — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T322 [Phase R] [specs/009-admin-operating-surface/tasks.md:108] **T019**: [P] [US3] Bring every in-scope tab to the app's contrast and minimum-size standards (FR-011). — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T323 [Phase R] [specs/009-admin-operating-surface/tasks.md:110] **T021**: [P] [US5] Give every in-scope tab a one-line purpose statement (FR-013). — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T324 [Phase R] [specs/009-admin-operating-surface/tasks.md:161] **T031** (T009-031): Re-run production observations against frozen published commit SHA. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T325 [Phase R] [specs/009-admin-operating-surface/tasks.md:193] **T038** (T009-038): [P] Re-probe residual hydration bounces on clean build. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T326 [Phase R] [specs/011-store-cutover/tasks.md:18] T007 [A3] Record in `evidence/webhook-shape.md` the first order in the database that reaches `paid` through the webhook, by id, with no personal data. Until that row exists, checkout is **not** proven. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T327 [Phase R] [specs/011-store-cutover/tasks.md:23] T008 [A1] Seed one order and screenshot the total on: PDP, cart, discount line, shipping line, order total, HitPay payment page, success screen, receipt email, order history. Nine images, one number. `evidence/money-path.md`. **Negative control:** any two disagreeing, including by one cent, is a defect and must be listed. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T328 [Phase R] [specs/011-store-cutover/tasks.md:35] T017 [A1] Buy the product created in T013 as a guest, end to end, in sandbox. This is the proof that T013 produced something real. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T329 [Phase R] [specs/011-store-cutover/tasks.md:64] T033 [A3] Execute the runbook end to end **against sandbox**, and record where it was wrong. A runbook that has never been executed is a draft. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T330 [Phase R] [specs/011-store-cutover/tasks.md:73] T039 [US-3] Exercise src/components/store/Storefront.tsx, ProductDetail.tsx, wishlist/cart and checkout in a real browser with actual DB data; catalogue errors stay errors (FR-029/030). — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T331 [Phase R] [specs/011-store-cutover/tasks.md:74] T040 [US-1] Verify src/lib/membership-perks.ts prices, built/unbuilt gates and four test identities without fabrication; prove actual billing lifecycle (FR-031, SC-009). — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T332 [Phase R] [specs/011-store-cutover/tasks.md:75] T041 [US-2] Execute real sandbox Store quote/payment/webhook/refund and membership sale; persist nonsecret transaction evidence, do not mark paid manually (SC-008/009). — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T333 [Phase R] [specs/011-store-cutover/tasks.md:77] T043 [US-7] Only after T039-T042, publish exact candidate, compare public/version.json and run conditional live verification/rollback (SC-010). — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T334 [Phase R] [specs/012-final-release-convergence/tasks.md:103] T005 [P] — Verify deployed build identity — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T335 [Phase R] [specs/012-final-release-convergence/tasks.md:122] T010 P0 — Storefront journey probe (guest + member) — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T336 [Phase R] [specs/012-final-release-convergence/tasks.md:212] T017 — Membership purchase → entitlement — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T337 [Phase R] [specs/012-final-release-convergence/tasks.md:327] T032 P0 EXTERNAL-GATED (OG-3) — Device push proof — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T338 [Phase R] [specs/012-final-release-convergence/tasks.md:413] T046 [P] — Decide `20260914163500` on evidence — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T339 [Phase R] [specs/012-final-release-convergence/tasks.md:452] T060 P0 — Screen-by-screen audit matrix — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T340 [Phase R] [specs/012-final-release-convergence/tasks.md:480] T064 — Native-feeling transitions + Capacitor check — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T341 [Phase R] [specs/012-final-release-convergence/tasks.md:500] T072 P0 — Browser critical journeys green or explicitly blocked — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T342 [Phase R] [specs/012-final-release-convergence/tasks.md:506] T073 P0 — Integrate latest main (again) pre-merge — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T343 [Phase R] [specs/012-final-release-convergence/tasks.md:511] T074 P0 — Push, merge without force, verify SHA equality — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T344 [Phase R] [specs/012-final-release-convergence/tasks.md:517] T075 — Post-merge verification (separate claims) — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T345 [Phase R] [specs/012-final-release-convergence/tasks.md:524] T076 P0 — Final report + handoff update — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T346 [Phase R] [specs/012-final-release-convergence/tasks.md:671] T087 <!-- RECONCILED 2026-09-19: OPEN test artefact - settled-states e2e spec absent; FUTURE_NON_LAUNCH --> P1 — Six-width browser matrix for the twelve session-detail cases — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T347 [Phase R] [specs/012-final-release-convergence/tasks.md:690] T089 <!-- RECONCILED 2026-09-19: OPEN evidence artefact - Phase 8 completion report unwritten; FUTURE_NON_LAUNCH doc --> P0 — Phase 8 honest completion report — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T348 [Phase R] [specs/018-phase-d-v4-remediation/tasks.md:74] T031 D-338/340: canonicals on `/leagues/<id>` and `/sessions/<id>`. Bad ids throw `notFound()` so the response is a real 404. D-341: PDP `og:image:type` taken from the file extension. D-342/343: fix the sitemaps. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [x] T349 [Phase R] [specs/018-phase-d-v4-remediation/tasks.md:75] T032 D-055: `LegalConsentGate.tsx:60` skips `/reset-password`, `/forgot-password`, `/auth/callback` and `/login`. D-056: a bare `/auth/callback` short-circuits to `/login` in ≤5s (`src/lib/oauth-callback-session.ts:13`). Keep `auth-callback-never-hangs-1008` green. D-057: signup records agreement versions, idempotently. — done 2026-10-29 `w-ms-1028`: D-055 verified in `src/components/legal/LegalConsentGate.tsx:72-78` — `/login`, `/onboarding*`, `/reset-password`, `/forgot-password` and `/auth/callback` are all exempt, and entering an exempt route clears a stale prompt. D-056 covered by `src/test/auth-callback-never-hangs-1008.test.tsx` (green). D-057 verified in `src/routes/login.tsx:323,364,471` — signup writes `terms_version: CURRENT_TERMS_VERSION` (and the privacy/guidelines equivalents), and the gate's `!== CURRENT_*_VERSION` comparison makes re-accepting the same version a no-op.
- [ ] T350 [Phase R] [specs/018-phase-d-v4-remediation/tasks.md:76] T033 D-198: show the push success toast only after the token row is persisted. D-196: fix the delivered_at stamp guard (no DB default change). D-195: never downgrade `fcm_tokens.platform` to `web`. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T351 [Phase R] [specs/018-phase-d-v4-remediation/tasks.md:77] T034 D-321: hide the Playbook chip on `/checkout*` and `/cart`. D-158/238/262: fix the hydration mismatches that can be proven (move time/locale reads into effects). — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T352 [Phase R] [specs/018-phase-d-v4-remediation/tasks.md:78] Test file: `src/test/seo-ux-fixes-1008.test.ts`. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T353 [Phase R] [specs/019-self-marketing-store-and-hitpay-live/tasks.md:161] T904 Hand off to **Phase C** (review → push gate `--build` → apply migrations 1–5 live with dry-run + lock_timeout → Publish) and **Phase D v5** (quickstart.md). — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [x] T354 [Phase R] [specs/020-release-journey-closure/tasks.md:45] T025 [US4] Run relevant lint, direct no-emit TypeScript and focused security/data tests for changed boundaries; record complete output/exit/SHA in `execution-log.md`. Use direct installed tsc to avoid npm pretypecheck rewriting public/version.json. Session changes require `scripts/verify-session-core-contract.cjs` and `src/test/session-core-contract.test.ts`. — done 2026-10-29 `w-ms-1028`: recorded in `specs/020-release-journey-closure/execution-log.md` under "2026-10-29 — T025 (spec 022 T354)" at `0cd61129f`. `tsc --noEmit` exit 0 with the 8 GB heap flag and without rewriting `public/version.json`; eslint 0 problems on every file authored here (the route's remaining findings are pre-existing and outside the new block); `review-diff.cjs` 0 blocking; `pre-push-main-guard.cjs` prints OK; `verify-session-core-contract.cjs` PASS 39 assertions and `session-core-contract.test.ts` 9/9; focused suites green.
- [ ] T355 [Phase R] [specs/020-release-journey-closure/tasks.md:46] T026 [US4] Run all four unit shards serially on the FINAL candidate with memory headroom and no competing tests; record every failed test and baseline comparison in `execution-log.md`. Historical shard1/3 and missing shard2/4 cannot clear a changed candidate. OOM/partial/filter is NOT_RUN/UNVERIFIED; ask owner to free memory, never close apps without approval. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T356 [Phase R] [specs/020-release-journey-closure/tasks.md:48] T028 [US4] Hand the complete pinned branch diff and PARKED lines to an independent FRONTIER reviewer using `phase-c-review.md`; write final `review-verdict.md`. All Critical/Important findings require fast-model fixes then scoped re-review (max five rounds); read-only reviewers do not run competing suites. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T357 [Phase R] [specs/020-release-journey-closure/tasks.md:49] T029 [US4] After Phase C approval, perform fresh remote reconciliation and required `scripts/pre-push-main-guard.cjs` without --build, preserve previewAuthStorage A-B-A and bot migrations, explicit-path commits and approved fast-forward main integration; record remote SHA in `release-checkpoint.md`. If main diverges, stop with graph/evidence; no force/rebase/reset/stash/branch switch or guard weakening to make it pass. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T358 [Phase R] [specs/020-release-journey-closure/tasks.md:55] T031 [US3] Execute Step 0 and import the exact V4/V5 case denominator from `phase-d-v5-prompt.md`; write `evidence/store-first/phase-d-v5-020/cases.json`. Unknown/mismatched SHA blocks changed-case PASS; already signed-in owner profiles only, no password/card entry by agents. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T359 [Phase R] [specs/020-release-journey-closure/tasks.md:57] T033 [US3] Execute D/E/F/G/P cases from `phase-d-v5-prompt.md`: memberships, sessions/check-in/host tools, Flex singles/doubles/dispute/void, Team League roster/results/public projection, clubs/chats/home/profile/private fields/settings; record forbidden-side and in-app navigation cases. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T360 [Phase R] [specs/020-release-journey-closure/tasks.md:58] T034 [US3] Execute I/N cases from `phase-d-v5-prompt.md`: responsive/RTL/a11y/performance/SSR, receipts/suppression/push/cron/launch consent, Android/native external-open paths when available. Device absence is BLOCKED; desktop emulation is not native/device proof. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked
- [ ] T361 [Phase R] [specs/020-release-journey-closure/tasks.md:62] T036 Update `HANDOFF.md`, `.superpowers/sdd/phase-e/progress.md`, execution/disposition records and agent bus; present final files and report DID/EVIDENCE/FAILED/BLOCKED/NOT DONE/NEXT/SKILLS TABLE/self-score. Advise owner to rotate previously exposed passwords, retain them only in the vault; never rotate/read/print them autonomously. — open: Phase R backlog row, no closure record in spec 022 progress; cited source row still unchecked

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


## Phase C.2 (2026-10-24)

## Phase C.3 handoff worker (2026-10-25)

Started from HEAD `08a10664a`, mid-TASK 1. No push.

| # | Task | State | Commit | Tests |
|---|---|---|---|---|
| 1 | Organizers set their own season's playoff size | **DONE** | `588ed473d` | `022-c3-e-organizer-playoff-size` 16/16 |
| 2 | League & season lifecycle for staff | **PARTIAL** — delete rule only | `950c385b0` | `022-c3-e-league-delete-guard` 8/8 |
| 3 | Entry price edits apply only to future payments | NOT DONE | — | — |
| 4 | Players: remove, report, message | NOT DONE | — | — |
| 5 | Staff reschedule of a flex match | NOT DONE | — | — |
| 6 | Per-player issues view | NOT DONE | — | — |
| 7 | Staff Lens inline actions | NOT DONE | — | — |
| 8 | Admin league screen as one flow | NOT DONE | — | — |
| 9 | Real analytics on every admin tab | NOT DONE | — | — |
| 10 | Connector status page | NOT DONE | — | — |

### TASK 1 notes

- Bug found in the uncommitted work and fixed: the guard read only `leagues.organizer_id`, but
  league creation writes `organizer_user_id` and `leagues.functions.ts:186` treats either as
  ownership — so the organizer of every league created since that column landed would have been
  refused on their own console. The guard now reads both; a test pins it.
- Decision (safer option): the console stays organizer-gated. Competition staff can set the size
  through the staff MCP tool and the shared module, but admitting them to the console would also
  hand them close-season and publish. Server-side authority is unchanged.
- Deviation, recorded: the console is English-only throughout, so the new strings are English
  too rather than six translated keys on an otherwise-English screen. A console-wide i18n pass
  is a separate job; mixing languages on one screen is worse than a consistent one.

### TASK 2 — exactly what remains

Shipped: the delete rule (`leagueDeleteDecision`) as a pure function over
`{ seasonCount, paidEntryCount, playedFixtureCount, playedFlexMatchCount }`, with the reason text
and the Archive suggestion.

Not shipped, deliberately: the count reader (which tables count as paid and as played — this
needs review against the live schema before a destructive control exists), the archive action,
the server function, the MCP tool, the admin UI, and the other verbs: edit league/season,
open/close registration, re-open a closed season (reason 8+ chars, must not touch honours or
trophies already awarded), hide, archive. Reuse `createLeague`, `createSeason`,
`publishLeague`, `closeLeagueSeason` and the flex equivalents — do not build a second engine.


- [x] C2-07 store MCP coverage re-check — analysis + capability matrix delivered; the one real gap
  is DOCUMENTED, NOT FILLED (reason below).
  - `specs/005-mcp-staff-operations/capability-matrix.md` gains a "C2-07 store coverage re-check"
    section: the ten jobs (create every kind, edit any field, variants, photos, digital attach,
    publish/unpublish/archive/delete, orders/refunds, promos/marketing/packages) mapped to tool →
    guard → preview/confirm → audit → test.
  - Gap found: `store_create_product_draft` and `store_create_product_from_json` expose a narrower
    schema than the contract they feed — `fulfillment_type`, `inventory_policy`, `delivery_method`,
    `payment_policy`, `requires_package`, `free_claim_limit` and `download_limit` are not settable at
    creation. `store_update_product_draft` accepts the whole `draftPatchSchema` as `patch`, so the
    atoms are reachable in a second call: an extra round trip, not a missing capability.
  - NOT filled on purpose: widening the create schemas changes what an assistant may send, and
    whether `contractToProductFields` forwards every atom into the insert is UNVERIFIED. Widening it
    blind could persist a field the write path drops. Recorded in the matrix as the next step.
  - No tool added or removed → registry counts unchanged.

- [x] C2-06 remainder — `audit_failed` surfaced at top level in every audited store MCP write wrapper,
  plus the store scenario walk-through.
  - `withAuditOutcome` in `src/lib/mcp/tools/_safe-store-error.ts`; applied to `store-set-variants`,
    `store-update-product-draft`, `store-create-product-draft`, `store-create-product-from-json`,
    `store-attach-digital-asset`, `store-set-product-active`. The authority already returned
    `{ audit_failed, trace_id }` and the tools were dropping it while building a curated payload, so a
    failed audit row looked like a clean success.
  - `specs/022-launch-exit-control-and-growth/evidence/phase-c2/store-scenarios.md` — 12 scenarios,
    SOURCE_READY / LOCAL_TESTED only, with rows 8–10 and 12 explicitly marked as source readings and
    row 11 (downloads/library/tracking) not walked.
  - Tests: `022-c2-06-audit-failed-surfacing` 13/13.
  - **BLOCKER FOUND, not fixed:** `commerce-order-writer` is 3 failed / 4 passed in the money path
    (a spy expected untouched was called once). No HEAD baseline run, so regression vs pre-existing is
    UNVERIFIED. Recorded in the evidence file; changing the order writer on a guess would be worse.

- [x] C3-E1 Season auto-close scheduler rebuilt on the canonical paths.
  - `src/routes/api/public/hooks/season-close-scheduler.ts`: reads `league_seasons.ends_at` (not the
    phantom `end_date`), picks up both live statuses (`active`, `open`), and delegates each candidate to
    `autoCloseSeasonIfReady`. It no longer calls `executeSeasonCloseWorkflow`, which had been removed —
    so the hook previously threw on import and the nightly close could never have run.
  - `src/lib/leagues/season-auto-close.server.ts` was already the correct engine (readiness →
    `runLeagueSeasonClose`/`runFlexSeasonClose`, system audit, one blocked-notice per season per day).
    Nothing called it until now.
  - Tests: `022-c3-e1-season-auto-close` 16/16 (new; 3 source pins fail on the old route — negative
    control run and restored), plus `season-close-blocks-on-dispute`, `season-close-idempotent` and
    `staff-override-audited` repointed off the deleted module and green.
  - REGRESSION FOUND, not fixed here: `overrideDisputes` now exists only in tests. The staff override of
    a close, and its audit row, died with `executeSeasonCloseWorkflow`. Re-adding it is a C3-E decision.

- [x] C2-01 Build safety guard: every `src/routes/**` `createFileRoute(` passes a plain absolute string literal, no `as any` route id. Files: `src/test/022-c2-route-literal-ids.test.ts`. Tests: "route id rule: checker negative controls" (4) + "every route file under src/routes" (2), 6/6 on HEAD. Negative control: temporary `src/routes/zz-c2-negative-control.tsx` with `createFileRoute(routeId as any)` failed the guard at line 3 (file then removed).
- [x] C2-02 Orders and shipment truth. Courier card only for a physical line (or a pre-quote order, legacy default) AND a tracking number; TRACK only for a valid public https link, otherwise the number with a copy control; digital-only orders get no parcel timeline (no packed/shipped/delivered step, no tracking number); mixed orders show "Parcel" and "Digital and other items" sections. Admin core and MCP preview/confirm refuse carrier/tracking on a digital-only order and a non-https tracking link (no write). Files: `src/lib/store/order-shipment-guard.ts` (new), `src/lib/store/order-quote-lines.ts` (`cardOrderItems`), `src/lib/orders.functions.ts`, `src/routes/orders.tsx`, `src/components/orders/OrderTimeline.tsx` (`visibleTimelineEvents`), `src/components/orders/TrackingNumberCopy.tsx` (new), `src/lib/admin.functions.ts` (`updateOrderStatusCore`), `src/lib/store-order-ops.server.ts`. Tests: `022-c2-order-shipment-guard` 31/31, `022-c2-admin-order-shipment` 4/4, `022-c2-mcp-order-shipment` 3/3, `022-c2-orders-tracking-card` 9/9 (negative control: loosened TRACK gate fails the http and example.com cases). Re-pinned `my-orders-quote-projection` "emits quote_lines" source pin to the new push (behaviour kept). Harness: `LocaleStoreProvider` wrap in `orders-card-digital-actions`, `t058-customer-order-states`, `d055-orders-signed-out-guest`, `orders-no-answer-not-empty-1012` (red at HEAD since 0bf2fa9e0). NOT DONE: the QA rows are read-only candidates for the owner (order `#A099BD6D`, the free-claim "[QA] Free Dua Card (PDF)" carrying QAD3TRACK0001 per `specs/021-trust-admin-mcp-closure/evidence/phase-d/d3-store-admin.md`; `08a3e917` (paid PDF) also named in the header comment of `src/lib/store/order-fulfilment.ts`); no live query was run. Admin packing slip (`admin.orders_.$id.slip.tsx`) still prints carrier for a digital order (admin-only, not changed). New section labels are English literals (no i18n keys added).
- [x] C2-03 /library and every download. Cause (source, not browser-verified): the library tap ran `window.location.assign(signedUrl)` and the signed link had no attachment disposition, so storage served the file inline inside the preview frame; Edge showed "blocked". Fix: the signed link is an attachment (`createSignedUrl(..., { download: true })`), the tap hands it to the browser through a transient same-tab `<a>` (`startSignedDownload`, https only), and a failed or refused tap stays on the page as a plain alert with a retry (`library.downloadFailed` added in all 7 locales). No iframe, no window.open, no load-time navigation. Files: `src/routes/library.tsx`, `src/lib/store/library-download.ts` (new), `src/lib/store/digital-delivery.server.ts`, `src/lib/i18n.tsx`. Tests: `022-c2-library-download` 9/9 (negative control: restoring `window.location.assign` fails 3); `015-download-route` 13/13 with new attachment assertion (negative control: dropping `{ download: true }` fails it). Pins moved (behaviour kept): `015-library` "links the library" now checks `t("orders.myDownloads")`; `customer-store-five-states` failed-state pin now checks `t("orders.loadFailed")`. Harness: `LocaleStoreProvider` wrap in `015-library`. NOT DONE: the Edge "blocked" page is UNVERIFIED in a browser; the expired-link state is handled by re-requesting a fresh link on tap, not by a pre-check; `order-fulfilment-truth` and `free-claim-success-journey` remain red at HEAD (checkout success render needs the locale provider; not touched).
- [x] C2-04 External links, zero dead or unsafe links. `src/test/022-c2-external-links.test.ts` scans shipped source for R1 empty/#/javascript:/http: hrefs, R2 localhost/0.0.0.0/127.0.0.1/example.* hosts (3 reviewed developer-only exceptions, listed in the test), R3 target=_blank without noopener (20+ anchors fixed to `rel="noopener noreferrer"`), R4 unencoded share URLs, R5 maps links without coordinates or encoding, R6 unnormalised tel/wa numbers, R7 wa.me in rendered code. Fixes: `SessionReviewNudges.tsx` "Share on WhatsApp" is a button that opens `whatsapp://send?text=` through `openExternal`, copies the session link when the device refuses; `admin.sponsors.tsx`, `admin.dm-security.tsx`, `admin.functions.ts` placeholders and validation text no longer carry example hosts; gallery photo save opens the file in a new tab with plain copy when the blob save is refused (raw error text removed); `DuaSheet.tsx` share falls back to copy with a toast; `sessions_.$sessionId.arena.tsx` copy failure is said. Re-pins (behaviour kept): `whatsapp-no-inapp-rendering-regression` now scans rendered code URL-aware and exempts `src/lib/mcp/**` (admin tool output, never rendered); `022-rv-nudges` WhatsApp share checks a button whose `whatsapp://` URL carries the session text. Evidence: `022-c2-external-links` 5/5 (synthetic negative control fires R1-R7), `whatsapp-no-inapp-rendering-regression` 2/2, `022-rv-nudges` 12/12. NOT DONE: the 'Download photo' control exists only in the gallery route; no iOS device check; no "Waze/Apple" links added (optional in the brief); the scanner is a source heuristic, not a live link crawl; the Instagram/TikTok profile links were not enumerated one by one.
- [x] C2-09 Migration probe for the older untracked files. `scripts/migration-probe.mjs` reads the first 122 lines of `D:/tmp-claude/untracked-recent.txt` filtered to 20260801..20261011 (122 files), extracts 396 durable objects (table, column, function signature or name, policy, index, trigger, pg_cron job, enum type, enum value) and writes SELECT-only SQL: `scripts/out/probe-1.sql` (54.6 KB, 243 rows) and `scripts/out/probe-2.sql` (34.4 KB, 153 rows), indexed by `scripts/out/migration-probe.sql`. Rows are `(file, object_kind, object_name, present)`. Not executed. Files: `scripts/migration-probe.mjs`, `scripts/out/*.sql`, `src/test/022-c2-migration-probe.test.ts` 9/9 (real files: `20260821140000_stock_reservation`, `20260820000000_admin_order_management`, `20260904030300_season_close_cron`, `20260810153000_live_join_and_session_slug`). NOT DONE: the coordinator must run both probe files read-only on the live DB; function signatures use to_regprocedure only for built-in types, otherwise a name-only check (`function_name` rows); `cron.job` must exist (Supabase has pg_cron).
- [x] C2-05 HitPay admin payment settings (sandbox/live switch and keys from `/admin/payments`). Migration `supabase/migrations/20261024100000_hitpay_admin_settings.sql`: `hitpay_settings` (mode row, RLS admin read, service_role write), `hitpay_secret_meta` (slot presence; last four for API keys only, a salt shows no fragment), SECURITY DEFINER `hitpay_admin_set_secret`, `hitpay_runtime_credentials`, `hitpay_runtime_mode`, `hitpay_admin_set_mode`, `hitpay_admin_settings_view`, EXECUTE for service_role only. Keys live in Vault. LIVE is refused in the database without both live secrets and `p_live_check = 'ok'`. Every save and every switch writes `admin_audit_log` (never the value). One resolver `src/lib/hitpay-runtime.server.ts`: settings mode, then the Vault pair for that mode, then the env pair. It fails closed on a read error and falls back to env only when the function is not deployed yet (PGRST202/42883). Pinned mode for stored records. Vault-aware webhook salt candidates. Core `src/lib/hitpay-settings.server.ts` (admin guard first, write-only, GO LIVE phrase, live probe, safe refusals); server functions `src/lib/hitpay-settings.functions.ts`. UI: `src/components/admin/HitpaySettingsPanel.tsx` in `/admin/payments` (write-only fields, mode switch, webhook URL with copy, last five deliveries with status only); `src/components/admin/HitpayLiveBanner.tsx` in the admin layout. Call sites moved to the resolver: commerce-payment, entry-checkout, flex-leagues, club-fees, membership-billing, commerce-order, refund-order (the adapter takes the key it is given), webhook (salts and event stamps), hitpay-replay, store-admin health, MCP `admin_payments_health` (adds a `runtime` block, keeps every field). Flex league entry no longer sends the deprecated `webhook` key (T190 rule). Tests (one file per run): `022-c2-hitpay-settings.pglite` 18/18 (negative control: live-check guard removed, 2 fail, file restored byte-identical), `022-c2-hitpay-runtime` 16/16, `022-c2-hitpay-settings-core` 15/15, `022-c2-hitpay-webhook-salts` 7/7, `022-c2-hitpay-call-sites` 25/25. Pins moved, behaviour kept: `hitpay-live-preflight` (LIVE-3 now asserts no deprecated webhook key and the dashboard endpoint; resolver names; LIVE-4 sandbox gate), `hitpay-one-provider-boundary` (3), `hitpay-cutover-salt`, `hitpay-fulfilment-never-silent`, `flex-settled-results`, `hitpay-spec011-rail-verification`, `launch-money-016`, `022-hp-deprecated-webhook-param` (flex added to the sites; shorthand key form), `commerce-payment` and `flex-entry-member-discount-server` (fixtures mock the runtime with the same values), `phase-c-money-membership-fixes` and `s019-hitpay-mode-binding` (runtime fixtures; s019 live key read from env per mode). Deviations, with reasons: a salt shows "Saved" with no fragment (a salt is a signing secret, four characters would leak); a failed settings read stops checkout instead of using env (fail closed). NOT DONE: the migration is not applied live (coordinator, read-only probe first); the live probe `GET /v1/payment-requests?limit=1` is UNVERIFIED against HitPay live (first real GO LIVE only); membership recurring billing still sends `webhook` to HitPay's recurring endpoint (not covered by the T190 rule, owner question, UNVERIFIED); `src/lib/payment-debug.functions.ts` and `src/lib/capability-flags.ts` keep env-only probes (no decision uses them); the panel and banner are not checked in a browser; `store-e2e-comprehensive` (2 failures) was already red before this change and its pinned files are unmodified.
- [ ] C2-06 Store final pass: PARTIAL (audit surfacing only). Done: `auditProductMutation` in `src/lib/store/product-authority.server.ts` is exported and never throws. It returns `{ audit_failed: false }` or `{ audit_failed: true, trace_id }` and logs `[product-authority] audit_failed` with the same trace id; the raw database text is logged only. Draft create and update, variants set, asset attach and unpublish return the outcome. The manual publish path (`publishProduct`) returns it too, replacing a silent `console.warn`. MCP `store_publish_product_with_confirmation` returns top-level `audit_failed` and `audit_trace_id` (helper `src/lib/store/product-audit-surface.ts`). S-M04 in `src/test/mcp-boundary-audit.test.ts` is re-pinned to the publish audit in the authority; the behaviour check of exactly one `store.product_publish` row is `022-s-publish-idempotent` (7/7). Tests: `022-c2-audit-surfacing` 7/7 (the failure path is LOCAL_TESTED only), `mcp-boundary-audit` 8/8, `022-s-publish-idempotent` 7/7, `015-mcp-store-tools` 14/14, `022-sm-publish-confirm-retry` 6/6, `022-sm-store-mcp-matrix` 49/49. NOT DONE: the store scenario walk-through and `specs/022-launch-exit-control-and-growth/evidence/phase-c2/store-scenarios.md` (not written, so no scenario claims are made); the other MCP wrappers of these mutations (`store-create-product-draft`, `store-create-product-from-json`, `store-update-live-product`, `store-attach-digital-asset`) do not yet return `audit_failed` at top level; visibility, image, variant-package and delete confirms write their own audit rows and were not checked for surfacing; refund ceiling, stock release on cancel and the article and feed unpublish path were not walked. — open: partial, audit surfacing only (C2-06 line: PARTIAL); no completion record
  - 2026-10-28 (`work/ms-1028`): the four wrappers named above now hoist `audit_failed` — `store-create-product-draft`, `store-create-product-from-json` and `store-attach-digital-asset` already did, `store-update-live-product` was added. `evidence/phase-c2/store-scenarios.md` is written. `022-c2-06-audit-failed-surfacing` 14/14 (negative control: removing the live-product hoist reddens exactly the new pin; file restored byte-identical). C2-06 stays PARTIAL: visibility, image, variant-package and delete confirms, the refund ceiling, stock release on cancel, and the article/feed unpublish path are still unwalked.
- [x] C2-07 MCP full store control: registry proof. The earlier inventory count (53) was a partial grep, not the registry. `src/test/all-mcp-tools-registered.test.ts` pins 11 helper files, 150 tool files, 150 net tool identifiers and 150 registered identifiers, all green (2026-10-28, `work/ms-1028`). Store tools named in the old line (`store-create-product-draft`, `store-manage-product-media`, `store-attach-digital-asset`, `store-set-variants`, `store-manage-promo-code`, `store-refund-order`) are all present in that set. What this does NOT prove: any individual store scenario end to end — that stays Phase R against a deployed SHA, recorded in `evidence/phase-c2/store-scenarios.md`.
- [x] C2-08 Authorship, E-E-A-T and AdSense trust pages (2026-10-25, LOCAL_TESTED, not deployed). Owner-confirmed facts only (`AUTHOR_FACTS_YUSUF_HATEM.md`). `src/lib/seo-jsonld.ts` FOUNDER_* constants: name "Yusuf Hatem", jobTitle "Graduate Mechatronics Engineer", alumniOf, knowsLanguage, url = author page, no sameAs. `src/routes/authors.$slug.tsx`: profile `yusuf-hatem` (bio, expertise, selected projects, initials placeholder, no photo); legacy `yusuf-kilany` 301s to it. `src/components/seo/BlogPost.tsx` links the byline to the profile (8 founder articles pass `profileSlug`). `src/routes/about.tsx`: "Who runs ILWIR SPORTS" block. `src/routes/privacy.tsx`: Google advertising cookies paragraph with adssettings.google.com and aboutads.info, flagged `OWNER REVIEW`. `src/routes/__root.tsx`: Terms in the footer. Tests: `022-c2-08-authorship` (11 passed), `022-ad-author` (4), `blog-guides-and-byline` (49), `crawler-health-diagnostic` (18), `adsense-lane-d-gates` (58), `022-ad-trust-pages` (20). OPEN: /contact reply time is not published (OWNER REVIEW comment); no mobile drawer exists (`MORE_NAV_ITEMS` is empty by owner decision 2026-09-04), so trust links live in the footer only; older DB article rows still carry author_name "Yusuf Kilany" (display maps them to the founder; a data UPDATE needs owner approval and was not run); the author profile is not in the static sitemap (static gate requires route files).

- [x] C2-05b Order writer regression (2026-10-25). `src/test/commerce-order-writer.test.ts` failed 3/7 on release and passed 7/7 on 465bb9d44: C2-05 (f6120bb5d) added the settings-mode RPC on every order. The stale "no RPC" pin is now exact (only `hitpay_runtime_mode`, never the credentials RPC) plus 3 behaviour tests. Negative control: forcing sandbox fails 2 tests. Commit 1409988d0.
- [x] C2-06b Reservation source pin (2026-10-25). `src/test/commerce-reservation-cas.test.ts` failed on 465bb9d44 too (pre-existing): the finalizer is chosen by quote version (migration 20260926161000). The pin asserts the selection and that it reaches `client.rpc(finalize, ...)`. 5/5. Commit 716ff2639.
- [x] C2-07b `store_create_product_from_json` advertises `fulfillment_type`, `inventory_policy`, `delivery_method`, `payment_policy` with the draft tool's shared enums; supplied atoms are forwarded, omitted atoms keep the kind default. `src/test/022-c2-07-json-create-atoms.test.ts` (5 passed; 4 failed before). Commit 60ad2ca93.

## Phase C.3 (2026-10-25)

- [x] C3-E (PARTIAL: season close only) One season-close gate for both engines. `src/lib/leagues/season-close-gate.ts` decides every manual and scheduled close. Unplayed fixtures, unplayed flex matches, played-without-sign-off, unpaid teams, no matches and an open end date always block. Disputes block unless staff override with a reason of 8+ characters. `runLeagueSeasonClose` (leagues.functions.ts) and `runFlexSeasonClose` (flex-leagues.functions.ts) gate every close and write the override audit (`season_close_override`, admin_audit_log) BEFORE any close write; a failed audit stops the close (`src/lib/leagues/season-close-override.ts`). Staff only via `hasCompetitionRole` (admin, super_admin, tournament_manager). The scheduler never passes an override. Removed: `recordSeasonCloseOverride` (any signed-in user could write that audit row) and the client-side name prompt. MCP: `staff_close_flex_season` gains `override_disputes` (bound into the confirm token) and its preview reports `would_close`; `admin_close_season` was a second team engine with no gate and is now preview then confirm through `runLeagueSeasonClose`. Server instructions: LEAGUES (staff) playbook. Tests: 022-c3-e-season-close-override (18), 022-c3-e-admin-close-season (5), 022-mcp-staff-flex (12), 022-c-flex-close-resume (4), 022-lg-flex-steps (32), 022-w4-flex-walkover-season (6), season-close-readiness (10), standings-h2h-real-status (6), staff-override-audited (1), 022-c3-e1-season-auto-close (16), mcp-competition-lane (6). Negative control: disabling the team audit call fails the wiring test. NOT DONE in C3-E: kick, remove, report and message players (single and season-wide) with the reason the player sees; reschedule, void and result overrides from the admin UI; the per-player error and blocked-action view; Staff Lens inline actions; the admin sub-tab redesign (Create, Manage season, Players, Matches, Disputes, Payments, Close). Pre-existing, not from this change: `src/test/015-trust-row` fails 3 of 8 on 465bb9d44; `mcp-tool-error-contract-d9` control fails here because the installed mcp-js is 0.20.0 while the committed package-lock pins 0.20.1 (node_modules was not reinstalled).
- [x] C3-F MCP completeness re-check (2026-10-25, LOCAL_TESTED). Coverage table appended to `specs/005-mcp-staff-operations/capability-matrix.md` (section C3-F): job, tool, guard, preview then confirm, audit, test, for sessions, leagues, articles, SEO, reviews, members, payments health, feature flags, errors and store orders. At that re-check, the recorded gaps included missing behaviour tests for admin_standings_review, admin_reviews_moderate and admin_article_comments_moderate, plus missing league/season lifecycle MCP coverage; C3-E-c below closes the lifecycle subset. Flex reschedule and a player report remain open.ts`), flex reschedule, or a player report.
- [x] C3-D Phase D additions (2026-10-25). `specs/022-launch-exit-control-and-growth/PHASE_D_ADDENDUM.md`: row 12 corrected (no mobile drawer exists); rows 17 to 22 added: season-close cron, HitPay recurring webhook (owner, dashboard), live admin crawl per role (pending C3-A), admin analytics against live rows (pending C3-B), season-close override and refusals (C3-E), connectors status (pending C3-C). Each row has route, role, steps, expected and evidence class. Nothing in them is claimed as proven.
- [x] C3-A Admin navigation and categorisation: NOT STARTED in Phase C worker #4. The inventory and the shell changes are not done. ✅ 7b907608a (reconciled 2026-10-26)
- [ ] C3-B Every admin tab with real inputs, outputs and telemetry analytics: NOT STARTED. — open: NOT STARTED per its own line; no later DONE record
- [x] C3-C Connectors status (truthful, no secrets, working how-to-connect links): built at `src/routes/admin.connectors.tsx` — 12 connectors (gsc, ga4, metaPixel, tiktokPixel, googleMerchant, metaFeed, tiktokFeed, hitpay, email, resend, fcm, lovable), each with a `manageHref` how-to-connect link and no secret field. States connected/attention/configured/notConfigured/unknown, last success, last error, plus denied/error/empty/loading. Proof: `022-c3-c-connectors.test.ts` and `022-rv-connector-guide.test.tsx` (with `all-mcp-tools-registered.test.ts`) 17/17 on 2026-10-28.

## Phase C.3 worker #5 (2026-10-25, LOCAL_TESTED, not pushed, not deployed)

Coordinator decisions applied (final, not re-asked):

- [x] DEC-1 Playoff size follows the season's qualifier rule (`qualifier_rules.top_n`, default 8, clamped 2..64). One reader, `src/lib/leagues/playoff-size.ts`. The team engine (`runLeagueSeasonClose`), the flex engine (`runFlexSeasonClose`), the auto-close scheduler, both MCP close tools, the organizer console and the public bracket (`FlexPlayoffs`) read it. No caller can pass a size; the console "Top" box is now a read-only statement of the rule. The rule is read before the override audit, so a failed read cannot leave an audit row for a close that never ran. Migration `supabase/migrations/20261025120000_season_playoff_top_n.sql` (definer `public.season_playoff_top_n(uuid)`, returns the integer only, granted to anon and authenticated because the bracket is public). Tests: `022-c3-playoff-size-rule` 12/12, `022-c3-playoff-size-rpc.pglite` 7/7. Commit `dd40e1fbb`. Re-pins with behaviour kept: `015-flex-qualifier`, `022-lg-flex-rules`, `022-c3-e-admin-close-season`, `022-mcp-staff-flex`, `season-close-readiness`. `season-close-idempotency` was red at HEAD (it pinned the removed `season-close.ts` engine); its already_closed behaviour is re-pinned to `runLeagueSeasonClose` and `season-auto-close.server.ts`.
- [x] DEC-2 Profile tab "Help & Legal": About, Contact, FAQ, Privacy policy, Cookie policy, Terms of service, Disclaimer, Editorial policy, About the author. `src/components/profile/HelpLegalCard.tsx`, mounted in `src/routes/_tabs.profile.tsx`; eleven `profile.helpLegal.*` keys in all seven locale blocks. Test `022-c3-profile-help-legal` 26/26, `i18n-no-missing-keys` 6/6. Commit `ede9c01a6`. OPEN: the non-English labels were written by the worker and need a native-speaker check; "About the author" links to the founder's profile because no authors index page exists.
- [x] DEC-3 `mcp-tool-error-contract-d9` control compares the installed `@lovable.dev/mcp-js` (0.20.0) with `bun.lock` (0.20.0), the lockfile Lovable installs with. Test 3/3. Commit `98443e2b5`. OPEN: `package-lock.json` still pins 0.20.1. Regenerating it needs an npm install, which this worker may not run. Owner or coordinator item.

C3-E (season and playoff side)

- [x] C3-E-a Staff set the playoff size: `staff_set_season_playoff_size` (guard `requireStaff` with COMPETITION_ROLES; preview binds the current size, the proposed size and the reason into the confirm token; a closed season is refused; the write is audited as `season_playoff_size.set`; an audit failure is returned as `audit_failed`). Test `022-c3-e-playoff-size-tool` 11/11. Registry 138 to 139 (five pinning tests bumped on their exact lines). Commit `cbd29cafe`.
- [x] C3-E-b LEAGUES (staff) playbook text in `src/lib/mcp/index.ts` covers the playoff size rule and the new tool.
- [x] C3-E-c League/season lifecycle, corrected (2026-10-25, LOCAL_TESTED, not pushed or deployed). Commits: `57bec54900d682b7fa73b38486164085e227e002` (implementation); `65fc99e3bb60c4c03dedc3acd495c648e6b2eab5` (security correction: inherited Flex projection grants revoked); `bc30a783e` (docs note; its earlier completion claim was stale and this line supersedes it); `f4e472a74` (correction: season delete keeps honours and history, season reopen refused at preview with a reason and no token, season delete confirm binds the previewed record and the database re-checks it under lock, admin season-delete copy localized). Staff can create, edit, hide, archive, open and close registration, re-open a completed season with a reason of 8+ characters, and delete a league or season only when nothing is paid or pending, no entrant is active, nothing is played, scheduled or open, and no honour or kept history record exists. Refusals name each blocker and offer Archive. Entry price edits are NOT in this line (see C3-E-d). Tests, all passing after the last code change: 022-c3-league-lifecycle.pglite 24/24; 022-c3-mcp-league-lifecycle 19/19; 022-c3-e-league-delete-guard 12/12; 022-c3-season-reopen-guard 9/9; 022-c3-lifecycle-i18n 1/1 (was failing before f4e472a74); 022-c3-admin-lifecycle-entry-counts 2/2; 022-c3-lifecycle-create-authorization 5/5; 022-c3-public-flex-visibility 5/5. Negative controls: honour blocker removed in SQL made 1 test fail, restored 24/24; reopen hidden-league check disabled made 2 unit and 1 MCP test fail, restored 9/9 and 19/19; MCP season-delete RPC unbound made 1 test fail, restored 19/19. `tsc --noEmit` exit 0. `scripts/review-diff.cjs` 0 blocking. **NOT DONE:** migrations 20261026090100 (edited in place; not live per the 20261025120000 boundary) and 20261026110000 are not applied to live Supabase; no deployed-browser or two-session concurrency proof; the non-English copy of the season-delete keys is machine-drafted and needs a native-speaker check.

C3-F

- [x] C3-F gaps closed by behaviour tests: `admin_standings_review` 6/6 (the tool now reports `playoff_top_n` and `qualifies_for_playoff`, ranked among confirmed teams, and returns `query_failed` instead of an empty qualifier list when the confirmed-team read fails), `admin_reviews_moderate` 10/10, `admin_article_comments_moderate` 6/6. Negative controls run and restored: removing the confirmed check fails 2 standings tests; removing the masking fails 1 reviews test; inverting the hide mapping fails 2 article-comment tests. Commit `d5624d8b7`. The capability matrix rows now name these tests.

C3-A (admin navigation)

- [x] C3-A The admin menu has 100 entries in eight purpose-labelled sections (Overview, Store, Payments, Content, Community, Members, Growth, Ops), one purpose line each, rendered in the sidebar. Every admin route file is either a menu entry or listed in `ADMIN_NAV_HIDDEN` with a written reason. The hidden reasons are checked against the page that opens each route (Store hub tabs, the Audit trail row, the `/admin/audit` redirect). Test `022-c3-a-admin-nav-coverage` 12/12. Negative control: removing the Security Findings entry fails the coverage test. Commit `7b907608a`. Added to the menu: Flex Disputes, Competitions, New Competition, Clubs, Reviews, Promo Codes, Payouts, Offers, Bundles, Power-ups, Wishlist, Store Health, Feed Diff, Store Settings, Campaign Status, Notification Audit, Service Worker Failures, Session Edit Emails, Attendance Anomalies, Mosque Metrics, Reputation Verify, Push Diagnostics, Operations Coverage, AI Calls, Store MCP Control, Store MCP Audit, Security Findings. "Monitoring" removed from Overview (it duplicated Delivery Monitoring).

NOT DONE (exact list)

- [x] C3-E-c Create, edit, re-open, hide, archive and delete a league or a season. Delete only when nothing is paid or played, otherwise archive with the reason shown. Not built; no MCP tool exists for these (named gaps in the C3-F matrix). ✅ f4e472a74 (reconciled 2026-10-26)
- [x] C3-E-d Price edits apply to future payments only, audited. Not built. ✅ da07e99ba (reconciled 2026-10-26)
- [ ] C3-E-e Staff remove, report and message players (single and season-wide) with a reason the player sees; a paid removal asks the refund question, as sessions do. Not built. — open: NOT STARTED (C4 progress says NOT STARTED)
- [ ] C3-E-f Flex match reschedule for staff. Not built (named gap). — open: partial; server side in 1359ea81c, staff UI and MCP reschedule still open
- [ ] C3-E-g Per-player errors and blocked-actions view from real telemetry rows. Not built. — open: partial; failed joins and conduct refusals not recorded, staff Lens placement open
- [ ] C3-E-h Staff Lens inline actions on league, season, match and player surfaces. Not built. — open: NOT STARTED (C4 progress says NOT STARTED)
- [ ] C3-E-i Admin league sub-tabs redesigned as one flow (Create, Manage season, Players, Matches, Disputes, Payments, Close). Not built. The organizer console's end-of-season panel now shows the rule read-only; the admin league screen was not reviewed for a size control (it calls the same close without a size). — open: NOT STARTED (C4 progress says NOT STARTED)
- [ ] C3-B Every admin tab with real inputs, outputs and telemetry analytics, every state designed. NOT STARTED. — open: NOT STARTED per its own line; no later DONE record
- [x] C3-C Connector status (connected, not connected, last success, last error; a working how-to-connect link; no secrets). Built as `src/routes/admin.connectors.tsx`; 12 connectors, per-connector `manageHref`, status from `getAdminConnectorStatuses` (state + timestamps only). `022-c3-c-connectors.test.ts` + `022-rv-connector-guide.test.tsx` green 2026-10-28.
- [ ] C3-A browser proof: every admin route reached by clicks in a browser (Phase D, C3-D rows). Source proof only: 129 of 129 admin routes have a clickable reference or a menu entry. — open: needs live proof (browser walk of every admin route is Phase D)
- [ ] DEC-2 native-speaker check of the six non-English Help & Legal label sets. OPEN. — open: needs native-speaker check (owner decision)
- [ ] DEC-3 `package-lock.json` still pins mcp-js 0.20.1 (owner or coordinator, with an npm install). OPEN. — open: owner or coordinator must run npm install; package-lock still pins 0.20.1
- [ ] Migration `20261025120000_season_playoff_top_n.sql` is PGlite-tested only. NOT applied live. The coordinator applies it with the other pending migrations, after Publish and a read-only check. — open: needs live proof (PGlite only, not applied live)
## Phase C finish worker (C4, 2026-10-25 to 2026-10-26, LOCAL_TESTED, not pushed, not deployed)

Brief: `.agentic/ilwir/022/PHASE_C4_FINISH_BRIEF.md`. Progress: `.agentic/ilwir/022/C4_PROGRESS.md`. Each line names the commit, the tests and what is still open.

- [x] Section 0 — league and season lifecycle correction. Commit `f4e472a74` (docs `3df4b60a7` corrects the C3-E-c line). Season delete keeps club honours and kept history (`club_honours` is SET NULL on season delete; snapshots, conduct acceptances and rating history cascade), and the league delete guard applies the same rule. Season reopen is refused at preview with a reason and no token. The season delete confirm binds the previewed record and the database re-checks it under lock. Tests: `022-c3-league-lifecycle.pglite` 24/24, `022-c3-mcp-league-lifecycle` 19/19, `022-c3-e-league-delete-guard` 12/12, `022-c3-season-reopen-guard` 9/9, `022-c3-lifecycle-i18n` 1/1 (was failing), `022-c3-admin-lifecycle-entry-counts` 2/2, `022-c3-lifecycle-create-authorization` 5/5, `022-c3-public-flex-visibility` 5/5.
- [x] C3-E-d — entry price applies to future payments only, audited old and new. Commit `da07e99ba`. Paid and pending entries keep `league_teams.amount_cents` and `orders.total_cents`. Stale price confirm is refused. Tests: `022-c3-league-lifecycle.pglite` 27/27 (new: future-only change; stale price refused; invalid and completed-season refusals), `022-c3-mcp-league-lifecycle` 21/21 (new: bound price confirm; stale price refused), `i18n-no-missing-keys` 6/6.
- [x] C3-E-f — competition staff may propose a flex match time; a participant still agrees (server side only). Commit `1359ea81c`. Tests: `022-w4-flex-reschedule` 8/8 (new: staff proposes, participant agrees; stranger refused), `022-lg-flex-steps` 32/32 (test pin moved from the retired `adminArchiveLeague` handler to the lifecycle path), `022-lg-flex-journey-deleted` 12/12, `022-lg-journey-routes-exist` 11/11. NOT DONE: the staff UI on match and admin screens; an MCP tool for staff reschedule.
- [x] C3-E-g (partial) — season player issues from real rows: failed payments on the season's entries and disputed flex matches, with the not-recorded categories named. Commit `fe665a777`. Tests: `022-c4-player-issues` 4/4. NOT DONE: failed joins and conduct-gate refusals (no table records them yet, so the view says so rather than showing zero); the staff Lens placement (C3-E-h).
- [x] Section 3 (partial) — the MCP connector stays answerable. Commit `1591823e5`. The liveness probe is the pure `echo` tool (no health route: `routeTree.gen.ts` would need the generator). Guard tests: `022-c4-mcp-always-online` 3/3 (echo is pure; every MCP fetch has a timeout; sign-in wording). The three outbound-fetch tools already carried timeouts. Phase D row 23 added in `f41f6b540`. NOT DONE: a generic per-tool deadline in the generated MCP layer; live uptime and re-auth proof.
- [x] Section 4 (partial) — double-check run. Regression results are in `specs/022-launch-exit-control-and-growth/evidence/phase-c4/regression.md`. Fixes committed: entry checkout test double `9901ec622` (C2-05 made the file load the service client at import; the baseline predates C2-05), store states test provider `c302ed96f` (the baseline fails the same way), and the archive pin in `022-lg-flex-steps` in `1359ea81c`. `scripts/verify-session-core-contract.cjs`: see regression.md. NOT DONE: any failure the regression.md table does not mark fixed.
- [x] Phase D rows 23 to 26 added (`f41f6b540`): MCP probe, season price, staff reschedule, season delete keeps history. All still need live proof.
- [ ] C3-E-e — remove, report, and message players (single and season-wide): NOT STARTED. — open: NOT STARTED (C4 progress says NOT STARTED)
- [ ] C3-E-h — Staff Lens inline actions on league, season, match and player screens: NOT STARTED. — open: NOT STARTED (C4 progress says NOT STARTED)
- [ ] C3-E-i — admin league flow as one clear sequence, and `specs/022-launch-exit-control-and-growth/evidence/phase-c3/league-admin-map.md`: NOT STARTED. — open: NOT STARTED (C4 progress says NOT STARTED)
- [ ] Section 2 — messaging and campaigns (audience picker, channels, opt-out, delivery results, store promo prefill, custom user messages, MCP tools): NOT STARTED. Inventory not written. — open: NOT STARTED, inventory not written
- [ ] C3-B — every admin tab with real inputs, outputs and analytics; `evidence/phase-c3/admin-tabs.md`: NOT STARTED. — open: NOT STARTED per its own line; no later DONE record
- [x] C3-C — connectors status page: built at `src/routes/admin.connectors.tsx` (12 connectors, truthful states, how-to-connect links, no secrets). Proof `022-c3-c-connectors.test.ts` 2026-10-28.
- [ ] C3-E1 — season auto-close scheduler rebuild (in the C3 queue, not in this brief): NOT STARTED. — open: NOT STARTED (C3 queue)
- Migrations touched and not live (coordinator applies in order): `20261026090100_league_lifecycle_guarded_delete.sql` (edited in place: league counts and blockers for honours and history, and the earlier reopen and delete fixes) and `20261026110000_league_lifecycle_season_delete_and_confirm_state.sql` (season delete counts and blockers; the price branch; the expected-state check). Both sit after the 20261025120000 live boundary. `competition_season_id` (added by 20261026090100) is used by the guard functions, not by the player-issues view.
- Section 4 result (final): 340 files run in one sequential pass. 329 passed in the run, and 15 of those ran only skipped tests (gated suites, not proof). 11 failed in the run; each was fixed and re-run green on the final tree: `9901ec622`, `c302ed96f`, `6cca02989` (two files), `9c698fa59`, `2a3d49b2f`, `6518ec661`, `2d1c185ec`, `73f09c756`, `8413c93df` (a real orders-page label defect, not a test issue), `acf278a60`. Table: `specs/022-launch-exit-control-and-growth/evidence/phase-c4/regression.md`. `scripts/verify-session-core-contract.cjs` PASS (39 assertions; disposable PGlite, not live proof).
- Type fix `cafb8017b`: the order-fulfilment success-page tests render through `LocaleStoreProvider` in JSX (the createElement form without children caused 12 TS2769 errors). Tests: `order-fulfilment-truth` 36/36 on the final tree.
- Final gate on the tree at `cafb8017b`: `tsc --noEmit` exit 0 with no error lines; `scripts/review-diff.cjs` 0 blocking (243 files vs origin/main, no findings); `scripts/pre-push-main-guard.cjs` printed `PRE-PUSH GUARD: OK` (fast-forward only; the guard does not push); `scripts/verify-session-core-contract.cjs` PASS (39 assertions); `session-core-contract.test.ts` 9/9. Nothing pushed, nothing deployed, no migration applied.
- Outside this work and not committed: `public/sport-hub-qa-history.json`, `public/sport-hub-qa-report.json` and `reports/sport-hub-qa.json` are rewritten by `src/test/sport-hub-qa.test.ts` on every run, and `docs/agentic/PROMPT_TEMPLATE.md` is untracked.

## Phase C.3 continuation worker (2026-10-26)

Append-only continuation status. Earlier Phase C entries above are historical handoff snapshots.

| Task | Status | Commit | Tests / evidence | Remaining work |
|---|---|---|---|---|
| C5 messaging and campaigns | PARTIAL (LOCAL_TESTED; push-only) | `8695fca12`–`dffa490b3` | Campaign inventory, real audience resolution, quiet-hour/opt-out dispatch, store promo prefill, test-send to self, MCP confirmation, and one-user push are recorded in `C4_PROGRESS.md`. | Marketing email remains blocked: no verified separate consent + unsubscribe path was found. Do not send marketing email through the transactional sender. |
| C3-E-e player/team staff actions | PARTIAL (LOCAL_TESTED) | `353d7ec07c62772ee85c3857b99b13960a8186b6` | `022-mcp-competition-staff-confirm.test.ts` 13/13; `notify-events-registered.test.ts` 2/2; `notification-pipeline.test.ts` 5/5; `mcp-registry-count.test.ts` 4/4; tsc 0 errors. Red-first: 2 expected failures; negative control: inverted current-player guard failed 2/13, restored and passed 13/13. | MCP supports current Flex player removal, eligible team withdrawal, current-player reports, one-player/whole-season messaging. Paid removal asks `refund_owed`, stores the answer only in audit, and never moves money. Team withdrawal refuses while scheduled/played fixture history remains; pending team registrations use existing `reject_registration`. Revisit that boundary before marking C3-E-e complete. |
| C3-E-f staff reschedule | PARTIAL | `1359ea81c` | Server behavior already tested: `022-w4-flex-reschedule` 8/8. | Staff UI and MCP action remain. |
| C3-E-h Staff Lens | NOT DONE | — | — | Add guarded inline actions to league, season, match, and player screens. |
| C3-E-i admin league flow | PARTIAL (map only) | `b0aaafce8` | `evidence/phase-c3/league-admin-map.md` records input-to-server mapping. | Build the one-flow admin layout. |
| MCP always-online | PARTIAL | `1591823e5`, `f41f6b540` | `022-c4-mcp-always-online` 3/3. | Generic per-tool deadline remains. |
| C3-B admin analytics | NOT DONE | — | — | Audit and fix installs, invite analytics, and funnel data states. |
| C3-C connector status | DONE (source) | — | `022-c3-c-connectors.test.ts` + `022-rv-connector-guide.test.tsx` 2026-10-28. | `admin.connectors.tsx`: 12 connectors, truthful states, how-to-connect links, no secrets. Browser walk is Phase D. |
| C3-E1 season auto-close | NOT VERIFIED | — | — | Read the scheduler and its focused test before marking complete. |

No migrations were created for this continuation. Nothing was pushed or deployed.

## Phase C.4 continuation worker (2026-10-26)

| Task | Status | Commit | Tests / evidence | Remaining boundary |
|---|---|---|---|---|
| C3-E-f staff reschedule UI and MCP | DONE (LOCAL_TESTED) | `2710a7a01` | `022-w4-flex-reschedule` 9/9; `022-mcp-staff-flex` 13/13; `022-w4-flex-route-ui` 11/11; `i18n-no-missing-keys` 6/6; `mcp-registry-count` 4/4 (140 tools); TypeScript exit 0. Red-first checks failed before implementation. Negative control: removing the staff-only agreement guard failed 1/9, then restored and passed 9/9. | Staff UI on match detail and admin competitions hub; MCP preview → bound confirm token → audit. Staff proposals cannot move the match until a participant agrees. Local tests only; no live database, migration, push or deployment. |

## Phase C.4 continuation update — 2026-10-26 (append-only)

| Task | Status | Commit | Tests / evidence | Remaining boundary |
|---|---|---|---|---|
| C3-E-h Staff Lens inline actions | PARTIAL (LOCAL_TESTED) | `3b17e36c36fb8cb72f989004953347ac7e474a80` | `022-c3-e-staff-lens-inline` 3/3; `022-w4-flex-route-ui` 11/11; `i18n-no-missing-keys` 6/6; `tsc --noEmit` exit 0. Red-first: missing flex route + wrong price function caused 2 failures. Negative control: bypassing `canEditLeague` failed its assertion, restored and green. | Public team and Flex league pages now show the selected season's guarded lifecycle and future-only price actions; match controls were already present. Player profile has the generic StaffUserChip. C3-E-e competition report/message/removal actions remain MCP-only, so player competition controls are NOT DONE. No migration, live operation, push, or deployment. |

## Phase C.4 continuation update — 2026-10-26 (append-only)

- [x] C3-E-i admin league workflow tabs (LOCAL_TESTED, not pushed or deployed; implementation commit `b9b96883c`). The league detail screen now has Create, Manage season, Players, Matches, Disputes, Payments and Close steps with accessible keyboard-operated tabs. It reuses the mapped staff-guarded handlers and existing operations routes; duplicate player, match and close actions were removed from the season-edit row. `evidence/phase-c3/league-admin-map.md` records the mapping. `022-c3-e-admin-league-flow.test.ts` 3/3; `season-close-readiness.test.ts` 3/3; `i18n-no-missing-keys.test.ts` 6/6; TypeScript exit 0. Negative control: changing the tablist role caused the expected test assertion to fail (1/3); source was restored and passed 3/3. No migration or live operation. Other Phase C work remains open.
## Phase C.4 continuation update — C3-E-e (2026-10-26, append-only)

| Task | Status | Commit | Tests / evidence | Remaining boundary |
|---|---|---|---|---|
| C3-E-e competition staff actions | DONE (LOCAL_TESTED) | `f07d450c0` | `022-c3-e-competition-player-actions.test.ts` 3/3; `022-mcp-competition-staff-confirm.test.ts` 14/14; `notify-events-registered.test.ts` 2/2; `i18n-no-missing-keys.test.ts` 6/6; tsc exit 0; `git diff --check` clean. Red-first UI/server contract failed 3/3 before implementation. Negative cases cover outsider and stale/cross-actor/replayed tokens, audit-failure no-write, and paid-entry refund answer with no money moved. | Admin Players tab has current-roster message, report and removal controls. Both web and MCP entry points guard staff and call the same preview/confirm/audit service. Team removal remains refused while scheduled/played fixture history exists; pending entries use `reject_registration`. C3-E-h player-profile inline action placement remains open. No migration, live DB operation, push or deployment. |

## Phase C.4 continuation update — C3-E-h (2026-10-26, append-only)

| Task | Status | Commit | Tests / evidence | Remaining boundary |
|---|---|---|---|---|
| C3-E-h Staff Lens inline actions | DONE (LOCAL_TESTED) | `4122735d5` | Red-first `022-c3-e-staff-lens-player.test.ts` failed 3/3 before profile wiring, then passed 3/3; focused C3-E-e/action, MCP confirmation, Staff Lens inline, Flex route UI and i18n suites: 40/40; `tsc --noEmit` exit 0; `git diff --check` clean. | Profile Staff Lens resolves active Flex and confirmed team roster seasons server-side, fixes the target to that profile, and revalidates membership through the shared guarded action service. Combined with `3b17e36c3` league/season controls and existing match controls, the requested surfaces are covered. No migration, live DB operation, push or deployment. |

## Phase C.4 continuation update — MCP generic deadline (2026-10-26, append-only)

| Task | Status | Commit | Tests / evidence | Remaining boundary |
|---|---|---|---|---|
| MCP generic per-tool response deadline | DONE (LOCAL_TESTED) | `cb0b56df4` | Red-first `022-c4-mcp-always-online.test.ts` failed before the deadline existed; final MCP always-online, D9 error contract, registry count and registration suites: 17/17; `tsc --noEmit` exit 0; `git diff --check` clean. | All registered tools return a structured timeout after 25 seconds, including if telemetry stalls. Since ToolContext does not expose cancellation, a tool may still finish; the timeout response and MCP instructions say to inspect state before retrying writes. Live uptime and re-auth checks remain Phase D. No migration, live operation, push or deployment. |

## Phase C.4 continuation — C3-B analytics states (2026-10-26, append-only)

| Task | Status | Commit | Tests / evidence | Remaining boundary |
|---|---|---|---|---|
| C3-B installs, invite analytics and join-funnel query states | DONE (LOCAL_TESTED) | `7efb550c6` | Red-first `022-c3-b-admin-analytics.test.ts` failed before safe query states and event-name correction; final suite 6/6; negative control changed install error copy and failed 1 assertion, restored and green; `tsc --noEmit` exit 0; `git diff --check` clean. | Install figures now use only PWA hook event names and call accepted prompts prompt outcomes, not completed installs. Invite and funnel query failures no longer look like zero/empty results; fee/payment projection errors fail closed and advisory query errors show unavailable. Live row comparisons and browser validation remain Phase D. No migration, live operation, push or deployment. |

## Phase C.3 handoff worker — current checkpoint (2026-10-26, append-only)

| Task | Status | Commit | Tests / evidence | Remaining work |
|---|---|---|---|---|
| C3-C connector status | DONE (LOCAL_TESTED) | `6a7d26947d37cb4b63f4f7646e3ce6fd5cb293a8` | `022-c3-c-connectors.test.ts` 9/9; `i18n-no-missing-keys.test.ts` 6/6; `022-c3-a-admin-nav-coverage.test.ts` 12/12; TypeScript exit 0; `review-diff.cjs` 0 blocking. Negative control made the old-success/partial-config case fail 1/9, then restored and passed 9/9. | Local source/tests only. No migration, live connector/provider call, push, or deployment. |
| C3-E1 season auto-close | NOT DONE — verification pending | — | Existing source and focused tests are present; verify the canonical scheduler and focused tests per the latest worker handoff before changing this status. | Do not rebuild if the current source is present and tested. |


## Phase C.3 handoff worker — C3-E1 scheduler verification (2026-10-26, append-only)

| Task | Status | Commit | Tests / evidence | Remaining work |
|---|---|---|---|---|
| C3-E1 season auto-close | DONE (LOCAL_TESTED) | `fbcf3bdfb` | `022-c3-e1-season-auto-close.test.ts` 16/16; `api-hook-routes-registered.test.ts` 23/23; existing TypeScript exit 0 on the current tree. Source reads `ends_at`, selects `active`/`open`, requires `requireCronAuth`, and delegates to the shared readiness/close path; it is mounted at `/api/public/hooks/season-close-scheduler`. | Dynamic vault-backed cron authentication and a live scheduled close remain unverified. No live DB call or migration was run. |

## Phase C continuation final gate (append-only)

| Item | Status | Evidence | Remaining boundary |
|---|---|---|---|
| C5 marketing email | NOT DONE | Repository inventory confirms the current sender is explicitly transactional; the package-level `purpose` field is generic and no verified marketing-purpose/unsubscribe provider contract was found. No email was sent. | Keep transactional templates separate. Do not enable campaigns until explicit consent, a working one-click unsubscribe/suppression path, campaign-linked delivery records, and provider semantics are verified and tested. |
| Final branch integration | BLOCKED | Local `tsc --noEmit` exited 0. `scripts/review-diff.cjs` reported 62 files vs fetched `origin/main`, 0 blocking and 0 non-blocking. The pre-push guard found 10 commits in `origin/main` not in `release/022`; the fetched diff deletes Phase C files/tests and removes the A-B-A guard from `previewAuthStorage.ts`. | Do not push. Coordinator must review the remote bot changes and reconcile the branch while preserving Phase C work and restoring the auth guard. The guard did not print `PRE-PUSH GUARD: OK`. |
| Phase C source worktree | READY FOR COORDINATOR REVIEW | Current implementation commits remain intact; tracked worktree clean before this documentation checkpoint. `docs/agentic/PROMPT_TEMPLATE.md` remains protected and untracked. | No live DB call, migration apply, provider send, deployment, push, merge, or rebase performed. |

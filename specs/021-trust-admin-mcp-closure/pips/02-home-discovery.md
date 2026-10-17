# PIP 02 — Home, Discovery, SEO & Advertising
Pairs with prds-v2/02-home-discovery.md · Version 2.0 · 2026-10-17
Plan-only deliverable; implementation, database changes, external publication and app edits were not performed.
Root: D:/app/ilwirsports2/_codex_work/phase-c-0929/.

## 0. Summary (phases at a glance table: phase | goal | FRs | release | exit criteria | owner gate)
| Phase | Goal | FRs | Release | Exit criteria | Owner gate |
|---|---|---|---|---|---|
| P0 | Freeze predicate/snapshot and evidence | HOME-FR-01..04/15 | 021 | Exact definition and baseline verified | Player policy |
| P1 | Shared counts and scoped public truth | HOME-FR-01..04/06/07 | 021 | Same-asOf equality, errors honest, store/session handoffs | Data cleanup |
| P2 | Collapse public ads and enforce exclusions | HOME-FR-05/08/13/16 | 021 | Zero public failure frame and private/worship ad requests | Provider retention not blocking |
| P3 | Editorial/SEO/navigation follow-on | HOME-FR-09..12/14/15 | next 025 | Real metadata/content/navigation proofs | Editorial/admin session |
| P4 | Matched-build public acceptance | HOME-FR-01..10/13/15/16 | 021 verification | Browser/GET evidence and explicit remaining gaps | Owner Publish |
- Performance tuning beyond contained trust fixes is next; PHD5-004 is not silently promoted from record-only.
- All exact paths below are existing seams unless explicitly marked proposed.

## 1. Preconditions & assumptions (what must already be true; probes to confirm each)
- Read PRD 02 sections 10/12/18; do not paraphrase the count into a looser exclusion predicate.
- Record branch/HEAD and dirty-file baseline without resetting or staging unrelated work.
- Verify Home's sessions_total and /play counts still use unfiltered queries before patching.
- Inspect sessions generated types/current constraints for visibility, scheduled/live status and UTC start_at; do not invent a new status label.
- Verify root locale PIP 01 provider cutover is available before acceptance of translated first paint.
- Confirm current public product projection and catalogue authority with store owners; data cleanup alone must not leave direct PDP/search leaks.
- Check actual ad call sites and wrapper layout in AdSlot, AdsterraNativeBanner, root and PlaySponsorSection.
- Read both ad-route policy and worship-route variants before claiming an exclusion is absent; source can already contain a partial guard.
- Check SEO canonical/hreflang via actual head builders and published GET, not the brief or HEAD requests.
- Owner-supplied QA session is needed only for signed-in/staff diagnostics; baseline guest checks do not need passwords.
- No provider ad credential, production cleanup, article publication or Lovable-agent message is authorized by this PIP.

## 2. Phases (ordered; each phase)
### Phase P0 — Pin truth semantics and baseline
- Goal: remove ambiguity before query work; FRs HOME-FR-01..04/15; Release 021 planning.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 0.1 | Freeze exact predicate | src/lib/home.functions.ts; src/lib/play-page.functions.ts; proposed src/lib/public-discovery-stats.server.ts | visibility public AND status scheduled/live AND start_at >= same asOf | Proposed src/test/021-public-count-predicate.test.ts; npx vitest run src/test/021-public-count-predicate.test.ts | postgres-patterns; testing-api-tester |
| 0.2 | Reproduce inconsistent authority | src/lib/home.functions.ts; src/lib/play-page.functions.ts | Test real handlers with past/future/private/cancelled fixtures, not just helper math | Proposed src/test/021-public-stats-handlers.test.ts; npx vitest run src/test/021-public-stats-handlers.test.ts | react-testing; testing-reality-checker |
- Data/migration: none; baseline fixtures run locally, not by inserting into production.
- Exit: a past-started live row fails the inclusion expectation, and equal-start row passes; fixture validates timestamp offset equivalence.
- Rollback: no production action; revert only scoped proposed tests if superseded.
- Risk: a helper-only test can pass while Home still calls the old query; require both handler call paths.
### Phase P1 — Shared snapshot and public truth
- Goal: one exact count authority with honest states; FRs HOME-FR-01..04/06/07; Release 021.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 1.1 | Add shared aggregate service | Proposed src/lib/public-discovery-stats.server.ts; src/lib/home.functions.ts; src/lib/play-page.functions.ts | Return snapshotId/definitionVersion/asOf/expiresAt/scope and independently typed count states | Proposed src/test/021-public-stats-handlers.test.ts; npx vitest run src/test/021-public-stats-handlers.test.ts | engineering-backend-architect; postgres-patterns |
| 1.2 | Share cache/time identity | Proposed src/lib/public-discovery-stats.server.ts | One 60s global snapshot; exact counts use one UTC asOf, never per-query Date.now | Proposed src/test/021-public-stats-cache.test.ts; npx vitest run src/test/021-public-stats-cache.test.ts | api-design; testing-api-tester |
| 1.3 | Render honest counts/geography | src/components/home/GlobalProofTiles.tsx; src/components/home/HomeIntro.tsx; src/routes/play.tsx; src/routes/_tabs.index.tsx | Scope/age labels; null distinct from zero; remove fake “near you”, city and venue verification claims | Proposed src/test/021-home-trust-copy.test.tsx; npx vitest run src/test/021-home-trust-copy.test.tsx | better-writing; design-ux-architect |
| 1.4 | Verify catalogue exclusion contract | src/lib/home.functions.ts; src/lib/discovery-rails.functions.ts; src/lib/seo-public.functions.ts | Consume store authority, test direct/public/search/sitemap projections; no Home-only slug blacklist | Proposed src/test/021-public-catalogue-exclusion.test.ts; npx vitest run src/test/021-public-catalogue-exclusion.test.ts | security-review; testing-api-tester |
| 1.5 | Integrate radius recovery handoff | src/routes/_tabs.sessions.tsx | Sessions owner implements explicit widen/show-all and broader eligible count using same predicate | Proposed src/test/021-sessions-radius-recovery.test.tsx; npx vitest run src/test/021-sessions-radius-recovery.test.tsx | engineering-frontend-developer; react-testing |
- Do not derive open count from card-list length, first page, next-90-minute live rail or scheduled-only SEO rail.
- Recheck player query only after owner definition; until then hide metric rather than present invented exclusions.
- Data/migration: prefer current columns and exact aggregate; if migration is necessary, forward-only/idempotent, lock_timeout ≤8s and owner applies.
- Any durable test-product flag belongs to catalogue authority and requires all-reader parity, not a document-only assumption.
- Exit: common-snapshot equality on Home/Play, exact boundary cases, independent failed-count state, neutral missing city and public QA exclusion artifacts.
- Negative control: remove status filter or timestamp predicate in test fixture; handler tests must detect both; restore intended source afterward.
- Rollback: revert consumers/service atomically; hide disputed metric rather than restore a misleading old total.
- Risk: separate Cloudflare isolates may have separate in-memory caches; use the installed shared cache/RPC authority or propagate snapshot identity, not a process-only equality claim.
### Phase P2 — Advertising failure and exclusion contract
- Goal: public pages never expose plumbing or load ads on protected routes; FRs HOME-FR-05/08/13/16; Release 021.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 2.1 | Collapse all failure wrappers | src/components/ads/AdsterraNativeBanner.tsx; src/components/ads/AdSlot.tsx | Public non-filled state has no label/frame/retry/status/gap; optional diagnostics gated separately | Proposed src/test/021-ads-collapse.test.tsx; npx vitest run src/test/021-ads-collapse.test.tsx | frontend-patterns; accessibility |
| 2.2 | Gate scripts before load | src/routes/__root.tsx; src/components/ads/AdSenseLoader.tsx; src/lib/ads-config.ts | Honor protected route and consent before network; ignore pending callbacks across SPA transitions | Proposed src/test/021-ads-route-boundary.test.tsx; npx vitest run src/test/021-ads-route-boundary.test.tsx | security-review; webapp-testing |
| 2.3 | Preserve meaningful headings | src/routes/_tabs.index.tsx; src/routes/compete.tsx; src/routes/membership.tsx | Recheck actual route ownership before editing; change only reproduced duplicate-h1 boundary | Proposed src/test/021-public-headings.test.tsx; npx vitest run src/test/021-public-headings.test.tsx | accessibility; react-testing |
- If compete/membership actual files differ, identify registered paths before implementation; do not create substitute route files.
- AdSense label policy applies to Google placements; do not blindly treat an Adsterra diagnostic label as proof of Google compliance.
- Worship route normalization must include localized forms and prayer overlays; PRD 12 owns strict zero analytics as well as ads.
- Data/migration: none; authorization helper is consumed from canonical admin boundary, not a new role hierarchy.
- Exit: blocked/error/timeout/no-fill/disabled/offline all yield zero public frame and measured zero wrapper height; no ad request on Deen/chats/checkout.
- Rollback: disable affected ad integration globally rather than reintroduce a public error frame.
- Risk: hiding child content while parent margins remain fails collapse; measure bounding rectangles and parent spacing.
### Phase P3 — Editorial, metadata and navigation follow-on
- Goal: complete truthful discovery content and continuity; FRs HOME-FR-09..12/14/15; Release next 025-discovery-content-seo.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 3.1 | Verify public head graph | src/lib/seo-public.functions.ts; src/lib/seo-i18n.ts; src/routes/$locale.$sportCity.tsx; src/routes/__root.tsx | Emit only real canonicals/reciprocal alternates, accurate JSON-LD and raster OG | Proposed src/test/025-public-head-graph.test.ts; npx vitest run src/test/025-public-head-graph.test.ts | seo; testing-api-tester |
| 3.2 | Distinguish missing versus unavailable article | src/routes/blog.$slug.tsx; src/routes/blog.index.tsx; src/lib/admin-articles.functions.ts | Preserve static/CMS distinction, no false 404 on outage, no synthetic current publish date | Proposed src/test/025-editorial-truth.test.tsx; npx vitest run src/test/025-editorial-truth.test.tsx | better-writing; react-testing |
| 3.3 | Preserve intent after return | src/routes/discover.tsx; src/routes/_tabs.sessions.tsx; src/components/layout/BottomNav.tsx | Content-ID anchor and fresh-route URL filter tests; ≤5 primary mobile tabs with reachable overflow | Proposed src/test/025-discovery-navigation.test.tsx; npx vitest run src/test/025-discovery-navigation.test.tsx | design-ux-architect; accessibility |
| 3.4 | Audit public claims and editorial run | src/components/seo/SportLanding.tsx; src/components/seo/PublicCityPage.tsx; src/routes/sports-malaysia.tsx; src/routes/about.tsx; src/routes/contact.tsx | Inventory claims and sources; owner-approved engine creates draft only before editorial approval | Proposed src/test/025-public-claims.test.ts; npx vitest run src/test/025-public-claims.test.ts | seo; better-writing; testing-reality-checker |
- Data/migration: content-only updates remain audited and owner-authorized for publication; no production deletion or bulk generated pages.
- Exit: every H01–H15 route family has real inventory/content references, clear states, source-reviewed claims and no false “official” clubs.
- Rollback: unpublish only specifically approved inaccurate new content through existing authority, never delete ordered catalogue records.
- Risk: number of routes is not evidence of substantive content or international operations.
### Phase P4 — Matched-build acceptance
- Goal: prove consumer-visible behavior; FRs HOME-FR-01..10/13/15/16; Release 021 verification.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 4.1 | Capture public acceptance lane | Proposed e2e/021-public-trust.spec.ts; proposed specs/021-trust-admin-mcp-closure/evidence/public-trust.md | Pair snapshot IDs, raw HTML/head, browser state, route and network artifacts | Proposed src/test/021-public-acceptance-manifest.test.ts; npx vitest run src/test/021-public-acceptance-manifest.test.ts | e2e-testing; browser-qa; testing-evidence-collector |
- Exit: 10 same-snapshot comparisons match, no public QA/ad failure artifacts, 375px/desktop/RTL states measured on owner-published build.
- Rollback: owner republish only; retain failed evidence and explicit unresolved rows instead of replacing them with a broad PASS.
- Risk: crossing expiry is not itself a defect; comparison must disclose asOf/snapshot and intervening fixture writes.

## 3. Dependency graph (which phases/areas block which; mermaid allowed)
- P0 → P1 → P2 → P4; P3 is a future release and does not block contained trust corrections.
- PIP 01 P1 → translated acceptance; PRD 03 radius work → HOME-FR-07 closure.
- Catalogue data/readiness authority → HOME-FR-06 across Home, store, direct PDP, search, sitemap and structured data.
- PRD 12 privacy policy → pre-loader route exclusion; PRD 11 private chats share ad exclusion but not Deen telemetry exceptions.
- Owner Publish and matching deployment identity → any live VERIFIED claim.

## 4. Verification plan (unit → contract → live Phase D lane; which QA account: QA_ADMIN/QA_ADMIN2/QA_PLUS/QA_FREE/QA_FREE2/QA_FREE3; Pro = BLOCKED)
- Unit: exact predicate truth table includes public scheduled/live, cancelled/completed/draft, private/invite-only, null start and UTC offset equality.
- Contract: both real server handlers share snapshot identity, not two mocks returning the same constant; aggregate not truncated by list cap.
- Cache: one shared asOf; near-expiry two-isolate control; failed refresh cannot fabricate a fresh timestamp over stale value.
- Browser: guest /,/play,/discover, representative sport/city/market/blog routes, direct unknown ID and public QA product guesses.
- Viewports: 375x812 and ≥1024px; en plus ar/ur first HTML/hydration, all seven locales strings, light/dark, keyboard and 200% zoom.
- Ads: inspect DOM and bounding boxes plus blocked-network conditions; navigate filled public page → Deen/private chat and ensure no new ad requests or carry-over DOM.
- SEO: GET responses, not curl -I only; canonical/hreflang resolves and JSON-LD matches visible facts; no user worship fields anywhere.
- QA_ADMIN/QA_ADMIN2 optional staff diagnostics, QA_FREE/QA_FREE2/QA_FREE3 for guest→signed-in continuity, QA_PLUS for current entitlement presentation; Pro BLOCKED.
- No signed-in mutation, article generation/publication, cleanup or purchase without explicit owner authorization.
- Run tests serially, one file per npx vitest run command, record actual skips/failures; use node_modules/.bin/tsc --noEmit.
- Never npm run typecheck/build or vite build locally; lifecycle scripts rewrite public/version.json.
- Stage only explicit authorized paths; never src/routeTree.gen.ts or public/version.json. No staging occurs in this authoring task.

## 5. Owner gates & decisions needed before each phase
- P0: player count definition; exact session predicate already resolved, do not reopen it through implementation convenience.
- P1: catalogue owner authorizes data cleanup/migration apply if needed; sessions owner supplies radius fixtures.
- P2: ad provider retention decision may be deferred; failure collapse and worship/private exclusion are mandatory regardless.
- P3: content editor/admin session, publication approval and inventory thresholds for indexing; do not fabricate quantitative thresholds as owner decisions.
- P4: owner Publish and build identity plus approved read-only/signed-in QA sessions.
- Forward-only migrations are idempotent with lock_timeout ≤8s; owner applies after dry run. Publish remains owner-only.

## 6. Effort & sequencing (S/M/L per work item; RICE for v2 items)
- 0.1 S, 0.2 M; 1.1 L, 1.2 M, 1.3 M, 1.4 M, 1.5 M; 2.1 M, 2.2 L, 2.3 S; 3.1 L, 3.2 M, 3.3 L, 3.4 L; 4.1 M.
- Prioritize shared correctness and safe omission over elaborate social proof, AI recommendations or additional landing pages.
- RICE next SEO/content: Reach UNVERIFIED, Impact medium hypothesis, Confidence source-supported/usage-unmeasured, Effort L; no invented numeric score.
- RICE next navigation continuity: Reach UNVERIFIED, Impact medium, Confidence explicit ledger request, Effort L; validate on real return journeys.
- Planned skill references are recommendations only; no invocation or production verification is claimed by listing them.
- Report DID/EVIDENCE/NOT DONE/NEXT separately for source, DB, deployed build, browser, ads-provider and editorial publication evidence.

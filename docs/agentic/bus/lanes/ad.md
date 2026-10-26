<!-- source: phase-e/ad (2026-10-23_18:08) -->
claimed_by: none
heartbeat: -
# Lane AD: status (only this lane writes here)

status: in progress (9 of 10 closed)
tasks: 9/10 (T100, T101, T102, T103, T104, T105, T106, T107, T108)
last_commit: 2dec55c1a
focused_tests: T103 checkpoint — 022-ad-robots 5/5, 022-ad-review-mode 4/4, 022-ad-trust-pages 9/9, 022-ad-city-summary 5/5, 022-ad-city-data 4/4; TypeScript EXIT=0 at T103 checkpoint. T104 committed `198861156` — 022-ad-product-article 7/7, 022-ad-public-article-metadata 2/2, pending-migrations-safety 8/8, incremental TypeScript EXIT=0, `git diff --cached --check` clean. T105 committed `e53e57a6d` — 022-ad-publish-cron 3/3, 022-ad-product-article 7/7, 022-ad-public-article-metadata 2/2, pending-migrations-safety 8/8 (20/20 total); incremental TypeScript EXIT=0; `git diff --check` clean. T102 author test 2/2 (initial slug-not-found red, then green); `tsc --noEmit --pretty false` EXIT=0. T109 correction commit `2dec55c1a` — combined AD AEO/data/QA focused suite EXIT=0, 64/64 (three explicit expected failures remain as RV-owned route contracts); final-diff `node .\node_modules\typescript\bin\tsc --noEmit --pretty false` EXIT=0, no diagnostics. Founder bio remains visibly `[OWNER REVIEW]` because `docs/content/owner-notes.md` supplies no founder-profile facts. No production/runtime proof; cron runtime remains UNVERIFIED.

## Closed

| Task | What changed | Commit |
|---|---|---|
| T100 | Mediapartners-Google now has its own group (it fell into the wildcard block, so AdSense could not verify a page for review); the four QA/SEO report JSON files are disallowed in **every** group — robots groups do not inherit. | `737022d8e` |
| T101 | Added public cookie, disclaimer, editorial policy and indexable FAQ pages using existing privacy/terms claims; linked the pages in the footer and sitemap. Any new editorial standards remain marked `[OWNER REVIEW]`. | `c9db3e53b` |
| T102 | Added `/authors/yusuf-kilany` with an honest visible `[OWNER REVIEW]` pending-bio state because `docs/content/owner-notes.md` has no founder profile notes; its Person uses `buildFounderPersonNode()`. Public articles link to the editorial policy. | `207c0150e` |
| T103 | City/sport pages now use real server-backed session counts, currency-separated fee ranges, and the next three sessions; missing/invalid currency yields no fee range rather than an assumed denomination. Empty pages are noindex and unsupported template claims are removed. The remaining `currency ?? "MYR"` mapping fallback is unreachable under the checked-in `sessions.currency text NOT NULL DEFAULT 'MYR'` migration and generated non-null type; deployed schema remains unverified until Phase C. | `fb2168b5a` |
| T104 | Unenriched auto product articles receive `noindex,follow`; public article DTOs expose only the derived indexability flag, never raw metadata. An atomic `BEFORE DELETE` trigger drafts linked JSON-boolean auto articles only during an actual product delete; PGlite covers successful deletion, RPC refusal, rollback, role denial and restrictive FK refusal. | `198861156` |
| T105 | The assigned forward-only migration re-registers the existing five-minute publish job on `https://ilwirsports.app/api/public/hooks/publish-scheduled`, removes prior jobs by name or target, and reads `cron_secret` from Vault. Local source tests and TypeScript pass; production cron state is not queried or applied. | `e53e57a6d` |
| T106 | `ADS_REVIEW_MODE` / `VITE_ADS_REVIEW_MODE` + `adsenseLoaderAllowed()`: the loader can be present site-wide while every unit stays off, so a reader never sees an empty ad box. `adsAllowedOnRoute` is unchanged when ads are genuinely on. | `737022d8e` |
| T107 | `docs/content/RUN_ARTICLE_ENGINE.md` — one-line prompt, the 2-day 20:00 MYT schedule, pause via `cadence: paused`, the gate table. States that publish needs T058. | `737022d8e` |
| T108 | Scoped convergence audit recorded below. Both actionable code findings were already within T109; no duplicate task was appended. This closes the audit task only, not the AD lane. | `fa938c42a` |

## T108 scoped convergence audit

Read the 022 spec requirements for US5 / FR-050–058, the AD ownership and hand-off entries in the plan, T100–T109 in `tasks.md`, this lane report, and the current AD diff/callers. The convergence prerequisite script selected `specs/020-release-journey-closure` and omitted `spec.md`/`plan.md`; the authoritative Phase State selected 022, so the assessment used this lane's explicit 022 artifacts. `.specify/extensions.yml` is absent. No other lane report contains a request addressed to AD. No spec or plan edits were made and no new task was appended because both findings trace to the existing T109 scope; coordinator review confirmed that disposition.

| Finding | Gap and source | Evidence before correction | Resolution and evidence |
|---|---|---|---|
| F1 — HIGH, contradicts factual-content rule | T109 / FR-058 sport and city hub content | `src/lib/sport-hub-content.ts` generated claims about verified hosts and venues, identity checks, held payments/refunds, physical venue inspections, attendance/reputation effects and player eligibility, predictable host income, sport-specific formats/gear, and usual session schedules. These facts were not present in the loader payload. `src/routes/sports.$sport.tsx` also described “verified hosts.” | Consolidated T109 commit `2dec55c1a` removes those claims and builds summaries/counts/listings from loader rows; the sport route reports only current payload-backed counts. The updated QA gate checks visible source-row values, local links, and FAQ/schema parity. Red-first tests failed on unsupported copy and the old sport-route claim; final combined suite passed 64/64 including the expected RV controls. |
| F2 — HIGH, partial | T109 / FR-058 factual hub and indexable inventory reads | `getSportHub`, `getSportCityHub`, and `listSportHubCoverage` destructured `.data` while ignoring Supabase `.error`, converting a failed `sports`, `sessions`, `clubs`, or `articles` read into null/empty results. Callers are `sports.$sport.tsx`, `sports.$sport.$city.tsx`, `sitemap-sports[.]xml.ts`, and `llms[.]txt.ts`. | The same commit checks each result and fails closed with a sanitized public error. `022-ad-aeo-data.test.ts` covers each partial query failure, failed sport lookup, and a successful-empty control. Its pre-fix red run showed nine partial-query failures while the empty control passed. |

Red-first evidence before correction: `vitest run src/test/022-ad-aeo.test.ts -t 'unsupported service claims|actual sessions, venues'` EXIT=1 (the unsupported-copy negative failed and the payload-name positive passed); the sport-route summary assertion EXIT=1 (1 failed, 11 skipped); `vitest run src/test/022-ad-aeo-data.test.ts` EXIT=1 (9 partial-query cases failed and the successful-empty control passed). The QA gate's old 800-word / five-FAQ / five-link floors also rejected factual minimal copy: temporary `sport-hub-qa-baseline-red.test.ts` EXIT=1, 38 failed / 2 passed; that temporary test was removed and generated reports were restored. The authorized narrow exception for `src/test/sport-hub-qa.test.ts` replaced those volume floors with substantive checks for answer-first payload counts, visible payload rows, unsupported-copy absence, valid local links, and matching FAQ schema.

Caller map: sport hub route → `getSportHub` → `buildSportHubContent`; dynamic city hub route → `getSportCityHub` → `buildSportCityHubContent`; sitemap and `/llms.txt` → `listSportHubCoverage`. Localized and static city routes render through `PublicCityPage` and retain their own route-local answer/FAQ contract. Coordinator explicitly assigned `src/lib/sports-hub.functions.ts` to AD for the narrow read-error invariant, authorized `src/routes/sports.$sport.tsx` for unsupported copy, and authorized the QA-gate test exception. The separate RV-owned `src/routes/blog.$slug.tsx` remains untouched. No HowTo schema was added because the scoped route/lib/component search found no ordered visible steps; `022-ad-aeo.test.ts` pins HowTo absence.

T109's final focused command was `.\node_modules\.bin\vitest.cmd run src/test/022-ad-aeo.test.ts src/test/022-ad-aeo-data.test.ts src/test/sport-hub-qa.test.ts` — EXIT=0, 64/64. The three `it.fails` assertions in `022-ad-aeo.test.ts` remain explicit unresolved RV acceptance requests; they are not claimed as verified. Final-diff `node .\node_modules\typescript\bin\tsc --noEmit --pretty false` EXIT=0, no diagnostics. No deployed/runtime proof was run.

## NOT DONE

| Task | Why |
|---|---|
| T109 AEO/GEO | AD-owned guide/hub summaries, factual hub FAQ parity, Organization names/`sameAs`, and future/public/non-QA `/llms.txt` inventory are implemented. The AD focused suite is 64/64 and final-diff TypeScript exited 0. Three explicit expected-failure controls pin the unresolved RV-owned dynamic blog route requirements: answer-first excerpt, complete visible FAQ pairs mirrored to FAQPage, and no FAQPage without a complete visible pair. T109 remains open until RV resolves these contracts. |

## REQUESTS to other lanes

- **REQUEST to lane MCP** — T058 `store_create_article` is the publish half of T107. Until it ships the
  engine drafts and a human publishes.
- **REQUEST to lane RV** — Please implement the T109 acceptance work in RV-owned
  `src/routes/blog.$slug.tsx`: add an answer-first summary for the public article excerpt and render each complete FAQ pair visibly, using the same filtered pairs for `FAQPage` JSON-LD. Omit incomplete/empty pairs and emit no FAQPage when no visible pairs remain. The test contract is in `src/test/022-ad-aeo.test.ts`. AD has removed its uncommitted route hunk after confirming RV ownership; T109 remains open until the request is resolved.
- T101's additional editorial standards remain visibly `[OWNER REVIEW]` until owner wording exists; this is a recorded owner-review state, not an open AD implementation request.

## REQUESTS received (done?)

- Coordinator assignment accepted: `src/lib/sports-hub.functions.ts` is AD-owned for T109's narrow partial-read failure behavior. `src/routes/sports.$sport.tsx` and `src/test/sport-hub-qa.test.ts` are the documented narrow T109 exceptions; no unrelated files were touched.

## TIER PERK IDEAS (owner approves in Phase C)

- TIER PERK IDEA: ads are never a perk. The defensible hook is **ad-free reading for members** — Elite/Pro
  see no unit on articles, Free/Plus do (and review mode overrides everything). Proposal only, nothing built.
- TIER PERK IDEA: a future member benefit could collect and save public sport guides and city hubs for quick return; keep public guide and hub content open to everyone. Proposal only; no tier access or perk is implemented.

## Blockers

- T104 and T105 are source-ready and locally tested. Neither migration was applied; production cron state, deployed runtime, and browser behavior remain unverified.

## T108 audit close-out

DID: Completed T108's scoped convergence audit and committed the AD T109 factual-copy/read-error correction as `2dec55c1a`; checked T108 only.
EVIDENCE: Combined focused AD suite EXIT=0, 64/64; final-diff TypeScript EXIT=0 with no diagnostics; `git diff --check` clean. Findings F1/F2 and exact callers are recorded above.
FAILED: None in the AD-owned final test or typecheck gates. Three RV-route contracts remain explicit expected failures and are not claimed as verified.
BLOCKED: RV-owned `src/routes/blog.$slug.tsx` must satisfy the recorded answer-first excerpt and visible FAQ/schema parity request.
NOT DONE: T109 closure, post-RV focused tests/TSC, production/runtime/browser proof, and production cron query/apply.
NEXT: RV resolves the route request; then rerun T109's focused suite and TypeScript before closing the lane.
## SKILLS TABLE

| Skill | Invoked how | What it changed |
|---|---|---|
| `fable-5.1-intelligence-superpowers` | Read `C:\Users\joo\.claude\skills\fable-5.1-intelligence-superpowers\SKILL.md` | Kept this checkpoint source-first, scoped, and evidence-bound. |
| `speckit-converge` | Read `C:\Users\joo\.claude\skills\speckit-converge\SKILL.md` | Structured T108's requirement/diff assessment and confirmed the two findings stay under existing T109; no duplicate task was appended. |

self-score: 8/10

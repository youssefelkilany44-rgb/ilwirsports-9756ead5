# Lane AD: status (only this lane writes here)

status: in progress (8 of 10 closed)
tasks: 8/10 (T100, T101, T102, T103, T104, T105, T106, T107)
last_commit: 61ca11b11
focused_tests: T103 checkpoint — 022-ad-robots 5/5, 022-ad-review-mode 4/4, 022-ad-trust-pages 9/9, 022-ad-city-summary 5/5, 022-ad-city-data 4/4; TypeScript EXIT=0 at T103 checkpoint. T104 committed `198861156` — 022-ad-product-article 7/7, 022-ad-public-article-metadata 2/2, pending-migrations-safety 8/8, incremental TypeScript EXIT=0, `git diff --cached --check` clean. T105 committed `e53e57a6d` — 022-ad-publish-cron 3/3, 022-ad-product-article 7/7, 022-ad-public-article-metadata 2/2, pending-migrations-safety 8/8 (20/20 total); incremental TypeScript EXIT=0; `git diff --check` clean. T102 author test 2/2 (initial slug-not-found red, then green); `tsc --noEmit --pretty false` EXIT=0. Founder bio remains visibly `[OWNER REVIEW]` because `docs/content/owner-notes.md` supplies no founder-profile facts. T109 red-first control proved `/llms.txt` exposed `/session/futsal-yesterday` (focused suite 5/6 before the indexability fix); final `.\node_modules\.bin\vitest.cmd run src/test/022-ad-aeo.test.ts` EXIT=0, 9/9 including three explicit `it.fails` for unresolved RV-owned dynamic blog route contracts (visible answer-first excerpt, complete visible FAQ/schema parity, and no FAQPage without complete visible pairs). Final-diff `node .\node_modules\typescript\bin\tsc --noEmit --pretty false` EXIT=0, no diagnostics. T109 remains open on the RV handoff; no production/runtime proof. Cron runtime state remains UNVERIFIED; no production query/apply.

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

## NOT DONE

| Task | Why |
|---|---|
| T109 AEO/GEO | AD-owned guide/hub summaries, factual hub FAQ parity, Organization names/`sameAs`, and dynamic `/llms.txt` inventory are implemented. The focused suite is 9/9 and the final-diff TypeScript run exited 0. Three explicit expected-failure tests pin the RV-owned dynamic blog route requirements: answer-first excerpt, only complete visible FAQ pairs mirrored to FAQPage, and no FAQPage when no complete pair remains. T109 stays open until RV resolves this acceptance request. |
| T108 lane self-audit | Not started; T109 still has an unresolved RV-owned acceptance request, so no convergence claim is made. |

## REQUESTS to other lanes

- **REQUEST to lane MCP** — T058 `store_create_article` is the publish half of T107. Until it ships the
  engine drafts and a human publishes.
- **REQUEST to lane RV** — Please implement the T109 acceptance work in RV-owned
  `src/routes/blog.$slug.tsx`: add an answer-first summary for the public article excerpt and render each complete FAQ pair visibly, using the same filtered pairs for `FAQPage` JSON-LD. Omit incomplete/empty pairs and emit no FAQPage when no visible pairs remain. The test contract is in `src/test/022-ad-aeo.test.ts`. AD has removed its uncommitted route hunk after confirming RV ownership; T109 remains open until the request is resolved.
- T101's additional editorial standards remain visibly `[OWNER REVIEW]` until owner wording exists; this is a recorded owner-review state, not an open AD implementation request.

## REQUESTS received (done?)

- none

## TIER PERK IDEAS (owner approves in Phase C)

- TIER PERK IDEA: ads are never a perk. The defensible hook is **ad-free reading for members** — Elite/Pro
  see no unit on articles, Free/Plus do (and review mode overrides everything). Proposal only, nothing built.
- TIER PERK IDEA: a future member benefit could collect and save public sport guides and city hubs for quick return; keep public guide and hub content open to everyone. Proposal only; no tier access or perk is implemented.

## Blockers

- T104 and T105 are source-ready and locally tested. Neither migration was applied; production cron state, deployed runtime, and browser behavior remain unverified.

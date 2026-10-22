# Lane AD: status (only this lane writes here)

status: in progress (7 of 10 closed)
tasks: 7/10 (T100, T101, T103, T104, T105, T106, T107)
last_commit: e53e57a6d
focused_tests: T103 checkpoint — 022-ad-robots 5/5, 022-ad-review-mode 4/4, 022-ad-trust-pages 9/9, 022-ad-city-summary 5/5, 022-ad-city-data 4/4; TypeScript EXIT=0 at T103 checkpoint. T104 committed `198861156` — 022-ad-product-article 7/7, 022-ad-public-article-metadata 2/2, pending-migrations-safety 8/8, incremental TypeScript EXIT=0, `git diff --cached --check` clean. T105 committed `e53e57a6d` — 022-ad-publish-cron 3/3, 022-ad-product-article 7/7, 022-ad-public-article-metadata 2/2, pending-migrations-safety 8/8 (20/20 total); incremental TypeScript EXIT=0; `git diff --check` clean. Cron runtime state remains UNVERIFIED; no production query/apply.

## Closed

| Task | What changed | Commit |
|---|---|---|
| T100 | Mediapartners-Google now has its own group (it fell into the wildcard block, so AdSense could not verify a page for review); the four QA/SEO report JSON files are disallowed in **every** group — robots groups do not inherit. | `737022d8e` |
| T101 | Added public cookie, disclaimer, editorial policy and indexable FAQ pages using existing privacy/terms claims; linked the pages in the footer and sitemap. Any new editorial standards remain marked `[OWNER REVIEW]`. | `c9db3e53b` |
| T103 | City/sport pages now use real server-backed session counts, currency-separated fee ranges, and the next three sessions; missing/invalid currency yields no fee range rather than an assumed denomination. Empty pages are noindex and unsupported template claims are removed. The remaining `currency ?? "MYR"` mapping fallback is unreachable under the checked-in `sessions.currency text NOT NULL DEFAULT 'MYR'` migration and generated non-null type; deployed schema remains unverified until Phase C. | `fb2168b5a` |
| T104 | Unenriched auto product articles receive `noindex,follow`; public article DTOs expose only the derived indexability flag, never raw metadata. An atomic `BEFORE DELETE` trigger drafts linked JSON-boolean auto articles only during an actual product delete; PGlite covers successful deletion, RPC refusal, rollback, role denial and restrictive FK refusal. | `198861156` |
| T105 | The assigned forward-only migration re-registers the existing five-minute publish job on `https://ilwirsports.app/api/public/hooks/publish-scheduled`, removes prior jobs by name or target, and reads `cron_secret` from Vault. Local source tests and TypeScript pass; production cron state is not queried or applied. | `e53e57a6d` |
| T106 | `ADS_REVIEW_MODE` / `VITE_ADS_REVIEW_MODE` + `adsenseLoaderAllowed()`: the loader can be present site-wide while every unit stays off, so a reader never sees an empty ad box. `adsAllowedOnRoute` is unchanged when ads are genuinely on. | `737022d8e` |
| T107 | `docs/content/RUN_ARTICLE_ENGINE.md` — one-line prompt, the 2-day 20:00 MYT schedule, pause via `cadence: paused`, the gate table. States that publish needs T058. | `737022d8e` |

## NOT DONE

| Task | Why |
|---|---|
| T102 founder author page | `blog.$slug.tsx` has an editorial-policy link and focused test 1/1 in separate uncommitted T102-only changes. A real founder bio is absent from `docs/content/owner-notes.md`; no author identity or bio is invented. |
| T109 AEO/GEO | Read-only audit found real gaps: `/llms.txt` omits hubs/sessions and sport-hub FAQ/content includes unsupported price, verification, refund and venue claims. Implementation/testing is not started; only existing public future non-QA source rows and indexable hubs may be listed. |
| T108 lane self-audit | Not started; wait until bounded AD implementation tasks and handoffs are resolved. |

## REQUESTS to other lanes

- **REQUEST to lane MCP** — T058 `store_create_article` is the publish half of T107. Until it ships the
  engine drafts and a human publishes.
- **REQUEST to the owner** — provide the real founder name and bio for T102. T101's additional editorial
  standards remain visibly `[OWNER REVIEW]` until owner wording exists.

## REQUESTS received (done?)

- none

## TIER PERK IDEAS (owner approves in Phase C)

- TIER PERK IDEA: ads are never a perk. The defensible hook is **ad-free reading for members** — Elite/Pro
  see no unit on articles, Free/Plus do (and review mode overrides everything). Proposal only, nothing built.

## Blockers

- T102 needs owner-authored founder identity and bio. The editorial-policy link and its focused test remain separate uncommitted T102-only changes; no author identity or bio is invented.
- T104 and T105 are source-ready and locally tested. Neither migration was applied; production cron state, deployed runtime, and browser behavior remain unverified.

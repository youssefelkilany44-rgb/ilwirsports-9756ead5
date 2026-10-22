# Lane AD: status (only this lane writes here)

status: in progress (5 of 10 closed)
tasks: 5/10 (T100, T101, T103, T106, T107)
last_commit: fb2168b5a
focused_tests: PASS — 022-ad-robots 5/5, 022-ad-review-mode 4/4, 022-ad-trust-pages 9/9, 022-ad-city-summary 5/5, 022-ad-city-data 4/4; TypeScript 0; `git diff --check` clean.

## Closed

| Task | What changed | Commit |
|---|---|---|
| T100 | Mediapartners-Google now has its own group (it fell into the wildcard block, so AdSense could not verify a page for review); the four QA/SEO report JSON files are disallowed in **every** group — robots groups do not inherit. | `737022d8e` |
| T101 | Added public cookie, disclaimer, editorial policy and indexable FAQ pages using existing privacy/terms claims; linked the pages in the footer and sitemap. Any new editorial standards remain marked `[OWNER REVIEW]`. | `c9db3e53b` |
| T103 | City/sport pages now use real server-backed session counts, currency-separated fee ranges, and the next three sessions; missing/invalid currency yields no fee range rather than an assumed denomination. Empty pages are noindex and unsupported template claims are removed. | `fb2168b5a` |
| T106 | `ADS_REVIEW_MODE` / `VITE_ADS_REVIEW_MODE` + `adsenseLoaderAllowed()`: the loader can be present site-wide while every unit stays off, so a reader never sees an empty ad box. `adsAllowedOnRoute` is unchanged when ads are genuinely on. | `737022d8e` |
| T107 | `docs/content/RUN_ARTICLE_ENGINE.md` — one-line prompt, the 2-day 20:00 MYT schedule, pause via `cadence: paused`, the gate table. States that publish needs T058. | `737022d8e` |

## NOT DONE

| Task | Why |
|---|---|
| T102 founder author page | `blog.$slug.tsx` now links to Editorial policy (focused test 1/1). A real founder bio is absent from `docs/content/owner-notes.md`; no author identity or bio is invented. |
| T104 template product articles noindex + unpublish on delete | Touches `publish-effects.server.ts` (shared with lane S's publish path). Not reached. |
| T105 publish cron host | Needs the current `cron.job` command text to prove no `lovable.app` host remains; that is a live-DB read, not a source grep. |
| T109 AEO/GEO | Answer-first blocks + FAQPage/HowTo only where content is real — content work that depends on T101/T102 existing. |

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

- T102 needs owner-authored founder identity and bio. No production/runtime proof is claimed.

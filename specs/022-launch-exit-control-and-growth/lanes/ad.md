# Lane AD: status (only this lane writes here)

status: in progress (4 of 10 closed)
tasks: 4/10 (T100, T101, T106, T107)
last_commit: 737022d8e
focused_tests: PASS — 022-ad-robots 5/5, 022-ad-review-mode 4/4.

## Closed

| Task | What changed | Commit |
|---|---|---|
| T101 | `/cookies`, `/disclaimer`, `/editorial-policy` in the `/privacy` layout. Both restating pages defer to the document that governs (Privacy Policy / Terms) and reproduce its load-bearing wording rather than paraphrasing it; every new claim is marked `[OWNER REVIEW]` (cookie names, ad tracking, physical risk, host responsibility, accuracy warranty, correction SLA, editorial firewall). Footer links added in `__root.tsx`, three sitemap entries added, `/faq` no longer `noindex` and its canonical points at the `/settings/support/faq` destination. | `0daa5a550` |
| T100 | Mediapartners-Google now has its own group (it fell into the wildcard block, so AdSense could not verify a page for review); the four QA/SEO report JSON files are disallowed in **every** group — robots groups do not inherit. | `737022d8e` |
| T106 | `ADS_REVIEW_MODE` / `VITE_ADS_REVIEW_MODE` + `adsenseLoaderAllowed()`: the loader can be present site-wide while every unit stays off, so a reader never sees an empty ad box. `adsAllowedOnRoute` is unchanged when ads are genuinely on. | `737022d8e` |
| T107 | `docs/content/RUN_ARTICLE_ENGINE.md` — one-line prompt, the 2-day 20:00 MYT schedule, pause via `cadence: paused`, the gate table. States that publish needs T058. | `737022d8e` |

## NOT DONE

| Task | Why |
|---|---|
| T101 `/cookies`, `/disclaimer`, `/editorial-policy` | Legal copy must restate what `/privacy` and `/terms` already say. Writing three policy pages from memory would invent claims the owner has not made — the task itself says to mark anything new `[OWNER REVIEW]`. Needs the owner's wording. |
| T102 founder author page | Needs a real bio from `docs/content/owner-notes.md`. Inventing a founder biography is the one thing AGENTS.md forbids outright. |
| T103 data-driven city pages | Replacing the hard-coded "RM10–RM30" with a server read changes every static city route; the price band has to come from live session rows and be noindexed when empty. Medium change, not reached. |
| T104 template product articles noindex + unpublish on delete | Touches `publish-effects.server.ts` (shared with lane S's publish path). Not reached. |
| T105 publish cron host | Needs the current `cron.job` command text to prove no `lovable.app` host remains; that is a live-DB read, not a source grep. |
| T109 AEO/GEO | Answer-first blocks + FAQPage/HowTo only where content is real — content work that depends on T101/T102 existing. |

## REQUESTS to other lanes

- **REQUEST to lane MCP** — T058 `store_create_article` is the publish half of T107. Until it ships the
  engine drafts and a human publishes.
- **REQUEST to the owner** — the `[OWNER REVIEW]` wording for T101/T102 (three policy pages + a founder
  bio). No agent should write these.

## REQUESTS received (done?)

- none

## TIER PERK IDEAS (owner approves in Phase C)

- TIER PERK IDEA: ads are never a perk. The defensible hook is **ad-free reading for members** — Elite/Pro
  see no unit on articles, Free/Plus do (and review mode overrides everything). Proposal only, nothing built.

## Blockers

- T101/T102 need owner copy. `git fetch` unavailable in this shell → base SHA UNVERIFIED.

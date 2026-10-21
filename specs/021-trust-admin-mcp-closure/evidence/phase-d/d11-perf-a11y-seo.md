# D11 — Performance, accessibility, SEO (spec 021, Phase D)

Date: 2026-10-20. Live `https://ilwirsports.app`, deployed build `556481d6`. Lighthouse
(a11y / best-practices / SEO / agentic-browsing) plus a Chrome performance trace for Core Web
Vitals. Budgets from the D11 spec: **LCP < 2.5 s, CLS < 0.1, INP < 200 ms**, axe
**0 serious/critical**.

Tooling: `chrome-devtools` MCP (`lighthouse_audit`, `performance_start_trace`) — no new dependency
added to the repo.

---

## 1. Score matrix

| Page | Device | A11y | Best practices | SEO | Agentic | CLS |
| --- | --- | --- | --- | --- | --- | --- |
| `/` | desktop | **98** | 100 | 100 | 100 | 0.01 |
| `/store` | mobile | 100 | 100 | 100 | 100 | 0.04 |
| `/product/ilwir-obsidian-energy` | mobile | 100 | 100 | 100 | 100 | 0.048 |
| `/sessions` | mobile | **96** | 100 | 100 | **64** | 0.095 |
| `/leagues` | mobile | 100 | 100 | 100 | 85 | **0.222** |
| `/sessions/<id>` | mobile | **93** | **96** | **69** | **67** | — |

Core Web Vitals on `/` (Chrome trace, cold reload, no throttling):

```
LCP 2666 ms   (budget 2500)  — TTFB 230 · load delay 2364 · load 30 · render 42
CLS 0.01      (budget 0.1)
INP           not measured (no interaction in the trace)
```

## 2. Findings

**D11-F1 (P2) — `/leagues` CLS 0.222, more than double the 0.1 budget.**
Five league cards shift as their badge/stat rows resolve after the first paint. Fix: reserve the
card height (or render the skeleton with the final dimensions) before the data lands.

**D11-F2 (P2) — `/` LCP 2666 ms, over the 2.5 s budget.**
The breakdown is unambiguous: TTFB 230 ms and load 30 ms are fine; **load delay is 2364 ms** — the
LCP element's resource is not discovered until late (the trace's `LCPDiscovery` insight). Fix:
preload/mark the LCP image as high priority and stop lazy-loading it.

**D11-F3 (P2) — `/sessions`: `aria-required-children` (axe, serious).**
`div[data-testid="session-chips"][role="list"]` contains bare `span[aria-label]` children instead of
`role="listitem"`. Screen readers announce a list with no items, and it also drops the agentic score
to 64 (`agent-accessibility-tree`).

**D11-F4 (P2) — session page: map controls are unusable to assistive tech (a11y 93).**
- `aria-command-name`: the Leaflet marker `div[role="button"]` has no accessible name.
- `target-size`: mosque markers are 28×28 px with **4.2–12.8 px** of safe space (needs 24×24), and the
  OpenStreetMap attribution link is 130×12 px.
- `errors-in-console` (best-practices 96) on the same page.

**D11-F5 (P3) — `label-content-name-mismatch` (WCAG 2.5.3) is site-wide.**
Every page audited flags it: the visible text is not contained in the accessible name.
Examples: the region chip shows "🇺🇸 US" but is labelled "Ecosystem region: United States (…)", the
"DISCOVER ILWIR" link is labelled "Discover trending sports, cities, sessions and clubs", each stat
tile shows "114 ACTIVE CLUBS" but is labelled "114 Active clubs — guide: active brotherhoods", and the
session CTA shows "JOIN" but is labelled "View and join FUTSAL 5v5 @ RSX". The labels are *better*
than the visible text, but WCAG requires the visible string to be included. Fix: start each
`aria-label` with the visible text ("US — Ecosystem region…", "JOIN — View and join…").

**D11-F6 (P3) — `/` heading order.**
An `h3` ("Flex League · Team League · Tournaments") follows an `h1` with no `h2` between them.

**D11-F7 (P2) — session page is `noindex,follow` (SEO 69).**
`<meta name="robots" content="noindex,follow">` on `/sessions/<id>`. Correct for a private session;
wrong for a public one. The session audited (`8e138526…`, "FUTSAL 5v5 @ RSX") is public in the
database, so either the page's visibility read disagrees with the row or the tag is unconditional.
Needs a decision: if public sessions should rank, the tag must be conditional.

**D11-F8 (P2) — 8 QA sessions are publicly indexable.**
`sitemap-sessions.xml` lists 13 URLs, 8 of them QA fixtures, all `visibility = public`:

```
/session/qa-v4-sessions-past-futsal-c2
/session/qa-v4-sessions-checkin-futsal-c1
/session/qa-v4-email-reminder-3h
/session/qa-v4-sessions-free-futsal-a
/session/qa-v4-sessions-free-futsal-b
/session/qa-sunday-futsal-brotherhood
/session/qa-v4-sessions-paid-futsal-d-fake-qr-attempt
/session/qa-v4-sessions-paid-futsal-d-fake-qr-attempt-2
```

All are past-dated (2026-10-08 → 2026-10-12) but still `status = scheduled`, and their titles carry
`[QA-V4-SESSIONS]` / `[QA]` prefixes. Google can index "\[QA-V4-SESSIONS] Paid Futsal D (fake QR
attempt)". The D11 requirement is explicit: *"Sitemap/llms.txt exclude QA fixtures and private
sessions"*. Owner action: cancel/archive those eight rows; the sitemap then clears itself.

**D11-F9 (P2) — deleting a published product leaves its generated article published.**
When the D3 probe product was published, the publish side effects created and published an article
(`qa-d3-lifecycle-probe`, `cb6bc333…`, published 14:19:29 — the same minute as the publish). Deleting
the product afterwards left the article `published` with `product_id = null`, and it appeared in
`sitemap-articles.xml` as `/blog/qa-d3-lifecycle-probe` until it was unpublished during this lane
(status now `draft`; sitemap empty; the URL returns 404). Fix: product deletion (or archive) should
unpublish or delete the article it generated.

## 3. What passed

- `/store` and the PDP are **100 / 100 / 100 / 100** on mobile with CLS 0.04 / 0.048.
- `/` is 100 on best-practices, SEO and agentic browsing, with CLS 0.01.
- `/leagues` is 100 on accessibility, best-practices and SEO (only CLS fails).
- Sitemaps: 8 child sitemaps, **zero** `qa-` hits in pages, clubs, blog, products, sports and venues
  (only sessions and, before the cleanup, articles).
- `llms.txt` has **zero** QA rows.
- No page exceeded the CLS budget except `/leagues`; no page had a broken accessibility tree except
  `/sessions` and the session page.

## 4. Honest limits

- **INP was not measured.** It needs real interaction; the traces were cold-load only. The `<200 ms`
  budget is therefore **unverified**, not passed.
- Lighthouse "agentic-browsing" is a new category and is reported as an observation, not a release
  gate.
- Mobile Lighthouse emulates a mid-tier phone with throttling; the `/` trace was run **without**
  throttling, so its LCP is the optimistic figure. Under throttling it would be worse, not better.
- `/leagues` CLS 0.222 was measured once; it should be re-measured after the fix on a cold cache.

## 5. Findings raised by this lane

| ID | Sev | Summary |
| --- | --- | --- |
| D11-F1 | P2 | `/leagues` CLS 0.222 (budget 0.1) |
| D11-F2 | P2 | `/` LCP 2666 ms (budget 2500); load delay 2364 ms |
| D11-F3 | P2 | `/sessions` `role="list"` with non-listitem children (axe serious) |
| D11-F4 | P2 | session page map markers unnamed + 4–13 px tap targets (a11y 93) |
| D11-F5 | P3 | `label-content-name-mismatch` on every audited page (WCAG 2.5.3) |
| D11-F6 | P3 | `/` heading order skips h2 |
| D11-F7 | P2 | public session page carries `noindex,follow` (SEO 69) |
| D11-F8 | P2 | 8 QA sessions public and in `sitemap-sessions.xml` |
| D11-F9 | P2 | deleting a published product leaves its generated article published and sitemapped |

## 6. Lane verdict

Two of the six audited pages are perfect on mobile, and nothing except `/leagues` breaks the CLS
budget. The two real blockers are **D11-F8** (QA sessions indexed by Google) and **D11-F9** (ghost
articles from deleted products) — both are data/lifecycle defects rather than styling. Performance on
`/` misses the LCP budget by 166 ms for a single, well-understood reason (late image discovery), and
INP remains unmeasured.

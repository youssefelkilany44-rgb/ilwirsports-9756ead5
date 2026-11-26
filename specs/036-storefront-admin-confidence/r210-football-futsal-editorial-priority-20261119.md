# Spec036 R210 — Football and Futsal Editorial Priority (19 November 2026 MYT)

## Owner request / context
Owner explicitly said "talk more about football and futsal and continue" Article Brain / SEO work. Do NOT repeat old releases or claim 100% completion. R209 source was merged at `51f2ebf8a73cb00f24b90ef49600efb2fab82e3b` but its public deployment `aa5141a3-3443-4ddd-ba42-91fad549d339` had not yet been independently verified on both domains at this checkpoint. Do not resubmit a deployment against old source.

## /speckit.specify — observed Google demand
Connected first-party GSC property `https://ilwirsports.app/`, finalized 28-day window Oct19–Nov15:
- `/futsal-kuala-lumpur`: **475 impressions, 10 clicks**, CTR 2.11%, avg position 7.7. Google URL Inspection: submitted/indexed.
- `/blog/best-futsal-courts-kuala-lumpur`: **233 impressions, 2 clicks**, CTR 0.86%, position 10. Google URL Inspection: submitted/indexed.
- Queries: `futsal near me` 139 impressions/1 click; `court futsal near me` 85/0; `futsal court near me` 67/1. These are primarily current venue/session discovery intent: improve existing live hubs, never spawn a thin article for every "near me" search.
- Football searches scarce in same GSC sample. `/en-my/football-kuala-lumpur` has **7 impressions, 1 click**; the page is indexed but currently shows no public upcoming sessions. No reason to manufacture sessions.
- Google inspections of existing guides: `first-social-futsal-match-preparation-malaysia`, `football-7v7-social-team-formation-guide` discovered/not indexed; `football-five-seven-eleven-a-side-choice` unknown. Indexing not guaranteed by an R210 topic preference.

## /speckit.clarify — actual source inventory and content gaps
There are already manually written guides for futsal substitution rotation, goalkeeper basics, first game, cost splitting, equipment and finding a session, as well as football 11v11 host checklist, boots and 5v5/7v7/11v11 comparisons. Existing owner `draft` records include a futsal captain pre-match brief and a separate full KL futsal guide. Never seize, rewrite, silently publish, unpublish or modify those.
The 18 finite `EDITORIAL_TOPICS` fallback suggestions include six football/futsal ideas. Four are already published/drafted, leaving **futsal venue questions before confirming** and **football captain matchday communication** as original intent candidates (subject to live dedupe/inventory). This PR **changes priority only**, not new content, headline stuffing, indexing or daily AI budget.
An eligible GSC **educational** query still wins before this fallback; GSC's raw search text remains untrusted and is NEVER inserted into prompt, slug or public metadata. All six sports remain eligible after focused ideas are exhausted.

## /speckit.plan — bounded engineering change
- In `src/lib/article-editorial-autopilot-policy.ts`, keep the 18-topic finite bank and unchanged overlap/slug checks, but consider all known futsal and football topics first in their original relative order, then the other four sports. Never loop to regenerate an owned topic.
- Adjust existing R186 regression to expect the correct next focused topic, and add finite focus + manual duplicate + all-sports fallback assertions. Do not modify R196 GSC gate, CMS write, author ownership, session/payment state, spend cap or cron.
- Separately, do human/source-grounded improvements to existing indexed futsal discovery pages rather than creating "near me" doorway posts. Official FIFA Futsal Coaching Manual (HTML) and UEFA futsal/football comparison are potential external sources, but the present runtime source whitelist does NOT support automatically citing them; external citation workflow remains its own issue and must be implemented/tested before such claims appear in new auto-published articles.

## /speckit.analyze — quality controls and risks
Prioritize original and verified local utility, not generated keyword variants. Reordering fallback may make the next available futsal/football topic more likely to be written, not certain; daily slots may already be spent, duplicate checks may reject it, upstream AI may fail and CMS quality/readiness may block it.
`Google Search Central` warns that AI-scaled search-first production and arbitrary word-count quotas are counterproductive: https://developers.google.com/search/docs/fundamentals/creating-helpful-content.
The inspected KL futsal courts article currently asserts Kuala Lumpur's futsal-court density ranks among the highest in Southeast Asia and includes generic rate/medical-safety language without an explicit corresponding independent data source. **Flag for human/source-backed fact check; do not silently rewrite owner prose.** Its real GSC exposure makes accuracy a priority.

## /speckit.tasks
- [x] Read current R209 GitHub main, Lovable source SHA, GSC 28-day query/page metrics, official reference sources and actual CMS football/futsal inventory.
- [x] Owner football/futsal priority + evidence saved in connected OpenSEO project custom section `football-futsal-priority-20261119`, with relevant key pages and research log. This shared research memory does **not** automatically change the deployed Article Brain worker.
- [x] Pure bounded source change to curated fallback selector and 18-topic inventory unchanged.
- [x] Regression tests added for finite six-topic priority, no manual-title duplication, and all-sports fallback.
- [x] Read-only static/equivalence check: 8/8 cases pass on extracted 18-topic inventory and the actual selector's intended algorithm (NOT equivalent to full repo Vitest).
- [ ] Full protected 8GB `node scripts/pre-push-main-guard.cjs` + R186/R196/R209 Vitest on an authorized dev machine. PC remote Desktop Commander was exhausted (monthly quota), so **DO NOT falsely report full gate green**.
- [ ] Protected PR review/merge after full guard. Do not merge while untested.
- [ ] After existing R209 public deployment verification and PR merge, import exact new SHA to Lovable, deploy ONCE, verify both origins `x-deployment-id` and `source_integrity` against independently reviewed digest.
- [ ] First real post-release football/futsal original article receipt, CAS and CMS readiness, public canonical/sitemap, and separate Google indexing inspection. Do not claim this has happened yet.
- [ ] Additional source-authority/citation layer, non-duplicative hub improvements, GSC recovery and AdSense review remain open.

## /speckit.implement and /speckit.converge
R210 is a REVIEW PR only at this checkpoint. No production articles, live players, payments, sessions, admin data, Google Search Console data or editor-owned prose changed. Existing hourly cron, 5/day default (max10) paid attempts and publish gates remain intact. Do not conflate topical prioritization with full Article Brain architecture completion.


## 19 Nov 2026 — R210 continued implementation and blocker diagnosis
- [x] The Journal SSR route `src/routes/blog.index.tsx` now includes two crawlable, source-grounded discovery links to the **already indexed** `/futsal-kuala-lumpur` and `/en-my/football-kuala-lumpur` pages. It does not claim an available session, venue slot, price or player. The Journal's meta description/intro now names football alongside futsal and other supported sports. No API, DB, auth, social or payment changes.
- [x] New `src/test/036-r210-football-futsal-discovery.test.ts` covers finite fallback bank/rotation, owner-title dedupe, SSR links and preserved session/club discovery. Existing R186 selector test covers six focused topics. **16/16 read-only source/invariant checks** passed against current draft GitHub branch. These are NOT compiled TypeScript or executed Vitest checks.
- [x] Diagnosed hosted Actions infrastructure using **official GitHub account email notices**, dated Nov 4–5: included Actions compute `2,234 / 2,000` minutes and artifact storage `0.5 / 0.5 GB` exhausted, reset **Dec 1, 2026**. A zero-dollar Actions budget is a plausible explicit blocker; budget/payment setting itself is not readable through the available GitHub tools. See GitHub Issue #30.
- [x] Latest R210 PR head `e518aabba6b83a8bd0c0a48f7d535ab792837653` had **20/20 hosted workflows failed** at 19 Nov, with prior jobs `steps=[]` and no accessible logs. Do not claim these workflows tested source code.
- [ ] Owner must inspect https://github.com/settings/billing/budgets and choose whether to authorize overage or wait until allowance reset. Do NOT alter spending settings without explicit budget consent; do not bypass protected CI.
- [ ] After runner restoration, run full 8GB guard + focused tests. Preserve draft PR #135 until success. No duplicate Lovable deployment or claims that R210 is live.

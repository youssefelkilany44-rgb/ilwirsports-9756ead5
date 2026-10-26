---
name: session-article-and-cloud-kit
description: Owner rule 2026-10-26 — auto article for every session (reviews = comments, AdSense-safe noindex until earned) and the cloud-session kit for spec 023
metadata:
  type: project
---

Owner (2026-10-26, overrides the old "article only after 3 reviews" rule): every session gets an article automatically
when created; reviews are that article's comment section; host and players get the review link on the session page
after the end and via MCP; players are encouraged with the real XP (10 XP, verified check-in only). Spec 023
US9/FR-020..025, tasks T22–T26. AdSense balance: page always exists, but noindex + out of sitemap/blog index until
`sessionArticleIndexable` passes; private sessions → draft, QA → none. AGENTS.md has the "session story pages" carve-out.

Cloud kit: owner wants to use claude.ai/code free credits. Everything a worker needs is in GitHub: repo
`.claude/skills/` (24 copied skills), `docs/agentic/CLOUD_SESSION.md`, root `CLAUDE.md`, `PROGRESS.md` in the spec
folder. Cloud worker uses branch `cloud/023` only; PC coordinator reviews/merges/applies migrations. One writer at a time.

**Why:** owner wants free traffic from session pages without AdSense rejection, and wants to spend expiring credits.
**How to apply:** when the owner says "switching to cloud", stop the PC worker, commit/push main, confirm SHA, then
review `cloud/023` when it reports. Related: [[phase-d-not-started]], [[spec-022-agentic-workflow]].

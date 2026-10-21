# Running the article engine (022 AD T107, FR-056)

The engine itself is `.claude/skills/ilwir-article-engine/SKILL.md`. This page is the
operator side: how to run it, how to schedule it, how to pause it.

**Dependency, stated plainly:** the "publish" step of this document needs the MCP tool
`store_create_article` (task T058, lane MCP). Until that ships, the engine can draft and score
an article, and a human publishes it through `/admin/articles`. Do not fake the publish step.

## 1. Run it once (the one-line prompt)

```
Use the ilwir-article-engine skill to write one article for the current slot in
docs/content/article-queue.md. Real facts only: cite the DB query, the flow you walked, or a
note in docs/content/owner-notes.md. Run the humanizer pass, then no-ai-slop until 0 flags, and
report the readiness score. Stop below 60. Save as status='scheduled' with published_at set to
the next free slot (every 2 days, 20:00 MYT).
```

## 2. Schedule it

The repo rule is one article per slot, every 2 days at 20:00 MYT, and **never** by code push or
rebuild. Two supported ways:

- **Claude `schedule` routine** (preferred): create a routine with that prompt and the cadence
  `0 12 */2 * *` (12:00 UTC = 20:00 MYT, every second day).
- **Any task runner** you already have: paste the same prompt into a recurring job. The engine is
  idempotent per slot — it checks `docs/content/article-queue.md` before writing.

## 3. Pause it

Set `cadence: paused` in `docs/content/article-queue.md`. The engine reads that field first and
exits without writing. Unpause by setting a real cadence. No deploy, no env var.

## 4. What the gate enforces

| Gate | Rule |
|---|---|
| Readiness score | >= 60, else the article is not saved as scheduled |
| Slop | `no-ai-slop` must report 0 flags after the humanizer pass |
| Facts | every claim traces to a DB read, a walked flow, or `docs/content/owner-notes.md` |
| Cadence | one article per slot; a second write in the same slot is refused |
| Publish | `status='scheduled'` + `published_at`; never published by a rebuild |

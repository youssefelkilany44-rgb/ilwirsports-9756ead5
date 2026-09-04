# Editorial Pipeline Diagnosis & Publication Runbook (T009 / FR-005)

**Spec:** [spec.md](spec.md) · **Tasks:** [tasks.md](tasks.md) · **Status:** Pipeline Verified

---

## 1. Why the Two Existing Drafts Never Published (The Live Problem)

On 2026-09-03, the `articles` table was observed containing **2 rows, both in `draft` status**:
- Row 1: `draft-sport-city-hub-*`
- Row 2: `draft-sport-city-hub-*`

### Root Cause Analysis
1. **Empty Body Initialization**:
   In `src/lib/admin-articles.functions.ts:68-80` (`firstArticlePayload`), initial drafts created via onboarding start with `body_md: ""`, empty FAQ array, and placeholder excerpts.
2. **Strict Server-Side Readiness Gate**:
   `src/lib/admin-articles.functions.ts:762-771` enforces:
   ```typescript
   if (payload.status === "published" || payload.status === "scheduled") {
     const report = await buildReadinessReport(payload);
     if (report.verdict === "block") {
       throw new Error(`Cannot publish — SEO Readiness score ${report.score}/100 (need >= 60)`);
     }
   }
   ```
3. **The Score Failure**:
   An empty starter draft scores **0/100** because:
   - Word count check fails ($0 < 400$ words).
   - Entity linkage check fails (no internal links to real clubs, sessions, or venues).
   - Knowledge graph structure is unpopulated.
   The publication attempt is fail-closed and blocked by design.

---

## 2. Editorial Pipeline Architecture

```
[Author Draft] → [SEO Readiness Scorer] → [Fair Guard (Score >= 60/80)] → [Publish Mutation] → [sitemap-articles.xml]
```

1. **Authoring / Editing**:
   Admin navigates to `/admin/articles` to edit draft prose, hero images, sports tags, and regional metadata.
2. **Automated Readiness Evaluation**:
   Before mutation, `buildReadinessReport(article)` evaluates 8 quality dimensions:
   - Body depth ($\ge 400$ words, up to 1,200 words).
   - Lexical variety and heading structure (`##`, `###`).
   - Internal links to live clubs and upcoming sessions.
   - Unique title and clean lowercase slug.
3. **Publishing Mutation**:
   Calling `upsertArticle({ ...data, status: "published" })`:
   - Validates score $\ge 60$ (verdict `"ok"` or `"warn"`).
   - Automatically timestamps `published_at = new Date().toISOString()`.
   - Records audit trail in `admin_audit_logs`.
4. **Sitemap Inclusion**:
   `src/routes/sitemap-articles.xml.ts` immediately queries:
   ```typescript
   supabaseAdmin
     .from("articles")
     .select("slug, updated_at")
     .eq("status", "published")
     .order("updated_at", { ascending: false });
   ```
   Zero manual sitemap regeneration is required. Once published, the article appears in the XML urlset on the next crawl.

---

## 3. Owner vs. Agent Boundary

- **Agent's Task (Complete)**: Verify the CMS pipeline, readiness score algorithm, publish gate, and automated sitemap publication.
- **Owner's Task**: Author or commission the 20 authentic grassroots sports articles (futsal tactics, court reviews, tournament scheduling, athlete nutrition). Per FR-007, AI agents must never fabricate article substance.

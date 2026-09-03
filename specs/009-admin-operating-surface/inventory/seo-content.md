# Inventory: SEO & Content Generation (009 T026)

## Architectural Decision: Manual Trigger Only (No Automated Cron)

**Decision Date:** 2026-09-03  
**Lane:** Agent 2 (Admin Lane)  
**Status:** Decided & Implemented

### Context
`generateArticleDraft` and `batchGenerateArticleClusters` exist and are wired to:
1. `/admin/article-clusters` (`src/routes/admin.article-clusters.tsx`)
2. `/admin/articles/$id` (`src/routes/admin.articles.$id.tsx`)
3. `/admin/entity-backfill` (`src/routes/admin.entity-backfill.tsx`)

Previously, no background cron or scheduled job invoked either generator, while UI copy ambiguously implied automation ("Auto-generates body, FAQs...").

### Decision
We **explicitly choose Option 2: Relabel every surface as manual-trigger**. No automated cron will run article generation in the background.

**Rationale:**
1. **Token Cost & API Quotas:** Unattended automated background generation incurs high LLM gateway costs without immediate audience consumption.
2. **Editorial Governance:** All published articles must pass the Publish Gate (FR-015, >= 80 score) and be reviewed by an admin. Automated batch creation risks generating low-relevance or hallucinated drafts.
3. **Operational Honesty:** The UI now explicitly states "Manual Dispatch Only — No automated background cron is active" across all 3 routes, eliminating false expectations of automated background publication.

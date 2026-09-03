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

---

## Verification-lane record (merged 2026-09-03)

# Spec 009 W0 runtime inventory

Domain: seo-content
SHA: d2b1d7a46

| Route file | Opened route | Class | What renders | Controls | Runtime evidence |
|---|---|---|---|---|---|
| admin.announcements.tsx | /admin/announcements | A | Send an announcement / Explore the network; empty-state signal; tables=0; inputs=6 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/announcements; console=0; failed=0 |
| admin.article-clusters.tsx | /admin/article-clusters | A | Grounded Article Clusters / Explore the network; empty-state signal; tables=0; inputs=2 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/article-clusters; console=0; failed=0 |
| admin.articles.$id.tsx | /admin/articles/__a3_missing__ | A | SEO Articles / Explore the network; non-empty/no-empty signal; tables=1; inputs=1 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/articles/__a3_missing__; console=0; failed=0 |
| admin.articles.tsx | /admin/articles | A | SEO Articles / Explore the network; non-empty/no-empty signal; tables=1; inputs=1 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/articles; console=0; failed=0 |
| admin.branding.tsx | /admin/branding | A | App Icon / Live preview / Explore the network; empty-state signal; tables=0; inputs=2 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/branding; console=0; failed=0 |
| admin.seo-audit.tsx | /admin/seo-audit | A | SEO Audit Trend / Explore the network; empty-state signal; tables=0; inputs=1 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/seo-audit; console=0; failed=0 |
| admin.seo-dispatch.tsx | /admin/seo-dispatch | A | SEO Dispatch / Secrets & Workflow / Test dispatch; empty-state signal; tables=0; inputs=2 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/seo-dispatch; console=0; failed=0 |
| admin.seo-findings.tsx | /admin/seo-findings | B | SEO Findings Registry / Explore the network; non-empty/no-empty signal; tables=1; inputs=7 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/seo-findings; console=0; failed=0; navigation-timeout |
| admin.seo-hub-qa.tsx | /admin/seo-hub-qa | A | Sport hub QA / Trend (last 90 runs) / Failing hubs (0); non-empty/no-empty signal; tables=2; inputs=1 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/seo-hub-qa; console=0; failed=0 |
| admin.seo-insights.tsx | /admin/seo-insights | A | SEO Insights / GSC trend / By sport; empty-state signal; tables=3; inputs=2 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/seo-insights; console=0; failed=0 |
| admin.seo-scan.tsx | /admin/seo-scan | A | SEO scan results / Issues / Crawl coverage; empty-state signal; tables=1; inputs=1 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/seo-scan; console=0; failed=0 |

A means no B/C/D runtime failure signal in this breadth pass; it may be empty or populated. Dynamic detail routes were opened with a deliberately absent identifier and are never presented as a successful data-read claim.

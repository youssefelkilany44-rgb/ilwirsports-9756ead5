# Spec 036 — R32 session-story SEO stability and live daily scan (10 November 2026)

## Registry scope
This is a **derived source-confirmed defect** within A39 (Article Brain), A44 (SEO tabs/scan), owner article-auto-fix protection (pre-existing 37 registry), and the 48-owner-annotation Spec 036 ledger. **No new owner screenshot number** is invented. Previous R31 public SEO scan passed 27/27 on production. This report distinguishes source/unit fixes from post-deployment checks.

## Production evidence before change
- Public Supabase `articles` has 55 rows, including **50 session stories**. On 10 November 2026, rows with `ai_status=ready`, `skipped_private`, `cancelled` and `rejected_ungrounded` received `updated_at` timestamps clustered at **11:50 UTC**, despite original publication as early as October 26. Metadata `facts_checked_at` also changed for these rows.
- The authenticated `ilwir-session-articles` pg_cron runs every 10 minutes, and the source `processOneArticle` wrote `metadata` and `updated_at` on every unchanged ready/manual/retry deferred row to rotate the queue. Postgres `public.articles_set_updated_at()` sets NEW.updated_at=now() for **every UPDATE**.
- `/sitemap-articles.xml` and article modification metadata consume updated timestamps, risking a misleading `lastmod` even if the body, title or FAQ did not change. Google documentation requires lastmod to reflect **significant** page changes, not administrative checks: https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap.
- Manual article branch previously rewrote the title, FAQ and any marked body fact blocks when source facts changed, despite `metadata.auto=false`. That conflicts with the owner's prior "auto-fix must preserve authored body" instruction.

## Source changes
- [x] **R32-A** Remove routine UPDATEs on identical facts for `ready`, manual-locked, deferred retry, already-private, cancelled, archived missing-session and QA rows. First-time legitimate state repair, indexability safety and one-time `enriched` migration remain writable. AI retries, source fact changes, and actual content enrichment still cause real updates.
- [x] **R32-B** Replace `updated_at`-based queue cursor rotation with a bounded, stable-ID read-only window computed every ten minutes from the exact count of session-story rows. This preserves fairness (50 articles / 15 slots covered over successive cycles) without database writes for tracking. Existing wall-clock budget, backfill reservation, bounded AI retries and IndexNow guards remain.
- [x] **R32-C** For `metadata.auto=false`, preserve manual title, FAQ, body markdown *including marked fact blocks*, publication status and locked prose. When source facts hash changes, only record `pending_facts_hash`, `facts_stale=true`, `ai_status=manual_locked` ONCE for an editor's review; no AI provider calls, automatic publication or false accepted facts hash. An identical pending hash does not cause repeated metadata writes.
- [x] **R32-D** Extend scheduled/manual GitHub SEO Tests workflow to fetch the real allowlisted `https://ilwirsports.app/api/public/seo-coverage` read-only JSON and fail with a deploy-regression artifact if any route fails or response is empty/malformed. The daily workflow remains **non-mutating**, not a replacement for Article Brain or Google Indexing API. It does not run against untrusted pull requests. Script writes a GitHub step summary and the validated report is uploaded.
- [x] **R32-E** Regression tests cover stable story timestamps, no-op deferred retries, no-op private stories, fair window coverage, exact manual-copy preservation/stale signal, malformed/inconsistent live scan output and workflow event gating. Five focused suites **38/38 PASS** including PGlite and owner-lock tests. A separate earlier focused run also passed 27/27. TypeScript/no-diff check passed before the last owner-lock/test addition and will be repeated by protected push.
- [x] **R32-F** Ran the new scheduled workflow's exact JSON validation locally against the real public `/api/public/seo-coverage`: **Status PASS, Routes 27/27**, exit 0. A passing local invocation does not prove GitHub's future scheduled run executed.

## Still-open release gates / honest limits
- [ ] **R32-G1** Full protected `main` push and Lovable import/deploy confirmation. Do not claim production code deployed from a source commit.
- [ ] **R32-G2** Verify *two consecutive real 10-minute cron cycles after deploy* do not modify unchanged session-story `updated_at`. A past falsely fresh timestamp cannot be retroactively reconstructed without verified content history; do not silently forge `lastmod` or backdate content.
- [ ] **R32-G3** Verify actual GitHub `seo.yml` scheduled/manual run exists and has attached live coverage artifact. The external dispatcher still has stale repo/token HTTP401/missing shared key until corrected through authorized secret settings. GitHub schedules may be delayed; they aren't a strict real-time scheduler: https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows.
- [ ] **R32-G4** Provide authenticated editor-visible stale facts review and explicit approval path, rather than silently accepting overwritten prose. Confirm the staff `View live`, branding OG preview and five SEO tabs in logged-in browser at 320/375/768.
- [ ] **R32-G5** Review/XP migration 20261109110000 remains unapplied, needs coordinator's separate safe DB approval. Store checkout, seller accepted workbook, Google index confirmations, AdSense approval and original 48 acceptance rows remain separately tracked; source/unit fixes do not close them.

## Google Search constraints
Sitemaps are signals and do not guarantee Google indexing. Google's Indexing API is restricted to JobPosting and qualifying BroadcastEvent embedded in VideoObject and is *not* suitable for ordinary articles; bulk low-value AI pages violate the scaled-content abuse policy. See:
- https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap
- https://developers.google.com/search/apis/indexing-api/v3/quickstart
- https://developers.google.com/search/docs/essentials/spam-policies

# ILWIR SPORTS — Spec036 system architecture and evidence handoff
Date: 20 November 2026 (Malaysia). This is an honest freeze/resume document, NOT a claim that all owner annotations, payment tests, AdSense acceptance or Google indexing have passed.

## 0. The user's operating contract
- Finish the existing system before changing project; record reproducible evidence and leave a lossless handoff. Keep Spec036 tasks.md as the authoritative annotation ledger rather than duplicate all 37/48+ owner screenshots or blindly mark boxes.
- Use the project SpecKit Phase 0 → A → B → C → D, one change per scoped branch; bot-sync first, inspect before changing, 8GB TypeScript, focused tests + SQL boundary review, non-force GitHub PR, exact Lovable SHA import, one deployment, matching live x-deployment-id and real browser tests. The owner forbids local production builds; Lovable cloud owns that gate.
- Never force push, wipe user worktrees, overwrite manually written articles, fabricate paid joins, bypass RLS, index low-value pages, publish unsupported claims, spend on paid AI/GEO tracking without an approved budget, or call cron HTTP success an article-publication receipt.

## 1. High-level runtime architecture
Visitor / player / host / staff / ChatGPT MCP
  → TanStack Start SSR + TanStack Router public and authenticated routes
  → server functions + auth middleware + strict input validation
  → Supabase/PostgreSQL 17, user-scoped RLS and reviewed SECURITY DEFINER RPCs
  → sessions/lineup/payments/commerce/article CMS
  → GitHub main PR release → Lovable cloud source import/build/deploy → ilwirsports.app
  → quality/SEO/analytics/operations telemetry → gated agent scheduler and MCP

Three trust boundaries:
1. PUBLIC: SSR product, session, location, guide and invitation pages; no private participant/contact/payment details.
2. PLAYER: OAuth/login, account phone/category, membership, join, lineup and payment claims; auth.uid() and authoritative server RPCs decide status.
3. STAFF/SYSTEM: role-guarded moderation, article agent, store publishing, reporting, private analytics and MCP; staff audit reasons and durable ledgers, with explicit function grants.

## 2. Session joining and matchday lifecycle
1. /join/:slug or /session/:slug renders a verified PUBLIC SSR invitation; guest sign-in link preserves the entire destination. R232 protects valid SSR preview from a second optional browser preview's 3500ms timeout. A failed preview is UNKNOWN/RETRY, not expired.
2. Sign-in/OAuth return restores the original intent (slug/invite); session route handles auth boot and failure recovery.
3. Player taps Join. Signed-in session RPC is authority for access, gender restriction, phone, capacity, waitlist and kicked/locked states. Inline phone capture normalizes E.164, category is a one-time atomic auth.uid()-scoped NULL-only database update (R231), never a gender-flip bypass.
4. Free sessions: atomic join+lineup claim where enabled, or waitlist. Paid sessions: join/claim THEN QR, receipt or pay-at-venue choice. A claimed spot is NOT proof of a settled payment, a submitted receipt is NOT approved, and review moderation must use its own authority.
5. Attendance, host/session reviews and public/premium recap are later gated operations. Never backfill fake check-ins or review links.
Evidence: PR #156 R231, PR #157 R232; 87/87 focused joins/browser recovery tests plus 7/7 exact migration PGlite tests. Signed-in isolated two-account mobile paid/free/end-to-end acceptance remains OPEN. Public real upcoming Nov22 football and Nov25 RSX pages rendered real titles, fees, men-only and Join buttons on the R231 production release.

## 3. Commerce to Article Brain handoff
Store product publish and visibility changes → durable product topic state in article_agent_memory (R227) → Article Brain hourly planner → verified public product source → safe draft/content generation → CMS quality gate → publication, only if agent-owned and eligible. The product publish action must NOT instantly generate and publish template prose. Unpublish/archive only withdraws auto-owned, unlocked linked articles with exact compare-and-swap guards. Human-authored or locked articles are never silently rewritten or auto-published.

Publication authority is deliberately separate from checkout, price quote, XP/discount calculations, physical inventory and payment confirmation. The store overview currently reports 6 live products; genuine new-product-event → agent → public article receipt remains unverified without a natural owner publication event.

## 4. SEO/AEO/GEO Article Brain and publishing system
Data sources: Google Search Console search queries (time lag / privacy), public sessions evidence, current product catalogue, previously published titles, curated sport topics, reviewed authority source registry.
  → topic uniqueness, meaningful query intent and durable plan / source IDs
  → race-safe claims in article_agent_runs (default 5 paid editorial attempts/day, hard cap 10; expired or quality-rejected attempts do not become free)
  → Lovable AI gateway (Gemini 2.5 Flash OpenAI-compatible endpoint), bounded timeout and temperature, strict one-object JSON parser and model error diagnostics
  → original, non-invented examples and citations + model text validation
  → agent-owned draft, editorial quality rules, CMS SEO readiness >=80, hero link, CAS + manual locks
  → publish only genuinely qualified article, canonical/JSON-LD, sitemap and SEO inventory
  → Search Console observations, GA4 engagement, indexing alerts and weekly staff report
  → independent GEO/AEO prompt tracker and opted-in email/social distribution.

Cron is actually installed: ilwir-article-autopilot 17 * * * *; ilwir-publish-scheduled-articles */5 * * * *; ilwir-session-articles */10 * * * *. Read-only cron.job_run_details at Nov20 22:30 MYT showed 24/24, 288/288 and 144/144 24h scheduler DISPATCHES succeeded, respectively. These DO NOT prove that every attempt published an article or that an external provider succeeded. CMS/agent receipts are required separately.

Live Article Brain Nov20 Malaysia day: five hub claims = two published (readiness 100), two failed provider output (one invalid JSON, one schema invalid), one quality rejection (no actionable original examples). There were 89 published and 13 draft CMS articles (102 total): 62 session, 39 guides, 1 store; three hero jobs completed historically and most article hero statuses idle. Default AI cap consumed; do NOT silently respend or force low-quality publications. R230 categorical safe diagnostics exists in source but subsequent post-R230 provider-failure benefit is not yet proven. Real product-trigger → public article receipt also remains OPEN.

Google Search cannot be instructed to index every article. Published, crawlable, canonical and sitemap-listed are eligibility, NOT indexed. R221/R222/R226/R228 SEO foundations and quality/noindex controls are in place; 84 Search Console URL inspection observations were recorded, but an indexable-cohort verified Google INDEXED result remains unproven. Around R227, 29 unique eligible article sitemap URLs were observed; avoid comparing this to all 89 CMS published pages. Do not disable noindex just to inflate URL counts.

## 5. Live SEO and analytics measurement, Nov 20
- OpenSEO Search Console, Nov1–17 2026 Pacific-date window: /futsal-kuala-lumpur 306 impressions, 6 clicks, avg rank 7.7; /badminton-petaling-jaya 116 impressions, 2 clicks, avg rank 8.8. These are real opportunities to improve answers, session discovery and accurate metadata, not a reason to invent local courts.
- GA4 Measurement ID G-275K6EML37; source has distinct confirmed session_join_confirmed and host_session_created event helpers, but connected GA4 organic page results for Nov1–19 show keyEvents=0 across inspected pages. Admin-side key event configuration + true confirmed-event receipts are OPEN; do not treat pageviews as joins. Google Analytics Admin Editor access is needed for marking events.
- GEO/AEO OpenSEO tracker: six configured unbranded prompts across ChatGPT, Gemini and Google AI Overview; tracker.enabled=false and recentRuns=[] as of Nov20; there are NO measured AI citations or brand-mention changes. A paid answer collection run requires an explicit cost approval. No invented AI visibility rate.
- Fresh OpenSEO crawl audit aa549307-a3b5-478d-bc4f-dd9969496628, Nov20, first 50 pages, no critical issues in its limited sample. Warning groups: 6 duplicate meta descriptions on related /session/rsx-* pages, 3 multiple-H1 blog pages, 1 thin-content homepage, 1 crawl-page-limit. Info: 28 titles too long, 12 descriptions too long, 8 noindex pages (some intentional), 3 descriptions too short, 1 slow response. This is NOT a full site crawl or an automatic justification to remove noindex. Audit link: https://app.openseo.so/p/2b3fc049-dca9-4815-be70-7c000433429f/audit?auditId=aa549307-a3b5-478d-bc4f-dd9969496628.
- Source of truth from official Google Search Central: core helpful-content and crawl requirements apply to AI Overviews, and many low-value AI-generated pages can violate scaled-content-abuse rules. SEO automation must prioritize information gain and truthful first-party citations over publishing volume.

## 6. MCP, operations, deployment and independent safety
- New ChatGPT ILWIR MCP namespace ilwirsports_18 is genuinely connected: live echo and privileged admin_article_agent_status returned real results, and production public.mcp_tool_calls recorded two ok=true, error_code=NULL receipts at 20 Nov 12:43Z. Older v17 connection had pre-handler failures and is a separate stale registration; do not silently remove its grants. All v18 write tools are NOT thereby proven.
- Admin payments-health read reports current runtime mode live and vault-backed readiness, but environment-only live secret flags false and sandbox flags true. Readiness means credentials configured, NOT a real charged/approved payment. Do not test against customers without a consented QA strategy.
- GitHub Actions hosted runner is P0 blocked before steps/logs: PR #156's DB Migration Preflight job completed failure with steps=null/logs=null. Local 8GB TypeScript/guard tests passed; do not claim CI green or patch code to make provider-level failures disappear. Issue #30.
- /version.json still reports unknown build/source in earlier audits. Exact GitHub main SHA + Lovable latest source SHA + x-deployment-id + browser acceptance are the current release evidence. Provenance hardening remains issue #37; the SpecKit stricter SHA-in-version condition is not fully met.
- No local production build, forced push, direct manual-copy rewrite, uncontrolled Article Agent paid run, no synthetic account/session/payment writes, and no raw personal/secret data in the ledger.

## 7. Release status: separate actual evidence from pending
- R227 product publish queue and manual content protections merged/deployed/verified; future natural product event E2E remains open.
- R231 atomic player category: GitHub main 4b6860d1d31b22401dcf235c6008a80952dd9a36, live SQL set_my_player_category_once, production deploy 51e89a92-4e3d-4ead-8042-da5f1bef9019, 9/9 route HTTP 200 and real guest mobile session rendering accepted. No production profiles modified (187 total, 95 unset).
- R232: PR #157 merged source SHA 334cc68766b465fea2b4581cc43ef7f6fa44e56e; 87/87 tests and full 8GB security prepush guard PASSED; Lovable deployment 21a680e7-addf-4d20-b825-62d561eb8ffe LIVE VERIFIED on official custom domain via x-deployment-id. Public route/sitemap/robots fingerprint 10/10 HTTP200 PASSED. Two real upcoming guest slug invitations survived 8+ seconds (well past the originally failing 3500ms) in 12/12 independent Chrome opens at 320, 375 and 1280px, retaining real titles, correct /login?redirect to each slug, no global error, no overflow, no uncaught browser errors. Signed-in booking/payment E2E remains OPEN.

## 8. Ordered remaining tasks (do not mark complete without receipts)
P0. Real signed-in isolated two-account first-time phone + male/female restricted join and free/paid/QR/pay-at-venue/waitlist/host moderation; preserve WhatsApp OAuth and never charge/alter existing customers. Verify end-of-session review + public/premium recap separately.
P0. Github Actions runner/account/billing startup issue #30; workflow step-less failures are not compile/test errors. Repair native CI before relying on hosted PR checks.
DONE. R232 prolonged guest invite/source acceptance: 12/12 delayed Chrome checks at three widths and 10/10 exact-deployment public smoke passed; no global error. Continue ordinary client-error monitoring for intermittent recurrences. Authenticated OAuth/booking acceptance is still separate.
P1. Article Brain provider JSON/schema reliability: compare R230 categorical provider diagnostics in NEXT genuine scheduled paid attempts; use validated schema enforcement only if gateway actually supports it; never buy retries or loosen body quality to inflate counts.
P1. Natural new store publish → article memory → eligible Article Brain topic → CMS publication. No product/copy mutation just to fabricate a receipt.
P1. Correct GA4 property key-event Admin configuration and verify actual confirmed server join/host events, organic attribution, receipts and privacy controls.
P1. Search Console eligible published-article reconciliation + index inspection when Google has processed URLs. Fix factual high-impact city pages and current 50-page audit warnings (3 multi-H1 blogs, 6 session duplicate descriptions); never mass-index low-value/canonicalized/noindex pages.
P1. Article scheduler outcomes and Article Brain daily reports, AdSense official approval; cron dispatch != publication != indexation. Current monitors should only report genuine receipts.
P2. GEO/AEO tracker first run with separately authorized budget, then competitor-source comparisons; do not claim AI citations without returned answers.
P2. Consent-checked distribution/social and email workflows, storefront catalog parity/marketplace import-export, growth atlas/PCC/mobile usability, weather/prayer/mosque, offers, membership, notifications and other unticked owner Spec036 annotations. Use one ledger row and exact test per owner annotation.

## 9. Authoritative references to resume without guessing
Repo: https://github.com/youssefelkilany44-rgb/ilwirsports-9756ead5
Master tracker: specs/036-storefront-admin-confidence/tasks.md.
Earlier Article Brain: docs/agents/R196_GSC_TO_ARTICLE_20261118.md, R227_PRODUCT_ARTICLE_HANDOFF_20261120.md and owner uploaded Finish Autopilot Architecture_2026-11-20_03-16.md.
Join category: docs/agents/R231_ATOMIC_PLAYER_CATEGORY_JOIN_20261120.md, PR #156.
Guest invite: docs/agents/R232_PUBLIC_INVITE_TIMEOUT_RECOVERY_20261120.md, PR #157.
SEO recovery issue: https://github.com/youssefelkilany44-rgb/ilwirsports-9756ead5/issues/33
Runner issue: https://github.com/youssefelkilany44-rgb/ilwirsports-9756ead5/issues/30
Build provenance issue: https://github.com/youssefelkilany44-rgb/ilwirsports-9756ead5/issues/37
Live domain: https://ilwirsports.app/
Lovable project: 30f83fcd-12f5-4c50-9ee3-df47d5332543.
MCP: ilwirsports_18 for authorized read-only diagnostics; do not conflate old v17.
Remote PC: isolated worktree D:\app\ilwirsports2\_codex_work\036-r213-release. NEVER change separate dirty user session-upgrade worktree.

## 10. Resume protocol (for the NEXT project conversation)
1. Read this document, owner uploaded Autopilot Architecture + SpecKit v3 and Spec036 tasks; inspect main, Lovable source, live deployment headers, live DB migration register and Article Agent receipt counts before acting.
2. Every accepted fix: one scoped branch, precise baseline, one self-contained test, migrations/GRANTs audited first, committed full guard, non-force PR+merge, one source import, one deployment, real headless Chrome smoke. Update tasks with done/open+evidence, no false green boxes.
3. Preserve all pending external/account-level dependencies with a next action and owner-authorized access path. A credible handoff is more useful than pretending the entire 37/48+ annotation backlog can be fully completed in one release.


## Official guidance verified for the architecture review
- Google Search Central: https://developers.google.com/search/docs/fundamentals/using-gen-ai-content
- Google Search AI optimization: https://developers.google.com/search/docs/fundamentals/ai-optimization-guide
- Google Search spam/scaled content policy: https://developers.google.com/search/docs/essentials/spam-policies
- TanStack Query (React) query error semantics: https://tanstack.com/query/latest/docs/framework/react/guides/query-functions
- GA4 marking confirmed events as key events: https://support.google.com/analytics/answer/13128484

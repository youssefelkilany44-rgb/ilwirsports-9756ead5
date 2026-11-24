# Spec 037 — Canonical 31-owner-annotation stage ledger

**Single writer:** Integration Lead Agent 5, `feat/037-integration-ledger-28-20261124`; downstream agents submit code/evidence to their own isolated branches. This table is the authoritative *acceptance stage tracker*, not a claim that source-only changes have deployed.

**Sources:** [A01–A19 detailed immutable originals](owner-annotations-19.md); [A20–A28 detailed screenshot additions](owner-annotations-09-customer.md); [A29–A31 browser additions](owner-annotations-03-media-and-promo.md); [16 MCP families](mcp-capability-matrix.md); [18 original task workstreams](tasks.md). None may be silently deleted or renumbered.

**Evidence for ticking:** Implementation=exact diff; Focused=passing negative cases; Review=independent code/security opinion; Merge=actual main SHA; Deployment=Lovable exact import/deployment ID and live revision; Auth live=real role-based browser/DB/provider evidence; Owner=owner's acceptance receipt. An unfilled box means not proven, not necessarily not coded.

**Baseline (24 Nov 2026):** Original accepted **0/19**, new accepted **0/9**, overall **0/28**, fully accepted MCP **0/16**. Previous deploy-level partials are not whole-item acceptance. GitHub Actions failing before jobs due GitHub account billing restriction. No source/deployed SHA match for feature work.

## Acceptance matrix — original 19, next nine and final three

| ID | Requirement | Source | Focused | Independent review | Merged main | Lovable/live SHA | Auth live QA | Owner accepted | Record |
|---|---|---|---|---|---|---|---|---|---|
| A01 | Store admin navigation and information architecture | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A02 | Catalog In Sync banner | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A03 | Create Catalog Version | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A04 | One-Link Product Import | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A05 | Fetch and structured AI JSON input | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A06 | TikTok and Shopee XLSX exports | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A07 | Product listing and QA item protection | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A08 | New Product and full remote MCP product management | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A09 | Bundles and optional free gifts | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A10 | Duplicate product import pages | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A11 | Store Live View, map, and marketing signals | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A12 | Store Brain | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A13 | HitPay Vault, sandbox/live verification | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A14 | Domain Flexibility Matrix and payment rails | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A15 | Flex League transaction visible as physical Store order | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A16 | Order filtering and saved views | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A17 | Financial order totals and revenue accuracy | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A18 | Orders page redesign | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A19 | Order detail page by commerce category | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A20 | Store header icons | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-09-customer.md](owner-annotations-09-customer.md) |
| A21 | Digital library | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-09-customer.md](owner-annotations-09-customer.md) |
| A22 | Customer Orders header and support | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-09-customer.md](owner-annotations-09-customer.md) |
| A23 | Abandoned orders and savings presentation | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-09-customer.md](owner-annotations-09-customer.md) |
| A24 | Wishlist | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-09-customer.md](owner-annotations-09-customer.md) |
| A25 | Cart drawer and state synchronization | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-09-customer.md](owner-annotations-09-customer.md) |
| A26 | Product personalization CTA | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-09-customer.md](owner-annotations-09-customer.md) |
| A27 | Product taxonomy and category filtering | [x] | [x] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-09-customer.md](owner-annotations-09-customer.md) |
| A28 | Localization consistency | [x] | [x] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-09-customer.md](owner-annotations-09-customer.md) |
| A29 | Product thumbnails and video preview | [x] | [x] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-03-media-and-promo.md](owner-annotations-03-media-and-promo.md) |
| A30 | Product management responsive action layout | [x] | [x] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-03-media-and-promo.md](owner-annotations-03-media-and-promo.md) |
| A31 | Early access promo OFF/ON policy | [x] | [x] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-03-media-and-promo.md](owner-annotations-03-media-and-promo.md) |

## Release evidence receipts
- Main SHA: `ceac735c9b2e71570bc150f8ac19d5258a59cde2` (pre-integration baseline, not new release).
- Lovable imported SHA: same baseline (provider query); deployment request for new A20–A28: **none**.
- Approved migration receipts: **none**. Never mark provider-backed finance/stock/digital entitlement accepted based on a row tick.
- Snapshot QA: Ego Lite public /store produced localized category duplicates (A27/A28), My orders/Wishlist/Cart visible for guest, My library not in guest header. Authenticated state unknown.
- Required release policy: compare exact source and required checks, run pre-push, security review, provider build, controlled migrations, signed-in guest and backend validation; repository branch protection read endpoint returned 403 to integration, so no bypass/disable approved.
- Source queue: PRs #177 #181 #180 #184 #183 #182 (dependencies and conflicts documented in Agent 5 integration report). Unreviewed drafts do not advance this ledger.

## Acceptance counters
- Original (A01–A19) LIVE_ACCEPTED: **0/19**.
- New (A20–A28) LIVE_ACCEPTED: **0/9**.
- Overall: **0/31**.
- Connected 16 MCP families full acceptance: **0/16**.

### 2026-11-24 MYT — R8 local four-lane integration + isolated Agent3 A27/A28 fix
- **GitHub main unchanged:** ceac735c9b2e71570bc150f8ac19d5258a59cde2; Lovable imported same. Candidate branch feat/037-release-candidate-20261124 contains #177 + canonical 28 ledger (local 4d252c0b1), Agent2 unpushed commit 8397d64b8, Agent5 PR180 3833bc892, Agent4 PR182 9bf37a921; merge heads through local 19092123a; **no GitHub push/main merge/provider publish**.
- Agent2/5 focused source tests: 18 suites **92/92 PASS**; canonical ledger **7/7 PASS**. Protected pre-push gate on three lanes: **PRE-PUSH GUARD OK**, exit0, 223.41s including 8GB TypeScript, no local production build.
- Agent4 MCP targeted tests: 8 suites **73/73 PASS**; protected pre-push on four lanes: **PRE-PUSH GUARD OK**, exit0, 230.22s; deployment/hosted write/PC-off/UCP buyer boundaries **NOT accepted**.
- Agent3 latest head 41b190b60f6e1b6a92c4d0892525c329b26f9cd4 provides taxonomy/i18n Storefront refactor. For a non-money and non-SQL integration slice, selected only store-category.ts, i18n/domains/store.ts, the taxonomy/localization regression test and merged Storefront.tsx with Agent2's customer shortcuts and sorting. Initial three-way merge had 4 content conflicts; explicitly resolved: preserve Agent2 default physical-featured/filtered sort, Agent3 canonical category IDs/group labels, Agent2 header & catalog/sort controls, translated no-results messages. **No gift P0 migration or checkout code copied.** Focused six-file regression **32/32 PASS** (A27/A28 source subcriterion only); full post-slice TypeScript/guard/independent review still required.
- GitHub Actions billable runner admission still blocked. Branch policy GET by current integration 403; do not disable or bypass checks. Official CircleCI Free advertises 30,000 monthly credits for private repositories (https://circleci.com/pricing/), while GitLab Free advertises 400 compute minutes (https://about.gitlab.com/pricing/); neither provider connected or able to report status yet. Stay on audited local + Lovable build until owner/admin approves actual required-check replacement.
- Browser: Ego Lite installed 0.6.3.17. Guest /store 320/375/493/768/1280 had mixed language labels in baseline, no horizontal document overflow; screenshots unresponsive. Prior Ego taskSpace 2 was ended and CLI refused resumption; honoring hard stop, no new/claimed space used. Authenticated QA/production remain blocked. Native PostgreSQL CLI/container runtime not found on Windows, so target PG concurrency/replay remains unchecked.

### Local A27/A28 source and focused-stage evidence (not live acceptance)
- A27 Source proof: `src/lib/store-category.ts` + `src/components/store/Storefront.tsx` on local integration baseline `186f99d518d0d12335b3e7a8886bd9d17bf67618`, canonical kind/category ID filters, counts, URL and legacy alias handling; four Agent2/3 source conflicts reconciled without overwriting Agent2 sorting/header.
- A27 Focused proof: `src/test/037-agent3-taxonomy-and-locales.test.ts`, shared focused cross-lane run 6 suites **32/32 PASS**, plus R8 independent review found no A27-specific issue. Source+focused only, zero live acceptance.
- A28 Source proof: `src/lib/i18n/domains/store.ts` on local integration baseline `186f99d518d0d12335b3e7a8886bd9d17bf67618`, seven translated languages and Storefront labels; old mixed-language strings replaced.
- A28 Focused proof: same focused regression `037-agent3-taxonomy-and-locales.test.ts`, combined 6 suites **32/32 PASS**. Source+focused only; no deployment/browser/owner acceptance.
- Post-R8 independent reviewer found four unrelated P2 defects; source fixes and focused 8 suites **51/51 PASS**, detailed in `agent5-review-p2-remediation-20261124.md`. Independent re-review and full post-fix guard remain open until separately evidenced.

### R8 continuation — independent review P2 remediations, source-only
- Independent Codex review of pre-fix integration candidate `186f99d5` completed successfully and reported four P2 source findings: order-list product-kind projection, checkout cart-row advertising IDs, legacy Purchase feed IDs, MCP timestamp-only cursor omissions. The report lives at `D:/app/ilwirsports2/_qa/spec037-candidate-independent-review-20261124.txt`; source remediation record at `specs/037-store-commerce-reliability/agent5-review-p2-remediation-20261124.md`. A completed review identifying defects is not an approval.
- Fixes are LOCAL ONLY, no provider write: read-only server-authoritative per-variant order-list classification (fail-closed if missing), strict quote-matched checkout and purchase attribution (never fake catalog IDs), UUID+timestamp audit cursors applied under original actor scope, with invalid cursor refusals.
- Eight post-review focused suites **51/51 PASS**; ledger completeness and evidence-marker negative tests **8/8 PASS**; diff review **0 blocking/0 nonblocking**. Exact post-fix full TypeScript, protected pre-push and independent re-review must be recorded separately after they finish.
- Canonical 28-stage ledger now checks **A27/A28 Source and Focused only** with named proof; 28/28 final acceptance still OPEN. 16/16 MCP family final acceptance still OPEN. Original 18 workstreams remain intact.
- GitHub `main` branch metadata `protected:false`, `required_status_checks.enforcement_level:off`, no contexts; effective rules endpoint was unavailable through connected integration; rulesets API returned 403 Pro/private-repository feature message, protection endpoint 403 integration-permission message. Do not claim formal admin policy replacement or turn off workflows. Audit found 54 workflow files; 46 PR-triggered, 36 push-triggered, 7 scheduled (overlap). Need per-workflow admin policy migration and free independent CI before stopping failed billable-hosted Actions.
- Agent3 PR183 latest `d3f28924...` has a new native PG gift correction report (15/15 native PG on isolated WSL, 96/96 focused). It is NOT integrated; no target schema preflight or independent Agent1 review. Agent1 PR184 money/migrations and UCP buyer boundary are also NOT integrated.

### R8 production read-only HTTP and MCP provenance (2026-11-24 MYT)
- Direct GET `https://ilwirsports.app/version.json` returned HTTP 200, `Cache-Control:no-store`, `x-deployment-id: psr2.7066b40f-3ebb-46b7-8bd6-5741a4906b79.1796069458.nHETcZ2m3BMA6kvRSQsrlCsTQYrDX-B8Bx_NsWOEi8w`. Body `build:"unknown"`, `build_source:"unknown"`; `branch:"edit/edt-e15e0be5-630f-4db7-b2ae-bfc08e056287"`; integrity `sha256 2f112a3e71cf3e8a3dd6cf8e94efb1302346902b6975eaf654552500fb7deb42` over 2316 files. This is a production runtime identity, NOT a GitHub or reviewed candidate source SHA; **PROVENANCE BLOCKED**.
- Connected `ilwir` MCP read-only `echo`, `admin_store_overview`, `store_operations_health`, `admin_get_channel_feed_status`, `store_sales_report` all responded: 23 total/4 live products, 30 feed included variants/3 locally skipped products, 131 total all-state orders with `gross_cents=823200` (RM8,232 all-status, NOT paid revenue), `store_sales_report` 2026-11-01 to 2026-11-25 MYT showed **0 paid merchandise orders**. No provider feed acceptance receipt or signed HitPay capture/refund was checked; these reads do not pass any final live acceptance gate.

### 2026-11-24 MYT — independent P2 re-review (microsecond audit pagination)
- Separate Codex peer review of exact candidate range `186f99d518d0d12335b3e7a8886bd9d17bf67618..23c0421be757ec26b0e010937bfee8b335bc068d` completed exit0 in 498.39s. Its only definite introduced issue: `src/lib/mcp/tools/_audit-page-cursor.ts` normalized PostgreSQL fractional microseconds via `Date.toISOString()` (e.g. `.123456Z` to `.123Z`), causing potential skipped audit rows. Reviewer report `D:/app/ilwirsports2/_qa/spec037-review-remediation-recheck-20261124.txt`.
- Corrective source preserves the exact validated RFC3339 PostgreSQL timestamp and UUID across encode/decode, permits up to six decimal places and explicit timezone offset, rejects crafted invalid dates/unsafe filter characters. Does not broaden actor/product filters, return PII, or query external systems.
- New `.123456Z` page-tie continuation and `+00:00` roundtrip plus invalid-calendar/injection negative controls added in `src/test/037-mcp-remote-receipts-and-import-failures.test.ts`.
- Post-fix focused tests **20/20 PASS** across 3 suites, owner-ledger test **8/8 PASS**. Full exact-commit TS/guard and independent final re-review on corrective latest are still required before claiming reviewed/release-ready.
- **STORE NOT READY**: source fixes do not prove hosted PostgREST pagination, branch protection replacement, target PG migrations, GitHub main merge, Lovable build, or owner live acceptance.

### A29–A31 owner scope intake (no live acceptance)
- A29 photo/video thumbnail and preview; A30 mobile product action layout; A31 audited early-access promotional OFF/ON display. Owner labels and precise requirements are in [owner-annotations-03-media-and-promo.md](owner-annotations-03-media-and-promo.md), grounded in Agent 2 PR #181 source dossier.
- Agent 2 latest source head is 219a142aa319d592c83bf13fb26934f3130e2558, not Lovable imported/merged production. Existing A01–A28 matrix and stage checkboxes copied without changes. A29–A31 stages begin unchecked; source/test results need integrated commit-specific evidence.

### A29–A31 source/test stage receipts — local integrated Agent 2 R5 (NOT merged main or deployed)
- A29 Source proof: Agent 2 PR #181 SHA 219a142aa319d592c83bf13fb26934f3130e2558; current local integration includes src/lib/store/admin-product-media.ts, src/components/store/AdminProductThumbnail.tsx and src/routes/admin.store.products.tsx; protected media identity and control kept.
- A29 Focused proof: On combined integration worktree, Vitest 13 suites 79/79 PASS including 037-a29-a31-store-media-early-access.test.ts, merchant order and taxonomy checks; real image/video browser QA pending.
- A30 Source proof: Same Agent 2 source head, with compact merchant product actions in src/routes/admin.store.products.tsx, merged without removing original product permissions.
- A30 Focused proof: Same combined 13-suite 79/79 PASS; five-width visual and keyboard/touch real admin test still OPEN.
- A31 Source proof: Same Agent 2 source head in src/lib/feature-flags.functions.ts, feature-flags.tsx, src/components/admin/StoreSettingsOperations.tsx and Store/membership promo surfaces. Existing quote/stock guards untouched.
- A31 Focused proof: Same combined 13-suite 79/79 PASS plus read-only connected ilwir.admin_feature_flags(action=list) returned store_early_access_promo.enabled=false, updated_at=2026-11-23T21:07:52.759336+00:00; deployed storefront OFF/ON display remains UNVERIFIED.
- Independent review, GitHub merge, Lovable imported SHA, deployed release identity, all role/live QA and owner acceptance for A29-A31 remain UNCHECKED.

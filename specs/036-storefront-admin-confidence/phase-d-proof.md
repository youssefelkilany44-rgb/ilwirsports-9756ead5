# Spec 036 — Release and live-proof ledger (9 Nov 2026)

This ledger survives interruption. **Do not convert source proof into paid checkout/provider proof.**

## Release 1 — PDP/admin/Apify/feed UX
- GitHub protected main push: `1048224fdac0bbbbf4bebe50297135080ce52406` (fast-forward from `73d2d2f3a`).
- Pre-push guard passed: TypeScript, guarded regression, migration scan, lockfile and diff review. No unrelated QA/untracked files staged.
- Lovable project `30f83fcd-12f5-4c50-9ee3-df47d5332543` reports that exact latest_commit_sha.
- Lovable deploy invoked: deployment id `1ca6949f-9865-44fd-b5c0-9da620dec077`; initial status **pending**. GET `https://ilwirsports-app.lovable.app/store` later returned HTTP 200. Separate custom domain `https://ilwirsports.app/product/ilwir-obsidian-energy` returned HTTP 200.
- Custom-domain Playwright read-only 375px / 536px device runs: **0 failures**, 0 JS page errors, 0 site HTTP5xx, no document overflow. Unique `data-price-source` markers count 4 confirms Spec036 bundle present. For all three package choices, visible regular price and sticky meta were identical: Signal RM35.00, Match RM75.00, Complete RM110.00. Quote source was `catalog` for unauthenticated unconfigured kit, as intended. No checkout submitted or payment made.
- 56/56 earlier focused tests, 17/17 new source tests, TypeScript success; initial code reviewer 0 findings.

## MCP production shipping changes — audited
- MY remained free: rate_cents=0, free_above_cents=null.
- SG was changed 2200→2000 cents: audit `b3300146-a0a5-42b9-a178-20c4f44bb62c`.
- ID was changed 3800→2000 cents: audit `35dbcd3c-d4d6-431f-af66-92f3a8babc9b`.
- TH was changed 3500→2000 cents: audit `ec0600fb-2b24-4ca3-825b-19a62e6e4e8b`.
- BN remains 2800, INTL remains 5000 cents. MCP preview-and-confirm per region, no other setting changed. Checkout country/postal verification is outstanding.

## P0 raw catalog ACL repair — source, isolated DB and production verification
- Before: has_table_privilege('anon','public.products','SELECT')=false yet `has_column_privilege('anon','public.products','id','SELECT')=true`, plus 34 products / 9 variants / 8 packages / 5 images raw SELECT columns for both anon and authenticated. Health reported HTTP 206 for raw products.
- The four public `store_public_*` views have `security_barrier=true` and no `security_invoker=true`; by default they read raw tables as view owner, not client. The frontend accesses the views, proven by catalogue consumer source scan.
- New transactional migration `supabase/migrations/20261109033000_revoke_raw_catalog_column_reads.sql` dynamically revokes residual column/table SELECT for anon and authenticated. It fails closed if any raw SELECT survives or if any public view SELECT permission is missing. No RLS/view/data changes. Explicit `NOTIFY pgrst, 'reload schema'`.
- Isolated PGlite tests `036-raw-catalog-privileges.pglite.test.ts`: before-defect simulation, revoke assertions, real SET ROLE anon/authenticated public-view SELECT and raw-table denial, idempotent replay. Together with `catalogue-consumers-converted.test.ts` and `036-pdp-quote-price-parity.test.ts`: **27/27 passed**.
- Applied transaction through authorized Lovable database tool. Result empty rows, no error; read-only production SQL verified all four raw tables have effective `has_any_column_privilege(...,'SELECT')=false` for BOTH anon/authenticated, and four public views remain SELECT=true for BOTH.
- Further proof open: external direct anonymous REST should now report 401/403 for raw products and 200 plus rows for public views; re-run live Admin Store Health after publication. Production schema migration must be committed to GitHub to preserve durable source-of-truth (pending next protected push).

## Analytics semantic correction (source-only; deploy pending)
- The existing `checkout_start` event is written only after `persistCommerceQuote` and a saved order readback, not after opening checkout. The client also emits a separate `begin_checkout` marketing event, which is NOT the authoritative server funnel counter.
- A new local admin UI copy patch renames this metric **Orders created**; makes the caveat explicit in the funnel; aligns Store Brain UI/PDF/summary and the admin MCP description. Test `036-checkout-funnel-semantics.test.ts` (4/4) confirms source event ordering and truthful copy. Reached-checkout sessions are still not recorded as an independent metric.
- Read-only post-migration anonymous HTTP proof: all four public catalog views respond HTTP 206 with 6 products / 35 variants / 9 images / 3 packages; direct raw products/variants/images/packages all return HTTP 401. Eight of eight checks passed, no mutations.
- Custom-domain additional viewport read-only QA 320px and 768px: correct regular kit vs sticky prices, 0 JS errors/5xx/overflow; 0/4 viewport failures across 320/375/536/768.
- GitHub main security commit `6c0d7f91711508c055605d34492d69283aaa5f21` passed full protected pre-push guard and is verified at origin/main. Lovable latest frontend SHA observed as first release `1048224fd`; this subsequent security commit has only SQL/tests/docs, and production SQL was applied separately.

## Business truth and open P0 gates
- MCP `store_operations_health` for Obsidian `fcab8016-5601-4470-92fe-851983087dfb`: active published, preorder=true, 30 variants, stock=0, reserved=0, 0 package-price mismatches. Preorder flag allows stockless sales, but real checkout still untested. No silent stock fabrication.
- MCP analytics 30 days: 231 store views, 115 product views, 11 cart adds, 0 checkout starts, 0 paid orders. Funnel may be a usability/attribution issue; do not infer its cause from counts alone.
- HitPay is configured in sandbox; live credentials exist but no live charge authorized. Store Brain remains a draft insights tool.
- Two SEO warnings (title/meta) on Obsidian product; FAQ/JSON-LD/feed otherwise passed MCP diagnosis.
- 19 original annotations remain in `tasks.md` and `analysis.md`. Releases need paid sandbox payment/webhook/receipt verification, member/XP/promos, 320/375/536 admin mobile screenshots, marketplace real seller templates, notification consent tests and Seller Centre acceptance. Do not declare sales-ready solely on this release.

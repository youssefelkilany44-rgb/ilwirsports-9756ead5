# Spec 037 — Agent 5 integration / conflicts / release evidence (23 Nov 2026)

This is a source-branch handoff, **not** a declaration of production acceptance. The canonical 19 owner IDs and 16 remote MCP families remain on draft PR #177, which must be preserved in integration.

## Confirmed repository and release identity
- GitHub repository: `youssefelkilany44-rgb/ilwirsports-9756ead5`.
- At check: main `ceac735c9b2e71570bc150f8ac19d5258a59cde2`; Lovable project ID `30f83fcd-12f5-4c50-9ee3-df47d5332543` imported that same SHA. Production `/version.json` previously returned `build:unknown`; exact deployed git identity is **unverified**.
- PRs #175–#184 all open, **draft and unmerged** at this checkpoint. Mergeable=GitHub graph result is **not** a security, CI, finance or browser approval.

## Dependency / conflict ownership findings
| PRs | Confirmed overlap or dependency | Safe next step |
|---|---|---|
| #177 → #182 | Agent4 MCP PR #182 is stacked on the canonical-ledger branch #177 | Independently review #177; merge ledger first under required gates, then refresh #182 base and verify roles |
| #175 and #184 | Identical patch to `src/lib/cart.functions.ts` (confirmed byte-for-byte GitHub patches) | Integrate the once-reviewed consolidated #184 fix; do not duplicate |
| #176 → #178, and #184 | #178 is stacked on #176. #184 separately supersedes and expands financial/reporting code | Finance owner must diff reconciliations and tests; do not double-merge |
| #178 and #184 | Both create the exact migration path `supabase/migrations/20261123130000_spec037_atomic_store_sales_snapshot.sql` with **different SQL bodies**: #178 73 lines, #184 189 lines | **P0:** choose one reviewed forward-only migration, target PostgreSQL two-session concurrency/ACL/provider capture/refund/rollback receipts first |
| #179 with #184 | #179 labels all-status MCP gross as not captured revenue; #184 makes financial report capture/refund reconciliation | Keep both API semantics distinct; do not report all-status gross as provider captured sales |
| #181, #183, #180 | React merchant UX, catalog imports and Agent5 attribution have cross-contract dependencies | Resolve catalog id and order-kind shape, rerun focused tests, integrate only coherent reviewed slices |

## GitHub Actions pre-step failure, not validated as a code failure
All inspected PR heads from #175 through #184 returned failed workflows, including unrelated typecheck, Vite, smoke and migration checks. Sample typecheck jobs #177 `137650886814`, #180 `137688748223`, #184 `137770979407` have no recorded steps; fetching job steps returned empty arrays; job logs returned `404 BlobNotFound`. Legitimate rerun of #177 workflow `45162419744` was accepted, but attempt 2 typecheck job `137801173550` also failed with `steps:null` and `logs_url:null`. This establishes a persistent **pre-step CI execution blocker** but not its account/billing/runner root cause. Inspect GitHub Actions run annotations and account usage/budget/runner availability with owner access. Do **not** waive checks, fabricate green CI or merge unsafe branches.

## Agent 5 A11/A12 source repair in #180 (separate from production)
- Merchant catalog feed item id truth: `product_id:variant_id`. Prior ProductDetail used product ID; add-to-cart used variant ID; checkout success used order-line ID. The old Meta feed test fabricated matching IDs and therefore missed the real mismatch.
- Introduce shared `src/lib/store-catalog-event-id.ts`; update feed builder, live product view, add-to-cart, quote-backed checkout and purchase attribution. Explicit sandbox receipt Purchase and preview/sandbox storefront conversion events no longer send ad/GA4 conversions. Missing quote/cross-provider match stays unverified, and source identifiers do not prove Meta/TikTok provider acceptance.
- Source regression: `bunx vitest run src/test/026-meta-pixel-feed-ids.test.ts src/test/commerce-events.test.ts src/test/commerce-events-dedupe-consent.test.ts src/test/t072-ga4-money-authority.test.tsx src/test/purchase-emission-auth.test.ts --reporter=dot`: **39 tests in 5 files PASS**, exit 0. Further TypeScript/guard evidence recorded separately when complete.
- Store Brain recommendation proposals remain draft only with source-window evidence; no automated campaign execution or false uplift/revenue claim.

## Acceptance ledger — not silently ticked
- Registered: **19/19** canonical owner IDs (in draft #177).
- Reviewed/merged/deployed/fully live accepted: **0/19** by end-to-end per-annotation evidence.
- MCP families recorded: **16/16** (in draft #177); fully remote/live accepted **0/16**.
- Agent 5 owns A11 and A12 source and acceptance, but neither is live-accepted. Other owners: Agent 1 A13/A14/A17 and backend A15; Agent 2 A01/A02/A03/A07/A16/A18/A19 and frontend A15; Agent 3 A04/A05/A06/A09/A10; Agent 3/4 A08.
- Guest production 375px prior smoke: 27/28 passed, one exact `version.json` SHA proof failed. **This tests earlier production, not PR #180**. Signed-in, 320/493/768/1280, sandbox rails, provider attribution and remote laptop-off tests still OPEN.

## Release gates still NOT DONE
Independent Elephant/Goldfish review and security check; actual GitHub CI runners; finance migration target preflight and two-session concurrency; controlled QA account/browser sessions; production privacy-safe provider diagnostics; merged exact GitHub SHA; Lovable imported/published same SHA; domain release identity, logs and jobs; per-annotation live proofs. Ego Lite is not on PATH on the connected Windows PC; official installer requires user-side onboarding and a dedicated QA profile, not silent Chrome cookie import.

**Verdict: STORE NOT READY.** No migration, real payment, stock change, customer charge, main merge or Lovable deployment occurred in this Agent5 checkpoint.

## 24 Nov MYT: GitHub failure message resolved via authenticated check-run annotation
The source of the 22 workflow pre-step failures is **now explicitly identified by GitHub**: check-run 137812718262 (PR #180 head 1573e9463) has 1 failure annotation: "The job was not started because recent account payments have failed or your spending limit needs to be increased. Please check the 'Billing & plans' section in your settings". Repo Actions are enabled with allowed_actions=all, workflow token read access. This **supersedes** the speculative runner/quota-root-cause language above. The connected Git credential can read repo Actions but billing usage endpoints return 404, so it cannot distinguish failed payment vs spend cap vs billing hold, and cannot safely unlock any paid budget. GitHub owner must inspect Payment information and Budgets and alerts. Do not waive CI or spin up an unsafe self-hosted runner as a bypass.

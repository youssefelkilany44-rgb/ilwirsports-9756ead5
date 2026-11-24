# Spec 037 — Free, evidence-backed release route (24 Nov 2026)

**Release controller:** Agent 5 integration lane. **Mode:** hold new feature-branch pushes while GitHub Actions is billing-blocked. No paid CI, new hosting, GitLab mirror, or security bypass authorized. This runbook documents a release candidate pathway, not a release permission or production deployment receipt.

## GitHub Actions incident and controls
- On PR #180 head `3833bc8925f9ff344f385dcc46da0088f64d4265`, all 22 PR workflow runs failed before executing job steps. Previous Typecheck check-run 137812718262 annotation explicitly says: “The job was not started because recent account payments have failed or your spending limit needs to be increased. Please check the 'Billing & plans' section in your settings.” `actions/permissions` showed enabled=true and allowed_actions=all; payment type remains unknown.
- Current repo has 54 workflow YAML files (counted locally); a push triggers about 22 broken PR workflows. Do not retry them. Do not edit TypeScript, cancel/re-run or use `[skip ci]` to claim a fix.
- GitHub connector `GET /branches/main/protection` yielded **403 Resource not accessible by integration**. Ruleset GET yielded **403 Upgrade to GitHub Pro or make this repository public**. Therefore exact effective required checks remain **UNVERIFIED**, and no agent can honestly assert there are none or remove them.
- GitHub's official [Disable/enable workflows](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows) and [repository Actions settings](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository) document the owner-controlled stop mechanism. No API write connector is available here for repository Actions admin settings.
- **Owner/admin action before the next push:** sign into GitHub repository Settings → Branches / Rules → Rulesets and record required checks, review rules and admins. If a required check exists, **do not disable its workflow** without an explicit, audited equivalent gate and authorized protection-policy change. Then Settings → Actions → General can disable Actions at repository level (or each failing automatic workflow can be disabled individually in Actions) to stop recurring doomed jobs and emails. This is a visible owner-controlled policy change, not an application-code patch. Ensure GitHub Actions security workflows are replaced in the manual checklist before disable.
- If the account still blocks a required server check and owner will not pay, **hold merge** until admin policy can be legitimately migrated to a reviewed free gate; never forge a green status, disable branch protections through code, force-push main or create a shadow paid pipeline.
- GitHub's notification preferences can reduce email but **do not stop jobs**; hiding email alone does not solve release gating.

## Free controls before any integration
1. **No parallel writers**: each of Agents 1–4 owns its isolated branch; Agent 5 owns only the 28-ID canonical ledger, integration candidate and production publication. The branch at hand must be clean; never modify the dirty repository root or another agent's worktree.
2. **Diff and permission review**: fetch origin/main and the current exact PR SHA; compare file collisions and migrations, verify source-derived money, catalog identity and guest/auth/PII boundaries. Independent reviewer must actually read the diff; a failed Codex or comment-only review is not approval.
3. **Focused regression matrix**: run changed-file Vitest/Node tests, including payment sandbox negative cases, add-to-cart canonical ID, library authorization, A20–A28 route/mobile, all 19+9+16+18 ledger guard tests. Capture command, exit code and SHA.
4. **Serialized TypeScript**: `node --max-old-space-size=8192 ./node_modules/typescript/bin/tsc --noEmit` on one worktree at a time after confirming memory headroom; do not start concurrent TS processes or kill unrelated apps. Never claim green after an OOM.
5. **Protected repository gate**: `node scripts/pre-push-main-guard.cjs` must print `PRE-PUSH GUARD: OK`; `node scripts/review-diff.cjs`, `git diff --check`, frozen `bun.lock`, migration scanner, session-core contracts, and privacy/security/a11y tests must be green. Do not run expensive local Vite production builds; `AGENTS.md` explicitly prohibits this without a separate owner instruction.
6. **Database**: migrations require independent SQL review, isolated two-session PostgreSQL concurrency and RLS grants proof, owner-approved production order with lock plan, rollback and actual receipts. PGlite tests alone never authorize target production DDL or live-money/inventory writes.
7. **Provider build**: Lovable must import exact merged main SHA; get build result, then only the integration lead invokes authorized Lovable deployment. Import ≠ build ≠ deployment ≠ production. Do not prompt Lovable AI agent (could spend credits) without exact owner authorization.
8. **Proof of live identity**: verify `https://ilwirsports.app/version.json` is real generated source SHA, deployment ID/build and provider headers; if it says `build: unknown`, mark identity **FAIL** and do not falsely tick deployment. Probe canonical site, store, orders, library and other key routes, then real Ego Lite desktop/mobile and role-based checks.
9. **QA/reconcile**: guest plus approved QA profiles at 320,375,493,768,1280. Capture screenshots, console, network failures, backend read-only responses, signed sandbox provider and MCP receipts. No personal cookie migration, unauthorized live-money charges, hidden inventory changes or fake shoppers.
10. **Evidence closure**: only integration lead updates seven columns for each A01–A28 and report 19/9/28/16 counts. Only LIVE_ACCEPTED plus owner receipt closes an ID; if fail reopen exact row and assign agent.

## Agent ownership and integration order
- **Agent 1:** PR #184 money, payment, stock; resolve different SQL versions of `20261123130000_spec037_atomic_store_sales_snapshot.sql` in #178/#184; keep unsafe migrations unmerged; verify signed HitPay sandbox and category-specific financial states.
- **Agent 2:** PR #181 UX for A01/A02/A03/A07/A15/A16/A18/A19 and **A20–A25** customer header, library, Orders/support, abandoned/savings, wishlist and cart. Provide five viewport evidence and guest/auth negatives.
- **Agent 3:** PR #183 for A04/A05/A06/A09/A10 and **A26–A28** personalization/taxonomy/localization. Live guest /store currently shows mixed-language physical-gear buttons (A27/A28). Resolve catalog validity, SSRF and import rights.
- **Agent 4:** PR #182 stacked on #177. Hosted MCP release/permissions/durable receipts for all 16 families. Do not treat read-only echo as remote write acceptance; provide unauthorized and PC-off uptime negatives.
- **Agent 5:** PR #180 A11/A12 analytics and catalog event ID truth, this ledger, provenance, free validation, independent integration and final publish.
- Suggested sequence **#177 → #181 → #180 → #184 → #183 → #182**, adjusted for actual conflicts and review. Do not merge redundant #175/#176/#178/#179 code if #184 supersedes it; identical filename does not mean identical SQL.

## Negative release decisions
- Branch protection or Actions admin settings unverified → no policy bypass.
- No independent review or focused guard failure → no merge.
- Critical P0 payment, capture/refund, inventory, entitlements or unauthorized MCP write risk → no production.
- No exact Lovable SHA, provider build or deployed identity → no STORE READY.
- A locally passing 28-ID ledger guard proves document integrity only, **not** any shipped feature.

## Current audit receipts
- 28-ID canonical ledger and nine detailed customer requirements in integration worktree branch `feat/037-integration-ledger-28-20261124` (based on PR #177).
- `node scripts/verify-spec037-owner-ledger.cjs` passes **19 + 9 = 28 / 16 MCP / 18 original workstreams**. `node --test scripts/test-spec037-owner-ledger.cjs` passed 7/7 including deletion negative controls.
- Ego Lite 0.6.3.17 installed on Windows, guest /store opened, 320px body width 320 (no horizontal overflow in that one viewport), category buttons simultaneously English/Malay/Arabic/Indonesian (A27/A28). 375/493/768/1280 and authenticated routes still **NOT ACCEPTED**; first screenshot attempt hit page-unresponsive navigation.
- Baseline main `ceac735c9b2e71570bc150f8ac19d5258a59cde2`, Lovable imported same. No new prod release identity, no Actions policy mutation, no remote payments, no main merge.

## Addendum — 24 Nov MYT guest QA, five viewport DOM and production HTTP
- Ego Lite task space 2 visited `https://ilwirsports.app/store`; tested viewport 320, 375, 493, 768 and 1280 CSS px, document scroll widths 320, 375, 493, 762 and 1274 respectively (no document horizontal overflow). At **every** viewport the live category control list included `ALL`, `PHYSICAL GEAR`, `PERALATAN FIZIKAL`, Arabic `عتاد رياضي`, and `PERLENGKAPAN FISIK`. **A27/A28 reproduced, not accepted**.
- Ego Lite `Page.captureScreenshot` failed at every viewport due an uncommitted main-frame navigation. Do **not** mark screenshot QA or console/network inspection passed. This is an Ego/browser page stability blocker, not evidence of a production app error.
- Public no-auth HTTP probes returned status 200 on `/version.json`, `/`, `/store`, `/orders`, `/library`, `/wishlist`, `/cart`, `/product/ilwir-obsidian-energy`, `/admin/store`. Status 200 on protected SSR route is not evidence of authorized content access.
- `/version.json` reports `build="unknown"`, `build_source="unknown"`, `source_integrity.status="complete"`, digest `2f112a3e71cf3e8a3dd6cf8e94efb1302346902b6975eaf654552500fb7deb42`, 2316 source files. `x-deployment-id` on landing includes `psr2.7066b40f-3ebb-46b7-8bd6-5741a4906b79.1796061072`; this is a hosting deployment identity, NOT a proven main SHA.
- Windows reported `VirtualAlloc failed` and a PowerShell CLR startup failure under low available virtual commit memory. 7/7 ledger Node tests passed, but a later `review-diff.cjs` attempt failed to perform a git diff due resource trouble. **Do not mark entire guard or code review green**; serialize and retry after headroom returns, without terminating other users' processes.

# ILWIR SPORTS — Running Ownership & Lane Segregation

Snapshot: 2026-09-13 03:35 UTC+8
Canonical Main: `50e31e66b4fcb37bec3bd63d0422f27ac986f8de`
Convergence Branch: `codex/wave0-convergence-0912`
Current Tip: `080868398a4ddbd0b8fe2b3bb2c0e7369cbf1302`

---

## 1. Domain Ownership Partition

### Agent 1 (Primary Release Commander — Implementation & Release)
- **Scope**: Backend, Store contracts, payments, refunds, membership business logic, inventory, database/migrations, auth/security integration, Flex state machine, Team League state machine, tournament state machine, importer/MCP, AdSense technical integration, FCM/email backend, final integration, release branch.
- **Dedicated Worktree**: `D:\app\ilwirsports2\_codex_work\wave0-convergence-0912`
- **Active Branch**: `codex/wave0-convergence-0912`

### Agent 2 (Quality Assurance & Visual Verification — Frontend & Browser)
- **Scope**: Independent browser QA, visual frontend defects (DEF-01 through DEF-08), responsive defects (320px/360px/390px), interaction defects, accessibility frontend fixes, copy/layout polish, UI regression tests, visual re-verification.
- **Status**: Completed Batches A-D, defended Release UX score 94/100, clean branch `antigravity/ui-convergence-0912` at tip `05b55df7d`. Cleanly merged into release branch `codex/wave0-convergence-0912`.

---

## 2. Active Tasks Matrix

| Task ID | Agent | Lane | Worktree | Base SHA | Branch | Files Owned | Files Forbidden | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **W0-MEM-001** | Agent 1 | `plan` (Codex Astra) | `_codex_work\wave0-convergence-0912` | `2478b2941` | `codex/wave0-convergence-0912` | `src/test/membership-tier-resolution-fail-closed.test.ts`, `src/lib/membership.functions.ts` | Agent 2 UI components | Completed (100% Hermetic) |
| **W1-STORE-001..004** | Agent 1 | `feature` (OpenCode Muse Spark) | `_codex_work\wave0-convergence-0912` | `a9d5f70e9` | `codex/wave0-convergence-0912` | `src/lib/store-admin.functions.ts`, `src/lib/store-feed.server.ts`, `src/lib/mcp/tools/feed-preview-diff.ts`, `supabase/migrations/20260912120000_orders_paid_at.sql` | Agent 2 UI components | Completed (Verified Green) |
| **W1-MCP-001..002** | Agent 1 | `feature` (OpenCode Muse Spark) | `_codex_work\wave0-convergence-0912` | `a9d5f70e9` | `codex/wave0-convergence-0912` | `src/lib/mcp/tools/_admin.ts`, `src/test/mcp-admin-list-tables.test.ts`, `src/test/public-catalogue-boundary.test.ts` | Agent 2 UI components | Completed (Verified Green) |
| **C0-HITPAY-001** | Agent 1 | `implementer` (OpenCode Muse Spark) | `_codex_work\wave0-convergence-0912` | `3c767d123` | `codex/wave0-convergence-0912` | `src/routes/api.public.webhooks.hitpay.ts`, `src/lib/hitpay-idempotency.server.ts`, `src/lib/provider-amount-check.ts`, `src/test/hitpay-webhook-cas-hardening.test.ts` | Agent 2 UI components | Completed (12/12 passing tests, tsc clean) |
| **D0-MIGRATION-001** | Agent 1 | `implementer` (OpenCode Muse Spark) | `_codex_work\wave0-convergence-0912` | `e2e3c08e8` | `codex/wave0-convergence-0912` | `src/lib/admin.functions.ts`, `supabase/migrations/20260912090000_admin_public_schema_metadata.sql`, `scripts/verify-pending-migrations.mjs`, `src/test/pending-migrations-safety.test.ts` | Agent 2 UI components | Completed (8/8 passing tests, tsc clean) |
| **R0-REFUND-001** | Agent 1 | `implementer` (OpenCode Muse Spark) | `_codex_work\wave0-convergence-0912` | `b2c362e32` | `codex/wave0-convergence-0912` | `src/lib/refund/refund-order.ts`, `src/test/refund-partial-and-concurrency.test.ts` | Agent 2 UI components | Completed (11/11 passing tests, tsc clean) |
| **W0-ADSENSE-001** | Agent 1 | `implementer` (OpenCode Muse Spark) | `_codex_work\wave0-convergence-0912` | `9176634bb` | `codex/wave0-convergence-0912` | `src/components/ads/AdSenseLoader.tsx`, `src/test/adsense-consent-default-closed.test.ts` | Agent 2 UI components | Completed (7/7 passing tests, tsc clean) |
| **DEF-01..08** | Agent 2 | `implementer` | `_antigravity\ui-convergence-0912` | `28d9764b7` | `antigravity/ui-convergence-0912` | UI components & visual layouts | Backend contracts, migrations, payments | Completed & Merged (`d680b1757`, 94/100 UX) |
| **MIG-PACKET-001** | Agent 1 | Orchestrator | `_codex_work\wave0-convergence-0912` | `6a5d5f844` | `codex/wave0-convergence-0912` | `docs/ai/PRODUCTION_MIGRATION_PACKET.md` | - | Completed (`9563c4b0e`, OWNER_ACTION_REQUIRED) |

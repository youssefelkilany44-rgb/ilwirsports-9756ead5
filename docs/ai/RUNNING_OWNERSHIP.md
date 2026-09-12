# ILWIR SPORTS — Running Ownership & Lane Segregation

Snapshot: 2026-09-12 19:10 UTC+8
Canonical Main: `50e31e66b4fcb37bec3bd63d0422f27ac986f8de`
Convergence Branch: `codex/wave0-convergence-0912`
Current Tip: `b1de3401d4a84f645bd0af081dc9ca7a631c9f1a`

---

## 1. Domain Ownership Partition

### Agent 1 (Primary Release Commander — Implementation & Release)
- **Scope**: Backend, Store contracts, payments, refunds, membership business logic, inventory, database/migrations, auth/security integration, Flex state machine, Team League state machine, tournament state machine, importer/MCP, AdSense technical integration, FCM/email backend, final integration, release branch.
- **Dedicated Worktree**: `D:\app\ilwirsports2\_codex_work\wave0-convergence-0912`
- **Active Branch**: `codex/wave0-convergence-0912`

### Agent 2 (Quality Assurance & Visual Verification — Frontend & Browser)
- **Scope**: Independent browser QA, visual frontend defects (DEF-01 through DEF-08), responsive defects (320px/360px/390px), interaction defects, accessibility frontend fixes, copy/layout polish, UI regression tests, visual re-verification.
- **Forbidden to Agent 1 while active**: UI files owned by Agent 2 (e.g. `HomeCompeteCard.tsx`, `FloatingAskPill.tsx`, `DiscoveryPrefsSheet.tsx`, etc.) until explicit handoff.

---

## 2. Active Tasks Matrix

| Task ID | Agent | Lane | Worktree | Base SHA | Branch | Files Owned | Files Forbidden | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **W0-MEM-001** | Agent 1 | `plan` (Codex Astra) | `_codex_work\wave0-convergence-0912` | `2478b2941` | `codex/wave0-convergence-0912` | `src/test/membership-tier-resolution-fail-closed.test.ts`, `src/lib/membership.functions.ts` | Agent 2 UI components | In Progress |
| **W0-TIMEOUT-001** | Agent 1 | `worker` (Agy Gemini Flash) | `_codex_work\wave0-convergence-0912` | `2478b2941` | `codex/wave0-convergence-0912` | `src/test/build-version-emitter.test.ts`, `src/test/eslint-console-rule.test.ts` | Backend core | Queued |
| **DEF-01..08** | Agent 2 | `feature` | Agent 2 Worktree | `28d9764b7` | `agent2/ui-qa-fixes` | UI components & visual layouts | Backend contracts, migrations, payments | Active (Agent 2) |

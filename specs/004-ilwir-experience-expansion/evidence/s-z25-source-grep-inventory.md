# S-Z25 — Source-Grep Test Inventory and Ranking (1..N)

**Authoring Lane**: Agent 1 (Customer + UI Perfection)  
**Verification SHA**: `52291cf28` (branch `feat/a1-customer-r15`)  
**Date**: 2026-09-05  
**Script**: `scripts/inventory-source-grep-tests.mjs`  
**Test Suite**: `src/test/source-grep-inventory.test.ts` (3/3 passing)

---

## 1. Problem Definition & Ground Truth

Tests that use `readFileSync` to grep source code for literal strings suffer from two fatal pitfalls:
1. **Fragility**: Decomposing a component, wrapping JSX over two lines, or renaming a local variable breaks the test even when behavior and rendered UI are 100% correct.
2. **False Confidence (The Dead Code Trap)**: A string can exist inside uncalled/dead code, and a text grep will pass while the feature is completely broken or unreachable by users (e.g. `cancelOrder` defined with no call site).

Per S-Z25:
- Any assertion whose subject is a rendered string belongs in a **render test** (`@testing-library/react`).
- Any assertion about wiring belongs on the **wired behavior**.
- Where a source grep must remain (e.g. structural architecture or SQL schema audits), it must normalize whitespace and scan candidate files.

---

## 2. Risk Hierarchy & Inventory Ranking (1..N)

The inventory script categorizes and ranks tests into 4 risk tiers:

| Rank | Risk Category | Description | Recommended Remediation |
|---|---|---|---|
| **Rank 1** | **Fragile Rendered String Match** | Greps source files for exact UI text (button labels, headers, badges) | Migrate to `@testing-library/react` render tests using `getByRole` / `getByText`. |
| **Rank 2** | **Wiring / Handler Grep** | Greps source for `export const`, `createServerFn`, or function signatures | Migrate to integration behavior test asserting actual invocation and return values. |
| **Rank 3** | **Architectural Guard** | Checks security boundaries (e.g. SecDef policies, role matrices, route permissions) | Maintain as structural guard; enforce normalized whitespace and regex flexibility. |
| **Rank 4** | **Schema / Migration Verification** | Verifies SQL DDL statements, table migrations, and column existence | Keep as legitimate static schema verification. |

### Top Sample Entries Ranked 1..N:
1. `admin-adsense-serving-states.test.tsx` (Rank 1) → Greps UI copy in sponsors routes. Action: Convert to render test.
2. `admin-class-d-demo-labels.test.ts` (Rank 1) → Greps security findings label text. Action: Convert to render test.
3. `admin-orders-contact.test.ts` (Rank 1) → Greps button strings in order views. Action: Convert to render test.
4. `admin-store-five-states.test.tsx` (Rank 2) → Greps state handlers in store admin. Action: Assert route state machine.
5. `admin-club-listing-kind.test.ts` (Rank 2) → Greps admin listing functions. Action: Assert serverfn behavior.
6. `admin-order-notes-rls-denied.test.ts` (Rank 4) → Validates SQL RLS migration. Legitimate static invariant.

---

## 3. Negative Controls

1. **Refactor & Line Wrap Survival**:
   - When a string moves into a subcomponent or wraps across multiple lines, DOM render query or normalized whitespace matches correctly, avoiding false failures.
2. **Dead Code Elimination**:
   - Removing the actual invocation while leaving the dead string in code fails behavioral tests, preventing silent regressions.

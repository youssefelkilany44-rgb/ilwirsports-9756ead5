# Spec 021 — Lane ADM evidence (partial: T026–T028)

Date: 2026-10-18. Branch `fix/017-launch-blockers`. Not a lane self-audit: T029–T037 remain open.

## Tasks closed

| Task | Result | Evidence |
|---|---|---|
| T026 Unify server and UI admin checks | Done | `admin-authority-parity-021` 14/14, exit 0 |
| T027 `listAdminRecipientIds()` seam | Done | `021-admin-recipient-parity` exit 0; `admin-recipient-parity-021` exit 0; `notify-admins-on-sale` 10/10, exit 0 |
| T028 MCP admin check on the same authority | Done (by test, no duplicate logic) | `mcp-registry-count` exit 0; `mcp-store-current-authority` exit 0 |

## Changes in this pass

- `src/lib/admin-nav-prefs.functions.ts`: the literal gate `admin | store_manager | moderator` refused a super_admin-only account. It now accepts `ADMIN_AUTHORITY_ROLES` plus the two scoped roles, which the admin shell already admits. Scoped roles are kept (narrowing them would remove their own pinned tabs; 10-03 forbids that).
- `src/lib/store-paid-delivery.server.ts` and `src/lib/wishlist-admin.functions.ts`: the copied `["admin","super_admin"]` pair now reads the shared `ADMIN_AUTHORITY_ROLES`.
- `src/test/admin-authority-inventory-021.test.ts`: the precondition `expect(sites.length).toBeGreaterThan(0)` was stale. Every exact `.eq("role","admin")` site is now removed (independent grep: 0). The test now asserts zero exact sites, so a reintroduced one fails with its file name.

## Red then green

- RED: `admin-authority-parity-021` 2 failed / 12 passed (nav-prefs literal; copied pair).
- GREEN: `admin-authority-parity-021` 14/14, exit 0.
- Inventory: failed on the stale `> 0` precondition; corrected to assert zero exact sites; 3/3, exit 0.

## Regression set (serial, one vitest process per file)

| File | Exit |
|---|---|
| src/test/021-admin-recipient-parity.test.ts | 0 |
| src/test/admin-recipient-parity-021.test.ts | 0 |
| src/test/mcp-registry-count.test.ts | 0 |
| src/test/admin-authority-inventory-021.test.ts | 0 (after correction) |
| src/test/admin-data-contract-inventory-021.test.ts | 0 |
| src/test/admin-sql-inheritance-021.test.ts | 0 |
| src/test/admin-pulse-error-integrity.test.ts | 0 |
| src/test/support-chat-attribution.test.tsx | 0 |
| src/test/mcp-store-current-authority.test.ts | 0 |
| src/test/admin-sidebar-pinned-tabs.test.tsx | 0 |
| src/test/notify-admins-on-sale.test.ts | 0 |
| src/test/staff-role-consolidation-021.test.ts | 0 |

Typecheck: `NODE_OPTIONS=--max-old-space-size=4096 node_modules/.bin/tsc --noEmit` exit 0, zero diagnostic lines (`outputs/SPEC021_TSC_T026_20261018.log`).

## Not claimed

- T019 stays open (membership h1 is COM, after T050).
- T029–T037 (exact KPI aggregates, paging, KPI states, neutral timezone, user journey, audit, self-audit) are NOT started.
- Club `owner`/`admin` role checks are club-scoped and were deliberately left unchanged.
- Live admin authority is UNVERIFIED until the owner applies `20261017090000_has_role_admin_superset.sql`. The TypeScript set does not depend on that migration.

## Skills (actually loaded this pass)

| Skill | Used for |
|---|---|
| security-review | Authorization review: scoped roles preserved, no admin widening, fail-closed gates |
| react-testing | Test shape for the parity and inventory assertions (string and source contracts; no framework mocks) |

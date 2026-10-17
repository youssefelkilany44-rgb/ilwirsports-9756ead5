# PRD — Admin (Mission Control, analytics, user journey, store ops)

**Owning specs**: 009, admin-order-management, 021 (authority, limits, KPI states, journey) | **Status**: partial
**Code anchors**: `src/routes/admin.index.tsx` (KpiCards 127–134), `src/lib/auth-fallback-log.ts` (`withLoggedAuthFallback` 56–84), `src/lib/staff-guard.server.ts` (`assertStaff` 55–66), `src/lib/require-admin.server.ts`, `src/lib/admin-user-activity.functions.ts`, `src/lib/admin-player-command.functions.ts`

## 1. Goal

Operators see true numbers, complete lists and a single user's journey, with authority that is correct for every role.

## 2. Roles

`super_admin ⊇ admin` everywhere (SQL + TS). Scoped: `store_manager` (store), `tournament_manager` (competitions), `moderator` (reports). Scoped roles never gain admin.

## 3. Journeys

- Daily check: Mission Control KPIs (states: loading / loaded / empty / error / **session expired → Re-sign in**).
- Investigate a user: `/admin/users` → user → **Journey** tab: merged timeline (signup, onboarding, sessions, payments, orders, clubs, support, reports, suspensions, membership, page events), cursor paging, read audited, no private contact fields.
- Lists: orders, analytics, installs, audit, errors, XP audit — paged with exact totals "showing X–Y of Z".
- Store ops: products/orders/refunds (refund needs charge ID resolved from request payments).

## 4. Requirements (021)

FR-011..FR-019: has_role superset; canonical TS helper; recipient de-dup; scoped roles unchanged; server aggregates; pagination with totals; KPI states; journey sources; journey privacy/audit/cursor.

## 5. Metrics

SC-005 (super_admin parity 100%), SC-006 (0 capped KPIs), SC-007 (journey lookup < 30 s).

## 6. Open items

Analytics retention window; export of journey (not in 021).

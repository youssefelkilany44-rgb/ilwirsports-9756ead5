# Plan 023 — how we build it

## 0. Decision: stay on TypeScript (no Rust / Go rewrite)

- **Why the errors happened.** Both session errors are app-logic mistakes, not language problems:
  - a route file put under a parent that has no `<Outlet/>`;
  - a query that returned `undefined`.

  Rust or Go would not have caught either. Both still need a route and a cache rule.
- **What a rewrite would cost.** It would throw away:
  - TanStack Start SSR;
  - Lovable publishing;
  - Supabase RLS;
  - the 100+ MCP tools.

  It would also take months and bring new bugs.
- **What actually makes sessions error-free:**
  1. contract tests for every link we hand out (FR-004);
  2. a "never undefined" rule for query functions (FR-003);
  3. pure, tested business rules (formations, tick rule, WhatsApp text);
  4. DB constraints for races (unique slot);
  5. the Phase D live link check after every Publish.

## 1. Architecture
- **Data:** 3 new tables (`session_lineup_settings`, `session_lineup_spots`, `session_private_links`).
  - All writes go through SECURITY DEFINER functions with `SET search_path = pg_catalog, public`.
  - The claim RPC is the only client-callable write.
  - Host/staff writes run from guarded server code using service_role RPCs.
  - Migrations: `20261026130000_session_lineup.sql` (tables + RLS + RPCs + triggers) and
    `20261026130100_session_private_links.sql`. Each comes with a PGlite test that seeds a session, participants and
    a payment.
- **Pure modules** (no imports from server code, unit-tested):
  - `src/lib/lineup/formations.ts`;
  - `src/lib/lineup/payment-tick.ts`;
  - `src/lib/lineup/whatsapp-list.ts`;
  - `src/lib/lineup/lineup-view.ts` (merges settings + spots + participants + payments into the view model).
- **Server:** `src/lib/lineup/lineup.functions.ts` (createServerFn: get lineup, claim, host move, host settings, set
  WhatsApp group) and `src/lib/lineup/lineup.server.ts` (shared logic used by the server fns AND the MCP tools — one
  code path).
- **UI:**
  - `src/components/sessions/lineup/` — `LineupPitch.tsx`, `LineupTeamTabs.tsx`, `PickSpotSheet.tsx`,
    `YoureInSheet.tsx`, `HowThisSessionWorks.tsx`, `TeamsLineupStep.tsx` (wizard block).
  - Mounted in `src/routes/sessions.$sessionId.tsx` and the guest preview `PublicSessionPreview` (read-only pitch).
- **MCP:** new tool files in `src/lib/mcp/tools/` named as in FR-017. Each calls `lineup.server.ts` or
  `session-payment-ops.server.ts`.

## 2. Order (each phase ends green and committed)
- **P1:** link fixes (FR-001..006). This is the smallest, highest-value change and is shippable alone.
- **P2:** page clarity (FR-007).
- **P3:** lineup data + pure modules + server (FR-008..010, 012, 014).
- **P4:** lineup UI + join flow + wizard (FR-011, 013, 015, 016).
- **P5:** MCP (FR-017).
- **P6:** Flex visuals (FR-018).
- **P7:** i18n sweep + final gate (FR-019).

## 3. Risks and how the plan handles them

| Risk | Guard |
|---|---|
| Two players take one slot | DB unique index + friendly "just taken" error |
| Join succeeded but claim failed | one RPC transaction `join_and_claim` (or documented rollback), with a test |
| Leaking the WhatsApp group link to guests | separate table, participant-only RLS, test as anon + outsider |
| Receipt image leak | signed URL 10 min, host/staff only, audited, never in a list response |
| Breaking participant column grants (live narrowed) | new tables only; never ALTER `session_participants` |
| Breaking Flex | Flex work is presentation-only; diff must show no Flex server/SQL change |
| Long session page gets longer | regroup into an accordion + one Host tools section; measure scroll height before/after at 375 px |
| Route tree out of date | regenerate with the coordinator's tool after every route file add/rename |

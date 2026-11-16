# R171 — Store analytics ledger parity & CSV safety (16 Nov 2026 MYT)

## Phase A — reproduced against current main 189121259
- UI backend `getStoreAnalytics` counted checkout/payment states from server-emitted `store_events`, but used an unordered `.limit(20000)` without pagination. A low PostgREST max-rows cap silently omitted payment failures.
- The `admin_get_store_analytics` MCP tool instead counted the browser `analytics_events` checkout/payment names. A client can emit stale or unverified events; the MCP view could disagree with the actual server ledger.
- The admin Store Analytics CSV exporter hand-quoted version labels and did not call existing `csvSpreadsheetCell`; this could emit spreadsheet formulas from untrusted version names.
- No provider billing, payment, customer or migration changes are necessary.

## Phase B — implemented in isolated worktree
- New `src/lib/store-analytics-money-events.ts` centralises exact-count, stable ID-ordered pagination of server `store_events` while failing closed on incomplete reads.
- UI and MCP both obtain checkout and payment outcome counts from that helper; client `analytics_events` remain directional store/product views and cart-adds. The MCP now splits `funnel` (live) from `preview_funnel` (preview) so staged checkout/test publishing cannot inflate real-store conversions.
- CSV export uses `csvSpreadsheetCell`, preserving numeric columns and the existing Excel-resistance behaviour.
- TDD negative controls reproduced three failures before source changes, then one more for live/preview mixing. Five suites subsequently passed 56/56 (pagination, mode isolation, revenue, registered-email, manual-payment funnel and CSV safety).

## Phase C / D — acceptance boundaries
- [ ] TypeScript 8 GB heap, source diff review, protected pre-push-main guard and tests after final changes.
- [ ] Reviewed PR/merge onto up-to-date GitHub main, Lovable exact-source import, production publish without Lovable AI messages, custom-domain deployment ID and live smoke.
- [ ] Authenticated real staff browser Store Analytics/CSV with 320/375/505/desktop, legitimate paid/sandbox modes and signed-off Excel open/save/reopen fixture.
- [ ] Independent production reconciliation of exact server ledger counts and UI/MCP numbers, with privacy rules intact. Do NOT claim checkout starts are merely page visits, and never send real payments.

## Preservation
The other owner annotation groups (A01–A166, earlier specs 001–036, session join, Growth Atlas, marketplace/SEO) retain their existing checked/unchecked statuses. R171 does not close their independent acceptance requirements.

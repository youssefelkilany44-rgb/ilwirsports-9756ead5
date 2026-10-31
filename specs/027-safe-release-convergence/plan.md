# Implementation Plan: Safe Release Convergence

**Branch**: `work/ms-1028` | **Date**: 2026-10-30 | **Spec**: `specs/027-safe-release-convergence/spec.md`

**Input**: Feature specification from `specs/027-safe-release-convergence/spec.md`

## Summary

Complete the approved safe first release by preserving the existing TanStack Start, React, Supabase, Cloudflare, Capacitor, and MCP architecture and changing only demonstrated gaps. Session creation keeps its persisted-UUID navigation guard and gains a non-duplicating delayed-outcome recovery state. Football and Futsal bench capacity reuse `session_lineup_settings.position_limits.SUB` and the existing atomic lineup RPC. Session realtime expands to participant and lineup changes with reconnection reconciliation and viewer-safe query invalidation.

Payment, notification, campaign, worship, map, and profile work is verification-led: repair only source- or runtime-proven defects, keep HitPay in sandbox, and do not claim live behaviour without independent evidence. Marketplace exports become selection-aware and reject every incomplete commercial row rather than manufacturing identifiers, prices, stock, images, or parcel values. MCP bench changes use the existing preview/confirm/save path. Recap links to the automatically generated public story and never exposes a private draft.

Spec 007 T051/T053/T066 and its blocked rows remain owned by spec 007. Phase D remains gated on production `/version.json` reporting the exact pushed SHA.

## Technical Context

**Language/Version**: TypeScript 5.8, React 19, Node.js tooling; SQL/PLpgSQL for existing Supabase contracts.

**Primary Dependencies**: TanStack Start/Router/Query, Supabase JS and Realtime, Zod, Cloudflare Vite/Workers, Capacitor, Lovable MCP SDK, Firebase Cloud Messaging, `fflate`-based OOXML writer, Vitest 3.2, Testing Library, PGlite, and Playwright.

**Storage**: Existing Supabase/PostgreSQL tables and RPCs. Bench capacity persists in `session_lineup_settings.position_limits.SUB`; no duplicate bench column is planned. Marketplace parcel fields come from migration `20261030100000_product_parcels.sql`; their live applied state is unknown until an authorized read-only probe. No production migration is authorized by this plan.

**Testing**: Focused Vitest through `node ./node_modules/vitest/vitest.mjs` with a unit-only configuration; existing PGlite RPC harnesses; Playwright for populated two-account journeys; Chrome DevTools device emulation at `375x812x3` for DOM measurements. TestSprite is admissible only against a reachable deployed URL already running the change, never localhost or an older production build.

**Target Platform**: TanStack Start SSR on Cloudflare Workers, desktop/mobile browsers, and existing Capacitor shells. Phone layout at 375px and reduced motion are first-class targets.

**Project Type**: Full-stack web and mobile-web application with server functions, database RPCs, and MCP tools.

**Performance Goals**: No new numerical latency or throughput SLO. Use event-driven invalidation rather than polling, invalidate the shared session/lineup query prefixes only, and reconcile on subscription/reconnection/visibility return. Realtime delivery is promised only while the browser/OS permits connectivity, not as literal 24/7 background delivery.

**Constraints**: No automatic create retry without end-to-end idempotency; no temporary-ID navigation; no silent player removal on bench reduction; no private realtime payload reuse; no HitPay live activation; no invented catalog values or seller-template certification; no parallel MCP privilege/write path; no public link to private stories; no live mutation, publication, migration, or deploy without action-specific owner approval.

**Scale/Scope**: Six user stories covering session creation, live lineup/bench behaviour, payment/notification integrity, marketplace export, guarded assistant actions, and recap/worship/session polish. Existing completed fixes are verified and preserved. Broad redesign, new campaign capabilities, and unrelated historical checkbox inventory are out of scope.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Gate result | Design consequence |
|---|---|---|
| I — Git ≠ Live | PASS | Source, local, live-data, payment/notification, and deployed-browser evidence remain separate. Phase D requires exact deployed-SHA equality. |
| II — One Pricing Formula | PASS | Payment/export work does not reprice orders or introduce inline order-total arithmetic. Export reads stored variant/product price facts only. |
| III — RLS + Column Grants | PASS | Existing server functions and RPCs remain the authority. Realtime events trigger authorized refetches; private payload fields are not copied into public caches. Live RLS/grants require separate proof. |
| IV — Live Evidence | PASS | Green tests are not completion proof for deployed, database, browser, payment, or notification behaviour. Missing prerequisites become explicit blockers. |
| V — Fail Closed, No Fabrication | PASS | Unknown create outcomes do not retry; incomplete export candidates are rejected; failed reads are not described as genuine emptiness. |
| VI — Owner-Gated Actions | PASS | Sandbox remains active. No production migration, live key swap, real-user campaign, product publication, or deploy is included without fresh approval. |
| VII — Modesty + Brand Lock | PASS | No generative sports visual or sacred content is planned. Existing brand and worship boundaries remain unchanged. |
| VIII — Owning Authority | PASS | Host/admin/player capabilities continue through existing owning records and staff/host guards; MCP adds no role inference. |
| IX — Shipped Means Reachable | PASS | Bench controls are placed in the shared creation/edit component, export scope is stated at its existing buttons, and recap has a real story destination or fallback. |
| X — Payment Rail | PASS | Payment work is audit/fix only within existing payable journeys and verified sandbox processing. |
| XI — Spec Kit Discipline | PASS | This feature completes specify, clarify, plan, tasks, analyze, implement, and converge in order. Spec 007 is not duplicated. |
| XII/XIII — Identity + Staff Governance | PASS | Session/player identity and staff actions retain existing authority, audit, and confirmation rules. |
| XIV — Mobile Operational Clarity | PASS | Every changed surface includes relevant loading/empty/restricted/failed/success states and 375px/reduced-motion verification. |
| XV — Honest Completion | PASS | Reports use VERIFIED, FIXED LOCALLY, UNVERIFIED, BLOCKED, and NOT DONE according to evidence; blocked rows are not ticked. |

No constitution violations require a Complexity Tracking exception.

## Project Structure

### Documentation (this feature)

```text
specs/027-safe-release-convergence/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── session-creation.md
│   ├── lineup-realtime.md
│   ├── payment-notifications.md
│   ├── marketplace-export.md
│   ├── assistant-actions.md
│   └── recap-links.md
├── checklists/
│   └── requirements.md
└── tasks.md              # generated by /spec-tasks, not by /spec-plan
```

### Source Code (repository root)

```text
src/
├── routes/
│   ├── sessions.new.tsx                    # create outcome and recovery UI
│   ├── sessions.$sessionId.tsx             # shared session/lineup consumers
│   ├── sessions_.$sessionId.recap.tsx      # automatic story link/fallback
│   └── admin.store.products.tsx            # selection-aware export action
├── components/
│   ├── lineup/
│   │   ├── TeamsLineupStep.tsx             # create/edit bench control + payload
│   │   └── SessionLineupBlock.tsx          # canonical lineup query and share view
│   └── sessions/                           # existing verified session polish
├── hooks/
│   └── use-session-detail-realtime.ts      # participant/lineup invalidation
├── lib/
│   ├── lineup/                             # existing owning server path + RPC call
│   ├── mcp/                                # existing preview/confirm tools + links
│   ├── session-article/                    # automatic public story lookup
│   ├── sessions.functions.ts               # existing shared create authority
│   └── store/                              # pure export builder + staff server fn
└── test/                                   # focused unit/component/regression suites

supabase/migrations/                        # existing forward-only contracts only
e2e/                                        # populated browser acceptance journeys
```

**Structure Decision**: Keep all behaviour in the current owning boundaries. Add no second session creator, lineup persistence model, marketplace writer, notification service, or MCP mutation framework. New modules are limited to small pure helpers/hooks only when they remove duplication or make outcome/realtime behaviour testable.

## Phase 1 Design Summary

1. **Creation**: Model the original request as pending, delayed/unknown, succeeded, or definitely failed. Delay never cancels or retries the server write. Recovery preserves the draft and offers continued waiting or inspection of existing sessions. Only a validated persisted UUID opens session detail.
2. **Bench**: Add optional wire input `bench_per_team`, map it to `position_limits.SUB`, and preserve capacity-derived behaviour when omitted. Creation/edit UI shares `TeamsLineupStep`; all writes use `saveLineupSettings` and `host_set_lineup_settings` so locking, atomic reduction checks, audit, and notifications remain authoritative.
3. **Realtime**: Subscribe to all participant events and lineup spot/settings events. Invalidate the existing session and `["session-lineup", sessionId]` prefixes rather than constructing roster state from payloads. Reconcile after `SUBSCRIBED` and visibility return. Signed-out public lineup updates, where enabled by realtime authorization, use invalidation only and never private payload/cache data.
4. **Payment/platform**: Build a source/runtime evidence matrix before editing. Exercise existing negative controls for signature/environment/order/amount/currency/replay failures, preferences, quiet hours, and device fallbacks. Repair only demonstrated defects; sandbox and secret boundaries remain unchanged.
5. **Marketplace**: Accept `format` plus optional selected product IDs. Selection wins when non-empty; otherwise the server chooses all active physical products (`is_active`, published, not archived). Digital/ineligible products are reported. Validate source-backed SKU, price, stock, MYR currency, image, and parcel fields before constructing any row. Current `tiktok.v1`/`shopee.v1` mappings remain provisional until actual seller workbooks are compared.
6. **MCP**: Extend `host_set_lineup` with optional `bench_per_team`, include it in the preview and confirmation fingerprint, and call the same lineup server function. Reuse existing actor/tool/target/state-bound, expiring, single-use tokens and the role/action matrix.
7. **Recap/session polish**: Extend the existing public recap read with `getSessionArticleSummary`, remove the manual admin draft action from recap, and render an automatic public story link or truthful unavailable state. Reuse `buildSessionReviewMcpLinks`, canonical external directions, and existing Matchday/worship/profile implementations.

## Post-Design Constitution Re-check

PASS. Phase 0 resolved all technical choices without unresolved `NEEDS CLARIFICATION` markers. Phase 1 preserves RLS, owning authority, payment boundaries, no-fabrication rules, mobile clarity, and owner gates. Live schema, actual marketplace templates, authenticated two-account fixtures, sandbox merchant configuration, supported devices, and deployed-SHA proof remain evidence prerequisites—not silently completed work.

## Complexity Tracking

None. The design reuses existing state, RPCs, server functions, query keys, and confirmation contracts rather than adding parallel systems.

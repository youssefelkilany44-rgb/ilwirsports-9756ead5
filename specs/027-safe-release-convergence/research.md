# Phase 0 Research: Safe Release Convergence

**Date**: 2026-10-30  
**Method**: Direct inspection of current source and migrations in isolated worktree `w-ms-1028`. Historical reports and screenshots were treated as leads, not proof of current behaviour. No live-data or deployed claim is made.

## Decision 1 — Verify and preserve the six previously reported session fixes

**Decision**: Treat the six original blockers as a verification matrix before changing their implementations.

**Rationale**: Current source already contains the major fixes: UUID-gated create navigation, canonical Google Maps/Waze handoff, removed host-guide route mounts, receipt expand/view affordances, host seat claiming, and a shared lineup query/team-sheet explanation. Rebuilding them would risk regressions.

**Alternatives considered**: Reimplement from screenshots (rejected: screenshots may describe an older deployed build); mark all six complete from source alone (rejected: rendered/runtime evidence is separate).

## Decision 2 — Delayed creation is an unknown outcome, not permission to retry

**Decision**: Keep the original create promise alive and add an explicit delayed/unknown recovery state after a UI delay. Preserve the draft and offer continued waiting or navigation to existing sessions. Do not automatically retry and do not offer another create submission while the first outcome is unknown.

**Rationale**: `createSessionCore` has no end-to-end client request/idempotency key. A lost response can mean the row committed. The existing completion scene already prevents temporary-ID navigation and waits for a real UUID; recovery is the missing piece.

**Alternatives considered**: Automatic retry after timeout (rejected: duplicate sessions); abort and label the create failed (rejected: browser abort does not prove server rollback); add an idempotency migration now (rejected for this safe slice: unnecessary when non-duplicating recovery meets the requirement and live migration approval is absent).

## Decision 3 — Reuse `position_limits.SUB` for per-team bench capacity

**Decision**: Add optional `bench_per_team` to the existing server-function and MCP contracts, validate it as an integer from 0 through 99, and write it as `position_limits.SUB`. When omitted, preserve `defaultLimits(...).subCap`. Do not alter session join capacity.

**Rationale**: The existing table already persists `SUB`. `host_set_lineup_settings` accepts the JSONB limits, locks settings against claims/moves, validates two-digit non-negative values, and refuses a reduction that cannot hold active substitutes plus players displaced by a formation change.

**Alternatives considered**: New `bench_capacity` column/RPC (rejected: duplicate authority and unnecessary migration); client-only bench cap (rejected: races and MCP divergence); deriving bench solely from join capacity (rejected: an 11v11 session with capacity 22 otherwise has zero substitutes).

## Decision 4 — Realtime invalidates authoritative queries and reconciles missed events

**Decision**: Change participant updates to all events, add lineup spot/settings subscriptions, invalidate the existing session and `["session-lineup", sessionId]` prefixes, and reconcile on `SUBSCRIBED` plus document visibility return. Keep payload-based patching only for the existing signed-in session-row case. Public lineup viewers, if included after realtime authorization proof, receive invalidation-only updates through the public server read.

**Rationale**: `useSessionLineupQuery`, `YourTeamCallout`, the pitch, and WhatsApp sharing already share a query/view. Invalidation avoids divergent client-side roster reconstruction. Insert/delete subscriptions close the join/leave gap; status and visibility reconciliation cover reconnects and intentionally missed events.

**Alternatives considered**: Polling (rejected: unnecessary load and still stale between intervals); patching all viewers from realtime payloads (rejected: private data and cache-shape risk); claiming continuous background delivery (rejected: browser/OS suspension cannot guarantee it).

**Live prerequisite**: Confirm realtime publication and RLS/authorization for `session_participants`, `session_lineup_spots`, and `session_lineup_settings` through an authorized read-only path. No new publication SQL is assumed from the migration file.

## Decision 5 — One lineup write path for browser and MCP

**Decision**: Extend `saveSessionLineupSettings`, `saveLineupSettings`, and `host_set_lineup` rather than adding a bench-specific mutation. Include bench capacity in the MCP preview summary and confirmation fingerprint.

**Rationale**: Existing code already centralizes host/admin checks, formation validation, the atomic RPC, audit, moved-player notification, and confirmation tokens. Existing tokens are actor/tool/target/fingerprint-bound, single-use, and expire after 15 minutes.

**Alternatives considered**: New `host_set_bench` tool (rejected: parallel write path and extra confirmation semantics); direct database update from MCP (rejected: privilege bypass).

## Decision 6 — Payment and notification work is evidence-led and sandbox-only

**Decision**: First run/source-review the existing HitPay environment, signature, order/amount/currency binding, replay/crash recovery, entitlement, campaign preference, FCM fallback, and audit controls. Change code only for a reproduced or source-proven defect.

**Rationale**: The repository already contains extensive HitPay, campaign, FCM, and confirmation infrastructure and tests. A broad rewrite would be less safe than targeted negative controls. Sandbox/live display and write-only credentials already exist in the admin panel.

**Alternatives considered**: Enable live mode for end-to-end proof (rejected: explicit owner gate and out of scope); infer payment/notification success from unit tests or configuration (rejected: independent evidence classes).

## Decision 7 — Marketplace scope is selected products, otherwise all active physical products

**Decision**: Extend the staff-only export input with optional product IDs. A non-empty selection limits candidates to those IDs; otherwise select products that are active, published, and not archived. Apply physical eligibility and variant expansion afterward, and state the chosen scope beside the existing export controls and in the result.

**Rationale**: Selection already exists on the admin products route but currently affects audit export only. Server-side scoping prevents client tampering from silently widening/narrowing authority and makes both actions deterministic.

**Alternatives considered**: Separate export buttons for selected/all (rejected: more UI for the same deterministic rule); client-supplied full rows (rejected: source-of-truth and tampering risk); exporting drafts/inactive products (rejected: not active catalog scope).

## Decision 8 — Marketplace rows fail closed on every missing required fact

**Decision**: Replace generated SKU, zero price, zero/missing stock, and blank image fallbacks with specific rejection reasons. Accept known zero stock only when it is an actual source value; never coerce `null`/`undefined` to zero. Require source-backed SKU, non-negative integer minor-unit price, non-negative integer stock, MYR currency, image URL, and complete positive parcel values before emitting a row.

**Rationale**: The current pure builder manufactures fallback SKUs, defaults missing price/stock to zero, and can emit a blank image. Those behaviours violate the no-invented-identifiers/catalog-truth requirement. Digital products and ineligible scope items are exclusions, not exported rows.

**Alternatives considered**: Keep fallback values for upload convenience (rejected: commercial data fabrication); currency conversion (rejected: no authoritative rate); blank required cells (rejected: looks valid but is not seller-ready).

## Decision 9 — Marketplace template verification is a separate external gate

**Decision**: Keep `tiktok.v1` and `shopee.v1` explicitly provisional. Compare sheet names, exact headers/order, variation representation, required fields, and reopened cell values against actual current TikTok Shop Malaysia and Shopee workbooks before calling either seller-centre-ready.

**Rationale**: The versioned map and OOXML writer make a verified future mapping replaceable without rewriting the exporter, but source comments are not template proof.

**Alternatives considered**: Claim readiness from column names alone (rejected: fabricated external compatibility); add a general spreadsheet dependency (rejected: current Cloudflare-compatible writer already exists).

## Decision 10 — Recap exposes only the automatic public story

**Decision**: Add the existing `getSessionArticleSummary` result to the public recap payload, replace the admin-only manual draft button with a link when `article_url` is present, and otherwise show a truthful pending/unavailable state. Never construct a URL for `private_draft` or `none`.

**Rationale**: The existing lookup centralizes `pending`, `live_noindex`, `live_indexed`, `private_draft`, and `none`, and emits public `/blog/:slug` URLs only when allowed. Recap currently has an unrelated manual draft-creation action.

**Alternatives considered**: Keep manual draft creation as a second action (rejected: contradicts the requested automatic-story behaviour); hide lookup errors as “no story” (rejected: failed reads must remain distinguishable where the read contract can report them).

## Decision 11 — Review/story and worship/map behaviour reuse canonical helpers

**Decision**: Reuse `buildSessionReviewMcpLinks` for premium-slug review links with UUID fallback, `getSessionArticleSummary` for stories, canonical external map handoffs, and existing Matchday/Qibla/prayer/mosque/WhatsApp/profile modules. Audit consumers before changing copy or presentation.

**Rationale**: These implementations already encode fallback/privacy rules. New parallel link or worship systems would drift.

**Alternatives considered**: Rebuild visual surfaces first (rejected: no demonstrated need); invent mosque/prayer fallbacks or expose private drafts (rejected by faith/privacy/no-fabrication rules).

## Decision 12 — Verification uses unit-only Vitest and real populated journeys

**Decision**: Run focused tests with the pinned Vitest binary and a unit-only config, then relevant PGlite/Playwright suites and DOM measurements at `375x812x3`. Use real second-account, sandbox merchant, supported-device, actual-template, and live-schema fixtures only when authorized and available.

**Rationale**: `npx vitest` resolves the wrong binary in this environment and the checked-in workspace includes a Storybook/Chromium project that can hang. Green source gates do not prove live RLS, payment delivery, notification delivery, or deployment.

**Alternatives considered**: Default full Vitest workspace (rejected for focused local runs due known environment trap); TestSprite against localhost/old production (rejected: CLI rejects localhost and old builds verify the wrong change); declaring blocked runtime checks complete (rejected by constitution).

## Decision 13 — Live and Phase D gates remain explicit stops

**Decision**: Use only an authorized live MCP/database path for schema/realtime probes and migrations. Obtain action-specific approval for every live mutation or publish. Begin Phase D only after the pushed SHA and production `/version.json` match.

**Rationale**: No authorized ILWIR live MCP path is currently available in this session. Git presence is not live schema or deployment proof.

**Alternatives considered**: REST/scraping/public-site substitution (rejected by project rules); treating a push or Lovable-reported commit as deployment (rejected by constitution and owner gate).

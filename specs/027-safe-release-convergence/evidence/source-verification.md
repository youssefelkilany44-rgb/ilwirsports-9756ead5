# Source Verification — Existing Blockers and Capabilities

**Date**: 2026-10-30  
**Worktree**: `w-ms-1028`  
**HEAD**: `a197987527fe8a770326b4190ed849e67c3a81ae`  
**Class**: source inspection only. No runtime, live-database, deployed-browser, or payment claim.

## Six release-blocking session defects

| # | Item | Current source evidence | Classification | Remaining proof |
|---|---|---|---|---|
| 1 | `optimistic-*` navigation and “Session not found” | `src/routes/sessions.new.tsx:194` defines `SESSION_ID_RE`; `:696-719` keeps `CompletionScene` pending until a real id and refuses navigation unless the UUID matches. `:490-568` sets completion optimistically, then replaces it with the persisted row. | **Partial — guard source-ready, delayed recovery missing** | A delayed/lost response has no timeout state, no “Keep waiting”, and no “Check my sessions” path. US1 owns this. |
| 2 | OpenStreetMap directions return HTTP 429 | `src/lib/venue-directions.ts:59-97` emits Google Maps and Waze universal links, validates coordinate ranges, and returns `null` without a source-backed destination. `PremiumSessionMap.tsx:737,1476`, `sessions_.$sessionId.info.tsx:305`, and `venue-model.ts:307` consume this helper. No OSM directions URL was found in source. | **Source-ready** | Open the real external handoff in a browser; deployment is separate. |
| 3 | “Open guide” banner on host sub-pages | `HostSurfaceGuideSlot` exists but has zero imports in `src/routes`; `sessions_.$sessionId.host.tsx:58,65` records its removal. | **Source-ready** | Render the host console at 375px and confirm no guide block appears. |
| 4 | Grey/null-looking receipt thumbnails | `src/components/sessions/PrivateReceiptImage.tsx:30-36,97-108` gives thumbnail mode a full-tile gradient and expand affordance while preserving the privacy blur. `src/test/private-receipt-affordance.test.tsx` covers the affordance. | **Source-ready** | Visual check in the host payments surface; privacy blur is intentional. |
| 5 | Include-host does not seat the host | `sessions.new.tsx:584-609` resolves the chosen host seat through `hostSeatFromDraft` and claims it through `claimLineupSpot`. `HostSeatPicker.tsx:113-120` offers formation slots plus `SUB`. | **Source-ready** | Populated create flow with `include_host`; confirm team sheet and headcount agree. |
| 6 | Team-sheet/shuffled-team disagreement and “No positions yet” | `YourTeamCallout.tsx:45-49` reads the same `useSessionLineupQuery` key as `SessionLineupBlock`; `:86-100,232-237` states a matchday-sheet disagreement instead of showing two answers. `FixturesBody.tsx` owns balanced-shuffle generation. | **Partial — source-ready presentation, runtime disagreement path unproven** | Populated player/host views; exercise shuffle and team-sheet changes. A remaining “Teams not set yet” fallback is honest only when lineup is disabled. |

## Existing capabilities named by the programme

| Capability | Current source evidence | Classification | Boundary |
|---|---|---|---|
| HitPay sandbox/live separation | `src/lib/hitpay-runtime.server.ts`, `src/routes/api.public.webhooks.hitpay.ts:88-94,505-523`, and `HitpaySettingsPanel.tsx:160-244` implement mode selection, write-only slots, live confirmation, and mode-aware salts. Existing `022-c2-hitpay-*` suites cover parts. | **Partial — source-ready, negative matrix incomplete** | US3 must prove wrong environment/signature/order/amount/currency/replay leave protected state unchanged. Sandbox runtime remains separate. |
| Campaign audience/preferences/quiet hours | `src/routes/admin.notifications.campaigns.tsx` has preview, test-to-me, scheduling, deep-link validation, and explicit no-undo confirmation. Delivery policy lives in `src/lib/campaign-delivery-policy.ts` and `campaigns.functions.ts`. | **Partial — UI source-ready, policy negative matrix incomplete** | US3 owns preference/suppression/quiet-hour/preview-dispatch agreement tests. No real-user send. |
| FCM capability and fallback | `src/lib/fcm.ts`, `fcm.server.ts`, `fcm.functions.ts`, and `public/firebase-messaging-sw.js` exist. | **Partial — source only** | iOS/Android/desktop delivery and lock-screen actions require device/provider evidence and must not be inferred. |
| Marketplace parcel export | `src/lib/store/parcel-export.ts:74-99,176-184` still defaults missing price to `0`, missing stock to `0`, generates fallback SKUs, and accepts a blank image. `parcel-export.functions.ts:19,54-71` accepts only `format` and selects the whole catalogue. | **Partial — missing strict scope/completeness** | US4 owns selection-aware scope, source-backed rejection, and template status. |
| MCP bench/authority | `src/lib/mcp/tools/host-set-lineup.ts` and existing `023-mcp-lineup.test.ts` use the shared lineup path and confirm tokens. | **Partial — bench input absent** | US5 adds optional `bench_per_team` only through preview/confirm and `saveLineupSettings`. |
| Recap automatic story | `src/lib/session-article/lookup.server.ts:66-90` fails soft to `none`, so a failed lookup is indistinguishable from no story. `sessions_.$sessionId.recap.tsx` still contains the admin-only “Turn into article” action. | **Partial — failure state and automatic link missing** | US6 owns failure-aware lookup and removal of the manual action. |

## Source conclusion

The six original P0 fixes are present in source and are preserved, not rebuilt. The
only demonstrated code gaps in that group are delayed create recovery (US1) and
runtime proof for the team-sheet/shuffle and host-seat paths (US2). The marketplace
exporter and recap story state are demonstrably incomplete. Payment, campaign, FCM,
and MCP work starts from existing source and requires negative controls before any
repair.

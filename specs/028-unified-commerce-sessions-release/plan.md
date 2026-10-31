# Spec 028 — Implementation plan

## Architecture (5 layers, server is the truth)
1. **DB** (Supabase Postgres): tables, RLS, SECURITY DEFINER RPCs, projections (`public_payment_methods`), realtime publication.
2. **Server functions** (`*.functions.ts` / `*.server.ts`, TanStack Start): Zod-validated input (`.strict()`), role check, call RPC/service client, return typed result or `[code] message — hint`.
3. **MCP tools** (`src/lib/mcp/tools/*`): thin wrappers over layer 2 + plan hash + confirm token + `store_audit_log`.
4. **Hooks** (`src/lib/use-*.ts`): TanStack Query + realtime invalidation + polling fallback.
5. **UI** (`src/components/*`, `src/routes/*`): tokens from DESIGN_SYSTEM_LUXURY.md, button lifecycle, section error boundaries.

## Reuse-first file map
| Area | Existing (reuse) | New / changed |
|---|---|---|
| Settings | `src/lib/hitpay-settings.types.ts`, `.server.ts`, `.functions.ts` (local WIP) | finish + `.strict()` + masks |
| Runtime | `src/lib/hitpay-mode.ts` (pure, keep pure) | `src/lib/hitpay-runtime.server.ts` |
| Webhook | `/api/public/webhooks/hitpay` route, paid CAS `639feb1e` | dual-salt verify |
| Manual pay | `src/lib/payments-flow.functions.ts` | `src/lib/duitnow-ocr.functions.ts`, approve/reject |
| Admin pay UI | `PaymentMethodsPanel` (replace) | `src/components/admin/payments/PaymentCommandCenter.tsx` + `TelemetryHeader`, `DomainMatrix`, `SecretCards`, `ManualRailsCard`, `TransactionStream`, `ManualReviewQueue` |
| Rails hook | `src/lib/store-payment-settings.ts` (becomes re-export shim) | `src/lib/use-realtime-payment-methods.ts` |
| Store UI | `src/components/store/Storefront.tsx`, `ProductDetail.tsx`, `ProductGallery.tsx`, `Cart.tsx`, `Checkout.tsx`; routes `_tabs.store.tsx`, `_tabs.product.$slug.tsx`, `checkout.tsx`, `checkout.guest.tsx`, `checkout.success.tsx`, `orders.tsx` | `CartDrawer.tsx`, `PillarGuaranteeCard.tsx`, `AsyncButton` (only if none exists) |
| Pricing | `src/lib/store-pricing.ts` (`calculateCommerceQuote`, `persistCommerceQuote`, `hashCommerceQuote`) | none |
| Admin ops | `admin.orders.tsx`, `admin.orders.$id.tsx`, `admin.orders_.$id.slip.tsx`, `admin.store.analytics.tsx`, `store-admin.functions.ts` | order transition fn, lock RPC call |
| MCP | `src/lib/mcp/index.ts`, `mutation-protocol.server.ts`, `_confirm-token.ts` | 5 tool files |
| Sessions | `sessions.$sessionId.tsx`, `sessions_.$sessionId.arena.tsx`, `sessions_.$sessionId.host.tsx`, `sessions_.$sessionId.chat.tsx`, `LineupPitch.tsx`, `ArenaLiveStrip`, `arena-engine.tsx`, `use-session-detail-realtime.ts`, `rsvp.functions.ts` | `TeamSheetDrawer.tsx`, `QuickKickoffCard.tsx`, `src/lib/poll-share.ts` |
| Marketplace | `src/lib/store/marketplace-template.ts`, `template-xlsx.ts`, `parcel-export*.ts` | `src/assets/marketplaces/*.xlsx`, preflight panel |
| Comms | `src/lib/whatsapp/*`, `reminders.server.ts`, `marketing_email_consent` | flag + opt-in checks |

## Lanes (disjoint write sets; one worktree + branch each)
| Lane | Branch | Owns | Depends |
|---|---|---|---|
| L0-VERIFY | `work/028-l0-verify` | evidence/, `src/integrations/supabase/types.ts` | – |
| L1-PAY | `work/028-l1-pay` | settings/runtime/OCR/webhook libs, M1 | L0 |
| L2-ADMIN-PAY | `work/028-l2-adminpay` | `src/components/admin/payments/*`, `admin.store.settings.tsx`, `admin.payments.tsx` | L1 contracts |
| L3-STOREFRONT | `work/028-l3-store` | `src/components/store/*`, store/checkout/orders/membership/league-entry routes, rails hook | L1 contracts |
| L4-ADMIN-OPS | `work/028-l4-ops` | admin orders/analytics, `store-admin.functions.ts`, M2 | L0 |
| L5-MCP | `work/028-l5-mcp` | `src/lib/mcp/tools/*` (5 new), `src/lib/mcp/index.ts` | L4 (analytics fn) |
| L6-SESSIONS | `work/028-l6-sessions` | session routes/components/hooks, M3 | L0 |
| L7-MARKET | `work/028-l7-market` | marketplace libs/assets, feed routes, products preflight panel | L0 |
| L8-COMMS | `work/028-l8-comms` | whatsapp/reminders/campaign files | L6 (review link) |
| LZ | `work/028-lz` | read-only audit | all |

Shared files (`src/integrations/supabase/types.ts`, `src/lib/mcp/index.ts`, `src/routeTree.gen.ts`): only the owning lane edits; others file a REQUEST on the bus.

## Migration order for Phase C
20261026170000 → 20261026180000 → 20261026181000 → 20261028100000 → 20261028110000 (drift: expect NO-OP) → 20261028120000 → 20261028130000 (drift) → 20261029120000 (drift) → 20261030100000 (lock-timeout history) → 20261101090000 (M1) → 20261101091000 (M2) → 20261101092000 (M3).

## Gates per task
`node --max-old-space-size=8192 ./node_modules/typescript/bin/tsc --noEmit` = 0 errors · `git diff --check` clean · `node scripts/review-diff.cjs` no new findings · lane write-set respected · runtime proof recorded in lane file. Never `npm run build` / vite build locally.

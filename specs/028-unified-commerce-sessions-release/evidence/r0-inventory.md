# Spec 028 — T001 R0 Inventory (`w-ms-1028`)

- **Timestamp**: 2026-10-31T18:21:15+08:00 (Asia/Kuala_Lumpur)
- **Agent**: `gemini4argon-20261031-1818-a8f2` (`MODEL: Gemini 4 Argon`)
- **Evidence Class**: `SOURCE`
- **Worktree**: `D:\app\ilwirsports2\_codex_work\workspace-move-recovery\w-ms-1028`
- **Local Branch / HEAD**: `work/ms-1028` @ `a197987527fe8a770326b4190ed849e67c3a81ae`
- **Remote `origin/main` HEAD**: `9a387626e0cecc3aaf64097164b745bd8097e255` (`Added RLS policy to standings`)
- **Diff summary (`git diff --stat`)**: `47 files changed, 1900 insertions(+), 655 deletions(-)` + `27` untracked entries (`25` pre-existing + `docs/agentic/028/` + `specs/028-unified-commerce-sessions-release/`).
- **Stash list (`git stash list`)**: 4 older unrelated stashes (`fix/017-launch-blockers`, `review/phase-c-0929`, `integration/root-glm-canonical-0909`, `codex/commerce-kernel-convergence`) — untouched.

---

## 1. `plan.md` Reuse-First File Map + A1/A2 Verification

| Area | Path(s) | Status | 1-Line Proof (`rg -n` / exports) |
|---|---|---|---|
| Settings | `src/lib/hitpay-settings.types.ts`, `.server.ts`, `.functions.ts` | **PARTIAL** | `hitpay-settings.functions.ts:65:getHitpayAdminSettings`, `:69:saveHitpayKeyOrSalt`, `:83:switchHitpayMode`, `:97:updatePaymentRailFn`, `:115:updateDomainRuleFn`, `:135:updateWhatsAppDuitNowFn`; lacks `.strict()` on Zod schemas, lacks contract aliases (`getPaymentOrchestrationSettings` etc.), lacks `team_league`/`boosts` domains & T103 QR studio fns. |
| Runtime | `src/lib/hitpay-mode.ts`, `src/lib/hitpay-runtime.server.ts` | **PARTIAL** | `hitpay-mode.ts:20:resolveHitpayMode`, `:90:resolveHitpayCredentials` (pure); `hitpay-runtime.server.ts:150:resolveHitpayRuntime`, `:217:resolveWebhookSaltCandidates`, `:273:resolvePaymentRailSettings` (needs `hitpay_ready`/`duitnow_ready`/`whatsapp_ready` projection + `resolveDomainRails` + `team_league`/`boosts` in T011/T102). |
| Rail Resolver (A1/A2) | `src/lib/payment-rails.server.ts` | **ABSENT** | To be created in `T102` (`resolveCheckoutRails`) using `src/lib/payment-qr-verify.server.ts:119:verifyAndStorePaymentQr` for QR Studio (`T103`). |
| Webhook | `src/routes/api.public.webhooks.hitpay.ts` | **PARTIAL** | `:29:verifyHmac`, `:52:verifyHeaderHmac` (`timingSafeEqual` + `resolveWebhookSaltCandidates`); needs `T012` verification of `salt_slot: active|standby` audit metadata & paid CAS preservation. |
| Manual Pay & OCR | `src/lib/payments-flow.functions.ts`, `src/lib/duitnow-ocr.functions.ts` | **PARTIAL** | `duitnow-ocr.functions.ts:29:analyzeDuitNowReceipt` present (uses 20s timeout & lacks `submitDuitNowProof` export); `payments-flow.functions.ts:913:decidePayment` is session-scoped — store/league `approveManualPayment` & `rejectManualPayment` with confirm token needed in `T015`/`T113`. |
| Admin Pay UI | `src/components/admin/payments/PaymentCommandCenter.tsx`, `src/routes/admin.store.settings.tsx`, `src/routes/admin.payments.tsx` | **PARTIAL** | `PaymentCommandCenter.tsx:122:PaymentCommandCenter` exists (monolithic 407 lines); subcomponents `TelemetryHeader`, `DomainMatrix`, `SecretCards`, `ManualRailsCard`, `TransactionStream`, `ManualReviewQueue` not split yet (`T020–T025`, `T106`, `T114`). `PaymentMethodsPanel` absent (already replaced in `admin.store.settings.tsx`). |
| Rails Hook | `src/lib/store-payment-settings.ts`, `src/lib/use-realtime-payment-methods.ts`, `src/lib/payment-methods.functions.ts` | **PARTIAL** | `store-payment-settings.ts:21:usePaymentSettings` re-exports from `use-realtime-payment-methods.ts:37:useRealtimePaymentMethods` + `payment-methods.functions.ts:58:getPublicPaymentMethods`; needs `rails:public` channel name, 15s error-polling fallback, `*_ready` gating, `Cache-Control: no-store`, and product `payment_rails` listener (`T030`, `T116`). |
| Store UI | `Storefront.tsx`, `ProductDetail.tsx`, `ProductGallery.tsx`, `Cart.tsx`, `Checkout.tsx`, `CartDrawer.tsx`; routes `_tabs.store.tsx`, `_tabs.product.$slug.tsx`, `checkout.tsx`, `checkout.guest.tsx`, `checkout.success.tsx`, `orders.tsx` | **PARTIAL** | `Storefront.tsx:87:Storefront`, `ProductDetail.tsx:304:ProductDetail`, `ProductGallery.tsx:98:ProductGallery`, `Cart.tsx:192:Cart`, `Checkout.tsx:217:Checkout`, `CartDrawer.tsx:4:CartDrawer` (27-line wrapper); `PillarGuaranteeCard.tsx` **ABSENT**, `AsyncButton.tsx` **ABSENT** (`T031–T037`, `T108–T109`, `T115`). |
| Pricing / Quote | `src/lib/commerce-quote.ts`, `src/lib/commerce-quote.server.ts`, `src/lib/store-pricing.ts` | **PRESENT** | `commerce-quote.ts:157:calculateCommerceQuote`, `:286:hashCommerceQuote`; `commerce-quote.server.ts:316:persistCommerceQuote`; `store-pricing.ts:15:memberDiscountPct` (reuse unchanged). |
| Admin Ops | `admin.orders.tsx`, `admin.orders.$id.tsx`, `admin.orders_.$id.slip.tsx`, `admin.store.analytics.tsx`, `src/lib/store-admin.functions.ts` | **PARTIAL** | Routes exist (`admin.orders.tsx:18:Route`, `admin.orders.$id.tsx:53:Route`, `admin.orders_.$id.slip.tsx:22:Route`, `admin.store.analytics.tsx:31:Route`); `store-admin.functions.ts` lacks `transitionOrder`, `setOrderProductionLock`, `getStoreAnalytics`, `updateProductPaymentRails` (`T040–T045`, `T107`). |
| MCP | `src/lib/mcp/index.ts`, `src/lib/store/mutation-protocol.server.ts`, `src/lib/mcp/tools/_confirm-token.ts`, 5+2 tool files | **PARTIAL** | `index.ts` imports & registers 5 new tools (`admin-create-advanced-product.ts`, `admin-attach-product-video.ts`, `admin-generate-pillar-copy.ts`, `admin-broadcast-product-launch.ts`, `admin-get-store-analytics.ts` → 155 tools); needs confirm-token/`store_audit_log` hardening (`T050–T055`) + 2 A1 tools `admin-set-product-payment-rails.ts` & `admin-set-store-duitnow-qr.ts` (`ABSENT`, `T110` → 157 tools). |
| Sessions / Arena | `sessions.$sessionId.tsx`, `sessions_.$sessionId.arena.tsx`, `sessions_.$sessionId.host.tsx`, `sessions_.$sessionId.chat.tsx`, `LineupPitch.tsx`, `ArenaLiveStrip.tsx`, `arena-engine.tsx`, `use-session-detail-realtime.ts`, `rsvp.functions.ts` | **PARTIAL** | Existing routes/hooks present (`use-session-detail-realtime.ts:23:useSessionDetailRealtime`, `arena-engine.tsx:140:ArenaDigits`, `rsvp.functions.ts:338:getVenuePrayerContext`, plus `RecapStoryLink.tsx` & `recap-story.ts`); `TeamSheetDrawer.tsx` **ABSENT**, `QuickKickoffCard.tsx` **ABSENT**, `src/lib/poll-share.ts` **ABSENT** (`T060–T072`). |
| Marketplace | `src/lib/store/parcel-export.ts`, `parcel-export.functions.ts`, `marketplace-template.ts`, `template-xlsx.ts`, `src/assets/marketplaces/*.xlsx` | **PARTIAL** | `parcel-export.ts:230:buildParcelExport` & `parcel-export.functions.ts:80:exportStoreParcels` exist (provisional template); `marketplace-template.ts` **ABSENT**, `template-xlsx.ts` **ABSENT**, `src/assets/marketplaces/` **ABSENT** (`T080–T085`). |
| Comms | `src/lib/whatsapp/*`, `src/lib/session-review/reminders.server.ts` | **PARTIAL** | `whatsapp/adapter.server.ts:92:sendWhatsAppTemplate`, `gateway.server.ts:47:deliverWhatsAppTemplate`, `policy.server.ts:22:DEFAULT_WHATSAPP_MONTHLY_CAP`, `reminders.server.ts:400:runSessionReviewReminders` present; needs feature-flag default OFF + quiet-hours/campaign compliance checks (`T090–T094`). |
| Migrations | `supabase/migrations/20261031000000_multirail_payment_orchestration.sql`; M1–M5 (`20261101090000`..`094000`) | **PARTIAL** | `20261031000000_multirail_payment_orchestration.sql` present untracked (334 lines, already live — do not edit); M1–M5 **ABSENT** (created in `L1`/`L4`/`L6`). |

---

## 2. Complete List of Dirty & Untracked Paths in `w-ms-1028` (74 entries)

### Modified Tracked Files (47)
1. `.gitignore`
2. `.specify/feature.json`
3. `HANDOFF.md`
4. `docs/agentic/bus/TASK_LEDGER.generated.md`
5. `src/components/lineup/SessionLineupBlock.tsx`
6. `src/components/lineup/TeamsLineupStep.tsx`
7. `src/components/sessions/ManageSessionSheet.tsx`
8. `src/components/store/Checkout.tsx`
9. `src/components/store/Storefront.tsx`
10. `src/hooks/use-session-detail-realtime.ts`
11. `src/lib/admin.functions.ts`
12. `src/lib/hitpay-runtime.server.ts`
13. `src/lib/hitpay-settings.functions.ts`
14. `src/lib/hitpay-settings.server.ts`
15. `src/lib/hitpay-settings.types.ts`
16. `src/lib/i18n/domains/sessions-lineup.ts`
17. `src/lib/i18n/domains/store.ts`
18. `src/lib/lineup/lineup-types.ts`
19. `src/lib/lineup/lineup.functions.ts`
20. `src/lib/lineup/lineup.server.ts`
21. `src/lib/mcp/index.ts`
22. `src/lib/mcp/tools/host-set-lineup.ts`
23. `src/lib/orders.functions.ts`
24. `src/lib/session-article/lookup.server.ts`
25. `src/lib/session-reviews.functions.ts`
26. `src/lib/store-admin.functions.ts`
27. `src/lib/store-payment-settings.ts`
28. `src/lib/store/parcel-export.functions.ts`
29. `src/lib/store/parcel-export.ts`
30. `src/routes/admin.orders.tsx`
31. `src/routes/admin.payments.tsx`
32. `src/routes/admin.store.analytics.tsx`
33. `src/routes/admin.store.products.tsx`
34. `src/routes/admin.store.settings.tsx`
35. `src/routes/sessions.$sessionId.tsx`
36. `src/routes/sessions.new.tsx`
37. `src/routes/sessions_.$sessionId.recap.tsx`
38. `src/test/023-ended-session-state.test.tsx`
39. `src/test/023-host-move-ui.test.tsx`
40. `src/test/023-lineup-pitch.test.tsx`
41. `src/test/023-mcp-lineup.test.ts`
42. `src/test/023-session-lineup.pglite.test.ts`
43. `src/test/023-session-page-order.test.tsx`
44. `src/test/all-mcp-tools-registered.test.ts`
45. `src/test/mcp-feed-read-errors.test.ts`
46. `src/test/mcp-premium-017.test.ts`
47. `src/test/store-parcel-export.test.ts`

### Untracked Paths (27)
1. `docs/agentic/028/` (Spec 028 doctrine & prompts)
2. `specs/027-safe-release-convergence/` (Spec 027 artifacts & evidence)
3. `specs/028-unified-commerce-sessions-release/` (Spec 028 spec, plan, contracts, amendments)
4. `src/components/admin/payments/PaymentCommandCenter.tsx`
5. `src/components/reviews/RecapStoryLink.tsx`
6. `src/components/store/CartDrawer.tsx`
7. `src/lib/duitnow-ocr.functions.ts`
8. `src/lib/mcp/tools/admin-attach-product-video.ts`
9. `src/lib/mcp/tools/admin-broadcast-product-launch.ts`
10. `src/lib/mcp/tools/admin-create-advanced-product.ts`
11. `src/lib/mcp/tools/admin-generate-pillar-copy.ts`
12. `src/lib/mcp/tools/admin-get-store-analytics.ts`
13. `src/lib/payment-methods.functions.ts`
14. `src/lib/recap-story.ts`
15. `src/lib/use-realtime-payment-methods.ts`
16. `src/test/027-lineup-bench.test.tsx`
17. `src/test/027-lineup-read-states.test.ts`
18. `src/test/027-marketplace-export.test.ts`
19. `src/test/027-mcp-confirmation-matrix.test.ts`
20. `src/test/027-mcp-links.test.ts`
21. `src/test/027-notification-integrity.test.ts`
22. `src/test/027-payment-integrity.test.ts`
23. `src/test/027-recap-story.test.tsx`
24. `src/test/027-session-create-recovery.test.tsx`
25. `src/test/027-session-polish.test.tsx`
26. `src/test/027-session-realtime.test.tsx`
27. `supabase/migrations/20261031000000_multirail_payment_orchestration.sql`

---

## 3. Commits Ahead / Behind `origin/main`

- **`origin/main..HEAD` (34 local commits on `work/ms-1028`)**: `1732dd2d5` .. `a19798752` (Spec 026 batches 1–3, Spec 023 T27, session/store/design fixes, Spec 007 converge).
- **`HEAD..origin/main` (10 commits on `origin/main` incl. 4 recent Lovable-bot commits)**:
  - `9a387626e` Added RLS policy to standings
  - `f89e243dc` Changes
  - `cfbe6e1cb` Changes
  - `0d90beb80` Work in progress
  - `1be9be2c3` Added missing column to session
  - `79f43bbd6` Changes
  - `ab09868e3` Changes
  - `5aeaf29c3` Fixed redirect URI mismatch
  - `c49c2fffb` Changes
  - `240e45b73` Work in progress

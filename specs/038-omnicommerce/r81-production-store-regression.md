# R81 - Production Store regression and owner acceptance register (2026-11-27 MYT)

Status: containment source repair; NOT a payment-authority cutover. The user reported nine annotated failures and a wider Store/app failure concern. Incident issue #186, comment 7217655906. Reviewed main / Lovable source at d80937264af1a5410c4279bb489f964e5c3212b6; live version.json reports build unknown and a source digest, so exact live SHA has not yet been independently verified.

## Root cause and observations
- The convergence merge #209 on Nov 27 at 14:16 MYT was followed by recovery #210-213. Source authority/freeze and wishlist health callers are ahead of target database capabilities. Do not infer a specific first failing deploy from merge times alone.
- Direct Lovable target catalog: admin_payment_readiness_v2(), admin_initial_sandbox_setup_v1(uuid,text,text,text), membership_charge_receipts_v2 and omni_wishlist_alert_health() absent. All three numbered prerequisites 20261124223400/23500/23700 absent from migration history; Sandbox 20261127112000 and wishlist 20261124224700 absent too.
- Direct migration history read for versions >= 20261124000000: 5 records for 36 source migrations, 31 not recorded. History absence is NOT alone proof an object is absent. Direct catalog checks independently found 11/11 absent: stock locations, product media slots/public projection, welcome quote view, free reward policies/grants, marketing approvals, wishlist policy, order-note authority, product-publication snapshot, free reward receipt. Inventory actual definitions, grants and data preconditions; never blindly replay the list.
- Last 72h direct aggregate from client_error_occurrences: 44 occurrences, 38 Store-admin (22 settings/other earlier errors, 12 payment authority, 4 wishlist health), 6 outside Store (2 sessions, 1 auth, 1 checkout, 2 other). Occurrences are not unique users. MCP admin_errors/store_health/recent_store_errors/wishlist/payment health requests refused resource_binding_required; no authentication workaround. No signed-in browser acceptance or provider test claimed.
- Previous R79 native target rollback-only rehearsal passed 36/36 after explicit sandbox_exec ACL fences. R45/R34/checkout are still review-only candidates. R80 initial Sandbox setup has rollback-only target evidence but no permanent migration. Prior permanent SQL attempt was refused. Constitution VI requires exact owner approval for production SQL; do not bypass.

## Owner annotation and end-to-end register (all live acceptance OPEN)
| ID | Scope | Acceptance |
|---|---|---|
| A1 | Payment header | Current mode, actual readiness, source timestamp and stale/error state correct |
| A2 | Configuration authority | Read-backed authority installed; no spurious recovery banner |
| A3 | Master switches | Each save verified, reload/readback and second tab update |
| A4 | Global HitPay | Authorized toggle with provider readiness, no accidental Live charge |
| A5 | Domain matrix | Store/memberships/boosts/flex/team rules enforced in actual checkout |
| A6 | Sandbox/Live selector | Explicit confirmation, environment isolation, Live only after verified owner-approved activation |
| A7 | Vault inputs | Secure initial Sandbox pair save, rotations and readback, never reveal keys |
| A8 | Manual rails | WhatsApp destination + DuitNow account/QR CRUD, readback, customer visibility |
| A9 | Transactions | Accurate filters, real receipt data, reconnect and no stale cross-mode data |
| B1 | Products | List/detail, drafts, variants, stock/media, pricing, import/export, preview/publish/rollback, availability |
| B2 | Wishlist | Save/remove, real stats, consent, queue, dispatcher receipt and retry; no fake delivery |
| B3 | Customer commerce | Guest/member cart, shipping, discounts, quote, payment success/fail/duplicate, order/refund/fulfillment, membership lifecycle |
| B4 | Other app | Guest smoke, sessions/leagues/tournaments, auth/roles, error ingestion and OAuth reconnect |
| B5 | Release control | Final schema/ACL/history proof; exact code guard; source/deploy identity; real authenticated browser and provider evidence |

## Reproduced and repaired (source only)
- Three new regression tests reproduced the production whole-route error boundary when global query throwOnError is true. All three pass after local error boundaries, explicit retry, and fail-closed rail controls.
- Product list / draft / permission reads now isolate errors; permission error does not silently retain edit rights. Shared payment status reports a local outage; verified availability remains required. Per-product rail controls discard stale views and invalidate edits/previews after failed or changed revisions; confirm checks revision identity. Product detail and existing order checkout use their local error/retry paths rather than escalating query failure to the page.
- Wishlist route shows explicit unavailable + retry, never fabricated zero counts or success. No new fallback authority, no changes to provider, secrets, settings, order mutation or migration code.
- Focused regression: 25/25 tests across 4 files. New test and per-product rail UI lint clean. Broad scoped lint initially failed on inherited formatting/any and Windows CRLF; normalized edited-file line endings without repository-wide formatting. Full guard and production acceptance separate.
- Current production read-only 375px browser smoke: 28/29 checks PASS. Membership route HTTP 200 displayed "Something went wrong" (FAIL); all 10 other public route checks and their hydration checks, two listed product detail/CTA navigations (<3s), signed-out orders and uncaught-page-error check passed. This is guest navigation only, not authenticated checkout, payment or product mutation. First validation lease refused because this guest-browser run was still active; no guard bypass or process termination.

## Recovery sequence / release evidence
1. Audit exact applied migration bodies and ACLs, finish independent review and number forward cutover migrations, quiet lock window, verified backup/recovery and history receipt. Apply only reviewed approved set, never all history discrepancies.
2. R79 prerequisites, isolated issuer and final R45/checkout/R34 successors in reviewed dependency order; R80 setup dependency and readiness gating reconciled. Then independently validate marketing/wishlist (20261124224300 before 20261124224700), product media/stock/order and other verified missing dependencies. Recheck actual target semantics and grants, not just history.
3. Verify read-backed admin mutations and isolated provider sandbox with no customer charges; only remove incident freeze after cutover and acceptance. Live activation is separate owner-confirmed action. Verify genuine consent and queue receipts before enabling delivery.
4. Full code guard; exact GitHub/Lovable source and live source fingerprint; guest and authenticated browser test; error aggregate after release; record negative controls. No UI-only release is full restoration.
5. Match Shopify documented test-order practice (successful and failed test orders, inventory, shipping, taxes, notifications), Supabase migration version history, HitPay sandbox/live separate credentials and webhook signing. References: https://help.shopify.com/en/manual/checkout-settings/test-orders ; https://supabase.com/docs/guides/deployment/database-migrations ; https://docs.hitpayapp.com/ ; https://docs.lovable.dev/integrations/cloud .

## Recent source versions without a matching history row (audit only; NOT apply list)

- 20261124012000_spec037_customer_ucp_carts.sql
- 20261124030000_spec037_catalog_rollback_inventory_guard.sql
- 20261124050000_spec037_staff_catalog_rollback_bridge.sql
- 20261124054500_spec037_import_job_attempts.sql
- 20261124102700_omnicommerce_article_product_event_receipts.sql
- 20261124182000_omnicommerce_inventory_adjustment_v1.sql
- 20261124183050_omnicommerce_workflows.sql
- 20261124183100_omnicommerce_article_backfill_receipts.sql
- 20261124223200_omnicommerce_canonical_event_producer.sql
- 20261124223300_omnicommerce_canonical_event_consumer.sql
- 20261124223400_omnicommerce_product_replay_binding.sql
- 20261124223500_omnicommerce_payment_config_revision.sql
- 20261124223600_omnicommerce_article_source_fence.sql
- 20261124223700_omnicommerce_product_rail_confirmation.sql
- 20261124223800_omnicommerce_free_claim_report.sql
- 20261124223900_omnicommerce_article_skill_receipts.sql
- 20261124224300_omnicommerce_marketing_email_campaign.sql
- 20261124224700_omnicommerce_wishlist_alert_delivery.sql
- 20261126065000_staff_auth_method_signin_summary.sql
- 20261127100000_omnicommerce_stock_location_directory.sql
- 20261127100100_omnicommerce_order_note_authority.sql
- 20261127100200_omnicommerce_product_media_slots.sql
- 20261127100300_omnicommerce_welcome_eligibility.sql
- 20261127100400_omnicommerce_welcome_money_integrity.sql
- 20261127100500_omnicommerce_free_reward_core.sql
- 20261127100600_omnicommerce_free_reward_issued_terms.sql
- 20261127100700_omnicommerce_free_reward_scope.sql
- 20261127100800_omnicommerce_free_reward_canonical_events.sql
- 20261127100900_omnicommerce_free_reward_receipt.sql
- 20261127101000_omnicommerce_confirmed_publication.sql
- 20261127112000_initial_sandbox_setup.sql

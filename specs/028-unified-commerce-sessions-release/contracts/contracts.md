# Spec 028 — Contracts

## Error contract
Every server fn / MCP tool error: `[code] message — hint`. Codes are snake_case, stable, never include secrets or raw SQL. Examples: `[rail_not_ready] DuitNow is enabled but not configured — add QR image, account name and number`, `[order_lock_conflict] Order is not paid — refresh the order`, `[confirm_token_invalid] Token expired or used — request a new plan`.

## Server functions (L1/L4)
| Fn | File | Input (Zod `.strict()`) | Output | Auth |
|---|---|---|---|---|
| `getPaymentOrchestrationSettings` | `hitpay-settings.functions.ts` | `{}` | `{ active_mode, rails:{hitpay,duitnow,whatsapp:{enabled,ready}}, domain_rules, whatsapp_number, duitnow:{account_name, account_number_masked, qr_image_url}, secrets:{sandbox:{key_last4,salt_last4,standby_salt_last4}, live:{…}}, webhook_urls }` | admin |
| `updatePaymentRailMode` | same | `{ rail: 'hitpay'|'duitnow'|'whatsapp', enabled: boolean }` | settings | admin → RPC `admin_update_payment_rail` |
| `updateDomainPaymentRules` | same | `{ domain: string, rail, enabled }` (domain values from live `domain_rules` keys) | settings | admin → `admin_update_domain_rule` |
| `updateWhatsAppAndDuitNowSettings` | same | `{ whatsapp_number?, duitnow_account_name?, duitnow_account_number?, duitnow_qr_image_url? }` | settings | admin → `admin_update_whatsapp_duitnow` |
| `saveHitpayCredentials` | same | `{ mode:'sandbox'|'live', api_key?, salt?, standby_salt? }` (min 8 chars each) | masked meta + toast "Saved to encrypted vault" | admin → `hitpay_admin_set_secret` |
| `switchHitpayMode` | same | `{ target:'sandbox'|'live', confirm_phrase?: string }` live requires `GO LIVE REAL MONEY` + probe | settings | owner/admin |
| `submitDuitNowProof` | `duitnow-ocr.functions.ts` | `{ order_id, file_path }` | `{ payment_id, receipt_status }` | buyer (owner of order or guest token) |
| `approveManualPayment` | `payments-flow.functions.ts` | `{ payment_id, confirm_token }` | order | admin |
| `rejectManualPayment` | same | `{ payment_id, note (≥5), confirm_token }` | order | admin |
| `transitionOrder` | `store-admin.functions.ts` | `{ order_id, to:'packed'|'shipped'|'delivered', carrier?, tracking_number? }` | order | admin/store manager |
| `setOrderProductionLock` | same | `{ order_id, locked: boolean }` | order | admin/store manager → RPC M2 |
| `getStoreAnalytics` | same | `{ time_range:'24h'|'7d'|'30d'|'all' }` | metrics object | admin |
| `getPublicPaymentMethods` | rails hook source | `{ domain }` | `{ hitpay_ready, duitnow_ready, whatsapp_ready, allowed_for_domain[] }` | public |

## Realtime channels
| Channel name | Table | Filter | Consumer |
|---|---|---|---|
| `rails:public` | public_payment_methods | – | checkout, memberships, league entry |
| `admin:payments` | payments, orders | – | Command Center stream, review queue |
| `admin:orders` | orders | event INSERT/UPDATE | admin orders list (ding) |
| `session:<id>:detail` | session_participants, session_match_state, session_lineup_spots | `session_id=eq.<id>` (DELETE: check old.session_id client-side) | session detail / arena |
Rule: on any event → `queryClient.invalidateQueries`. On error → poll 15 s + back-off resubscribe. Always `removeChannel` on unmount (`safeSubscribe` pattern).

## MCP tools (new; registry 150 → 155)
All: input validated, admin role, plan → confirm token (15 min, single use) → execute → `store_audit_log`. Map owner params to real storage.
| Tool | Params | Storage mapping |
|---|---|---|
| `admin_create_advanced_product` | title, slug, product_type physical|digital|free, price_cents, compare_at_price_cents?, inventory_count, tier_restriction none|plus_only|pro_only|elite_only, digital_download_url?, is_published | wraps `store_create_product_from_json`; product_type → its kind (physical / digital_download / free); tier_restriction → `metadata.tier_restriction`; inventory → default variant stock; is_published → `is_active` + `catalog_visible`; digital url → `store_attach_digital_asset` (SSRF guard) |
| `admin_attach_product_video` | product_id, video_url, video_type hero_background|pdp_feature|instructional, aspect_ratio 16:9|9:16|1:1 | `video_url`, `video_aspect`, `metadata.video_type`; reuse `store_manage_product_media` validation |
| `admin_generate_pillar_copy` | product_title, category, raw_specs | read-only draft text; never writes; returns copy + `requires_owner_approval:true` for pillar claims |
| `admin_broadcast_product_launch` | product_id, channels[] (push/email/in_app/whatsapp), target_segment (all_athletes, club_members, tier_pro, tier_elite), custom_announcement_note? | Maps segments to canonical push audiences (`all`, `club_members`, `tiers:pro+elite`, `tiers:elite`); only `push` is queued in `push_campaigns`; other requested channels are returned as not queued. The service-role queue RPC atomically serializes confirms through this tool and writes campaign + audit + token together; other campaign creators do not use its admin cap lock, so no cross-path global one-campaign-per-day guarantee is claimed. A shared service-only reservation RPC enforces at most two promotional events per recipient per rolling 24 hours across `promos`/`promo`, `store`/`drops`, product-launch direct sends, and the legacy `enqueue_notification` promo path. All such sends require explicit `notif_promos=true`; store/drop campaigns also require `notif_drops=true`. Reservations serialize by recipient, dedupe events across direct/campaign paths, and remain counted after uncertain provider outcomes. Campaign dispatch applies minimal mode and quiet hours; quiet-hour recipients are skipped without deferral. `sendFcmMessage` remains a raw provider boundary with no cap of its own; reviewed remaining direct callers are support and diagnostics, not promotional delivery. `marketing_email_consent` is not consulted by this push-only tool. The separate product-publish `store_launch` push path suppresses generic email fallback until it can use the compliant marketing dispatcher; no email is queued by that path. |
| `admin_get_store_analytics` | time_range 24h|7d|30d|all | `getStoreAnalytics` (read-only, no token) |

## Session control parity (FR-023)
Matrix columns: action · host tool · player tool · admin tool · staff link · UI route. Known host tools: `host_create_session`, `host_edit_session`, `host_get_roster`, `host_get_checkin_code`, `host_message_players`, `host_set_join_lock`. L5 fills the rest from `src/lib/mcp/index.ts` and lists gaps as BACKLOG rows.

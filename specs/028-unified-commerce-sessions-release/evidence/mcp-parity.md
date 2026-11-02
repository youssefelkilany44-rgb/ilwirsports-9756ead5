# Spec 028 — MCP Parity & Registry Evidence (Lane L5)

**Date**: 2026-10-31
**Status**: COMPLETE (`T050–T055`, `T110`)
**Base Commit**: `d30fbc221`
**Tool Registry Count**: **157** (verified via `src/lib/mcp/index.ts`)

---

## 1. Spec 028 New MCP Tools Table

The following 7 tools implement the Spec 028 and Amendment A1 commerce, marketing, and rail management contracts. Every mutating tool enforces Zod `.strict()` input validation, staff or admin role authorization, the 15-minute single-use `confirm_token` pattern, and durable logging to `store_audit_log`.

| Task | Tool Name | Parameters | Auth | Confirm Token Policy | Audit Action | File Path |
|---|---|---|---|---|---|---|
| **T050/T110** | `admin_create_advanced_product` | `title`, `slug?`, `product_type` (physical/digital/free), `price_cents`, `compare_at_price_cents?`, `inventory_count?`, `tier_restriction` (none/plus_only/pro_only/elite_only), `digital_download_url?`, `is_published`, `payment_rails?` ({hitpay,whatsapp,duitnow}), `digital_type?`, `description?`, `category?`, `confirm_token?` | Staff (`admin`, `super_admin`, `store_manager`) | Required (15m single-use token bound to slug + preview state) | `mcp.admin_create_advanced_product` | `src/lib/mcp/tools/admin-create-advanced-product.ts` |
| **T051** | `admin_attach_product_video` | `product_id`, `video_url`, `video_type` (hero_background/pdp_feature/instructional), `aspect_ratio` (16:9/9:16/1:1), `confirm_token?` | Staff (`admin`, `super_admin`, `store_manager`) | Required (15m single-use token bound to product_id + diff) | `mcp.admin_attach_product_video` | `src/lib/mcp/tools/admin-attach-product-video.ts` |
| **T052** | `admin_generate_pillar_copy` | `product_title`, `category?`, `raw_specs` (string or record) | Staff (`admin`, `super_admin`, `store_manager`) | None (Strictly read-only draft; `persisted: false`, `requires_owner_approval: true`) | None (Read-only) | `src/lib/mcp/tools/admin-generate-pillar-copy.ts` |
| **T053** | `admin_broadcast_product_launch` | `product_id`, `channels` (push/email/in_app/whatsapp), `target_segment` (all_athletes/club_members/tier_pro/tier_elite), `custom_announcement_note?`, `reason?`, `confirm_token?` | Admin (`admin`, `super_admin`) | Required (15m HMAC token bound to actor + product_id + requested channels + segment + copy; same-token retry reconciles the existing campaign) | `store.broadcast_product_launch` | `src/lib/mcp/tools/admin-broadcast-product-launch.ts` |

| **T054** | `admin_get_store_analytics` | `time_range` (24h/7d/30d/all) | Admin (`admin`, `super_admin`) | None (Strictly read-only live SQL analytics) | None (Read-only) | `src/lib/mcp/tools/admin-get-store-analytics.ts` |
| **T110** | `admin_set_product_payment_rails` | `product_id`, `payment_rails` ({hitpay,whatsapp,duitnow}), `confirm_token?` | Staff (`admin`, `super_admin`, `store_manager`) | Required (15m single-use token bound to product_id + rails diff) | `store.product_payment_rails_updated` | `src/lib/mcp/tools/admin-set-product-payment-rails.ts` |
| **T110** | `admin_set_store_duitnow_qr` | `image_url`, `account_name_override?`, `confirm_token?` | Admin (`admin`, `super_admin`) | Required (15m single-use token bound to image hash + merchant name) | `payment.duitnow_qr_uploaded` | `src/lib/mcp/tools/admin-set-store-duitnow-qr.ts` |

T053 queues only `push` through `push_campaigns`. Email, in-app, and WhatsApp are accepted as requested channel values for an actionable unsupported-channel response, but are never reported as queued. The stored audience is validated by `AudienceSchema` and resolved by `resolveAudienceUserIds`: all athletes → `all`, club members → deduplicated `club_members`, Pro → `tiers` `pro` + `elite`, Elite → `tiers` `elite`. A service-role RPC serializes this tool's confirmations and commits campaign, audit, and confirm-token ledger together; `admin_send_promo_campaign` and `campaigns.functions.createCampaign` do not share its admin cap lock, so there is no cross-path global one-campaign-per-day guarantee. R028-40 adds a separate service-only recipient authority: promo/store/drop campaign sends, product-publish direct sends, and legacy `enqueue_notification` promos share a two-event rolling 24-hour reservation cap with per-recipient locks and stable event dedupe. Promo paths require `notif_promos=true`; store/drop categories also require `notif_drops=true`; minimal mode and quiet hours are applied before sends. Quiet-hour recipients are skipped without deferral, and admin diagnostics refuses promotional retries because it lacks the original reservation key. `sendFcmMessage` remains a raw provider boundary; reviewed direct callers outside the capped notification paths are support and diagnostic system probes. `marketing_email_consent` is not consulted by this push-only tool. The distinct product-publish `store_launch` path suppresses generic email fallback until it uses the compliant marketing dispatcher; no store-launch email is queued. No production SQL or messages were sent.

---

## 2. Session Control Parity Matrix (`FR-023`)

Audit of all session operational flows across Host, Player, Admin, and Staff control interfaces as registered in `src/lib/mcp/index.ts`.

| Action / Capability | Host Tool | Player Tool | Admin Tool | Staff Link / Tool | UI Route |
|---|---|---|---|---|---|
| **Create Session** | `host_create_session` | — | — | — | `/sessions/new` |
| **Edit Session Details** | `host_edit_session` | — | `draft_edit_session` | — | `/sessions/$sessionId/edit` |
| **Cancel Session** | `host_cancel_session` | — | `admin_session_action` (cancel) | — | `/sessions/$sessionId` |
| **Delete Session (Guarded)** | `host_delete_session` | — | `admin_session_action` (delete) | `admin_qa_data_cleanup` | `/sessions/$sessionId` |
| **View Roster** | `host_get_roster` | `getSessionBrief`, `list_my_sessions` | `admin_sessions` | — | `/sessions/$sessionId` |
| **Seat Myself (Host Playing)**| `host_seat_myself` | `join_session_with_confirmation` | — | — | `/sessions/$sessionId` |
| **Remove Player** | `host_remove_player` | `leave_session_with_confirmation` | `admin_session_action` | `competition_staff_action` | `/sessions/$sessionId` |
| **Move Player (Teams)** | `host_move_player` | — | — | — | `/sessions/$sessionId` |
| **Lineup Pitch & Formation** | `host_get_lineup`, `host_set_lineup` | `get_session_lineup` | — | — | `/sessions/$sessionId` |
| **Pick Lineup Spot** | `host_move_player` | `pick_my_lineup_spot` | — | — | `/sessions/$sessionId` |
| **Check-in Code & QR** | `host_get_checkin_code` | `get_my_qr_check_in_status` | `admin_sessions` | — | `/sessions/$sessionId/check-in` |
| **Host Payment QR Upload** | `host_upload_payment_qr`, `host_set_payment_qr` | — | — | — | `/sessions/$sessionId/edit` |
| **Verify / Decide Payments** | `host_list_payments`, `host_decide_payment`, `host_find_payment` | `get_my_orders_and_boosts` | `admin_payments_action` | — | `/sessions/$sessionId/payments` |
| **View Payment Receipt** | `host_get_payment_receipt` | — | `admin_payments_action` | — | `/sessions/$sessionId/payments` |
| **Mark Refund Owed** | `host_mark_refund` | — | `store_refund_order` | `competition_staff_action` | `/sessions/$sessionId/payments` |
| **Set Join Lock** | `host_set_join_lock` | — | — | — | `/sessions/$sessionId` |
| **Message / WhatsApp Group**| `host_message_players`, `host_set_whatsapp_group` | — | `admin_campaign_action` | `competition_staff_action` | `/sessions/$sessionId` |
| **Session Share Links** | `host_get_share_links` | `getSessionBrief` | — | `share_article` | `/sessions/$sessionId` |
| **Session Reviews** | `host_request_reviews` | `get_session_reviews`, `get_session_review_link` | `admin_reviews_moderate` | — | `/sessions/$sessionId/reviews` |
| **Session Story Article** | `get_session_article` | `get_session_article` | `admin_regenerate_session_article` | `store_update_article` | `/stories/$slug` |
| **Flex League Match Action** | — | — | — | `staff_flex_match_action` | `/competitions/flex` |
| **Close Flex Season** | — | — | — | `staff_close_flex_season` | `/competitions/flex` |
| **Team League Actions** | — | — | `admin_close_season` | `staff_team_league_action`, `staff_manage_league_lifecycle` | `/competitions/leagues` |
| **Playoff Size Control** | — | — | — | `staff_season_playoff_size` | `/competitions/leagues` |
| **Club Operations** | — | `find_clubs` | — | `staff_club_action` | `/clubs/$clubId` |

---

## 3. Backlog — MCP Parity Gaps

Identified gaps where live interactive UI features operate via WebSockets or TanStack router mutations without dedicated MCP command tools for AI agent orchestration:

| Domain | Gap Description | Proposed Tool Name | Proposed Auth | Confirm Token Policy | Target Route |
|---|---|---|---|---|---|
| **Arena Scoreboard** | Set current score, goals, fouls, and active period in live session arena | `arena_update_match_score` | Host / Staff | Preview -> Confirm (in match) | `/sessions/$sessionId/arena` |
| **Arena Clock** | Start, pause, reset, or set period countdown timer on live Arena board | `arena_set_period_clock` | Host / Staff | No confirm needed (live clock) | `/sessions/$sessionId/arena` |
| **Session Polls** | Host creates interactive matchday poll (e.g., MVP vote, jersey color, time preference) | `host_create_session_poll` | Host / Staff | Preview -> Confirm | `/sessions/$sessionId` |
| **Poll Voting** | Players vote on active session poll | `player_vote_session_poll` | Player (Joined) | Single-call (atomic vote) | `/sessions/$sessionId` |
| **Team Auto-Balancer** | Auto-balance teams based on player skill ratings, positions, and fitness | `host_auto_balance_lineup` | Host / Staff | Preview -> Confirm | `/sessions/$sessionId` |
| **Session Replay Tags** | Tag video clip timestamps with goal scorers, saves, and memorable plays | `staff_tag_session_highlights` | Staff / Host | Preview -> Confirm | `/stories/$slug` |

---

## 4. Verification & Gate Evidence

1. **Registry Count**: 157 tools wrapped in `src/lib/mcp/index.ts` (150 base + 7 Spec 028 tools).
2. **Review Diff**: Passed with 0 blocking findings against base `d30fbc221`.
3. **TypeCheck**: Locked `tsc` passes cleanly (`TSC_EXIT:0`).
4. **Zod Strict Validation**: All 7 tools reject undeclared input keys via `.strict()`.
5. **No Secrets / Raw SQL**: All error paths use `[code] message — hint`.

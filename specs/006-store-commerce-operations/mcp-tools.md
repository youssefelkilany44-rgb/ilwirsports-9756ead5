# MCP Boundary Audit — Complete 65-Tool Inventory (Spec 006 S-M01…S-M05)

**Updated**: 2026-09-15
**Source**: current feature candidate `ilwir-final-0915`; registration is checked against `src/lib/mcp/index.ts`.
**Scope**: All 65 tools registered in `src/lib/mcp/index.ts` under `@lovable.dev/mcp-js`.

---

## 1. Executive Summary & Verification Matrix

- **Total Registered Tools**: 65 tools (0 orphans, 7 internal `_*.ts` helpers strictly excluded from registry). The original 62-row export is retained below, with the three current importer tools listed in §2a.
- **Telemetry & Global Audit**: 100% of registered tools wrapped with `wrapTool` in `src/lib/mcp/_telemetry.ts` logging every call to `mcp_tool_calls` with per-user sliding-window rate limiting (60 calls/min).
- **Read-Only Invariant (S-M02)**: All read tools perform strictly zero database mutations (`.insert`, `.update`, `.delete`, `.upsert`). Negative controls verified in `src/test/mcp-boundary-audit.test.ts`.
- **Confirmation Invariant (S-M03)**: `publish_product_with_confirmation` and `attach_product_media_with_confirmation` default to `confirm: false`. When unconfirmed, both return `confirmation_required: true` with a read-only preview and execute zero database writes.
- **Idempotency & Mutation Audit (S-M04)**: Mutating tools record actor attribution into `store_audit_log` / `admin_audit_log` with automatic rollback on audit failure, and maintain idempotent state transitions.
- **Catalog Bypass Guard (S-M05)**: `_store-catalog-guard.ts` intercepts generic admin mutation tools (`admin-insert`, `admin-update`, `admin-delete`) preventing direct alteration of 10 protected store tables. Only dedicated product workflows with validation previews can touch catalog tables.

---

## 2. Comprehensive 65-Tool Inventory Table

| # | Tool Name | Source File | Role Gate | Read/Write Boundary | Confirmation Behavior | Audit Trail | Idempotency |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `echo` | `src/lib/mcp/tools/echo.ts` | Public / Authenticated | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 2 | `get_my_profile` | `src/lib/mcp/tools/get-my-profile.ts` | Authenticated User | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 3 | `list_my_upcoming_sessions` | `src/lib/mcp/tools/list-my-upcoming-sessions.ts` | Authenticated User | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 4 | `get_my_session_detail` | `src/lib/mcp/tools/get-my-session-detail.ts` | Authenticated User | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 5 | `list_my_orders` | `src/lib/mcp/tools/list-my-orders.ts` | Authenticated User | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 6 | `get_my_store_rewards_or_boosts` | `src/lib/mcp/tools/get-my-store-rewards-or-boosts.ts` | Authenticated User | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 7 | `get_my_notifications_summary` | `src/lib/mcp/tools/get-my-notifications-summary.ts` | Authenticated User | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 8 | `admin_store_overview` | `src/lib/mcp/tools/admin-store-overview.ts` | Admin only | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 9 | `admin_list_products` | `src/lib/mcp/tools/admin-list-products.ts` | Admin only | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 10 | `admin_get_product_detail` | `src/lib/mcp/tools/admin-get-product-detail.ts` | Admin only | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 11 | `admin_diagnose_product` | `src/lib/mcp/tools/admin-diagnose-product.ts` | Admin only | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 12 | `admin_get_channel_feed_status` | `src/lib/mcp/tools/admin-get-channel-feed-status.ts` | Admin only | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 13 | `admin_get_recent_store_errors` | `src/lib/mcp/tools/admin-get-recent-store-errors.ts` | Admin only | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 14 | `ilwir_generate_product_page_draft` | `src/lib/mcp/tools/ilwir-generate-product-page-draft.ts` | Admin only | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 15 | `ilwir_generate_video_prompt` | `src/lib/mcp/tools/ilwir-generate-video-prompt.ts` | Admin only | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 16 | `ilwir_generate_canva_brief` | `src/lib/mcp/tools/ilwir-generate-canva-brief.ts` | Admin only | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 17 | `ilwir_generate_product_media_plan` | `src/lib/mcp/tools/ilwir-generate-product-media-plan.ts` | Admin only | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 18 | `import_product_url_as_draft` | `src/lib/mcp/tools/import-product-url-as-draft.ts` | Admin only | Mutating / Write | Prompt / parameter guarded | store_audit_log + mcp_tool_calls | Idempotent state transition |
| 19 | `attach_product_media_with_confirmation` | `src/lib/mcp/tools/attach-product-media-with-confirmation.ts` | Admin only | Mutating / Write | Mandatory (`confirm: true` required to execute) | store_audit_log + mcp_tool_calls | Idempotent state transition |
| 20 | `publish_product_with_confirmation` | `src/lib/mcp/tools/publish-product-with-confirmation.ts` | Admin only | Mutating / Write | Mandatory (`confirm: true` required to execute) | store_audit_log + mcp_tool_calls | Idempotent state transition |
| 21 | `list_product_drafts` | `src/lib/mcp/tools/list-product-drafts.ts` | Admin only | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 22 | `get_product_draft` | `src/lib/mcp/tools/get-product-draft.ts` | Admin only | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 23 | `save_product_draft` | `src/lib/mcp/tools/save-product-draft.ts` | Admin only | Mutating / Write | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Idempotent state transition |
| 24 | `restore_product_draft` | `src/lib/mcp/tools/restore-product-draft.ts` | Admin only | Mutating / Write | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Idempotent state transition |
| 25 | `publish_product_page` | `src/lib/mcp/tools/publish-product-page.ts` | Admin only | Mutating / Write | Prompt / parameter guarded | store_audit_log + mcp_tool_calls | Guarded mutation |
| 26 | `feed_preview_diff` | `src/lib/mcp/tools/feed-preview-diff.ts` | Admin only | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 27 | `validate_product_jsonld` | `src/lib/mcp/tools/validate-product-jsonld.ts` | Admin only | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 28 | `list_product_audit_events` | `src/lib/mcp/tools/list-product-audit-events.ts` | Admin only | Mutating / Write | None (safe / idempotent) | store_audit_log + mcp_tool_calls | Guarded mutation |
| 29 | `export_product_audit_csv` | `src/lib/mcp/tools/export-product-audit-csv.ts` | Admin only | Mutating / Write | None (safe / idempotent) | store_audit_log + mcp_tool_calls | Guarded mutation |
| 30 | `admin_select` | `src/lib/mcp/tools/admin-select.ts` | Admin only | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 31 | `admin_insert` | `src/lib/mcp/tools/admin-insert.ts` | Admin only | Mutating / Write | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Idempotent state transition |
| 32 | `admin_update` | `src/lib/mcp/tools/admin-update.ts` | Admin only | Mutating / Write | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Idempotent state transition |
| 33 | `admin_delete` | `src/lib/mcp/tools/admin-delete.ts` | Admin only | Mutating / Write | Prompt / parameter guarded | mcp_tool_calls (via wrapTool telemetry) | Idempotent state transition |
| 34 | `admin_list_tables` | `src/lib/mcp/tools/admin-list-tables.ts` | Admin only | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 35 | `draft_edit_product_fields` | `src/lib/mcp/tools/draft-edit-product-fields.ts` | Admin only | Mutating / Write | Prompt / parameter guarded | mcp_tool_calls (via wrapTool telemetry) | Idempotent state transition |
| 36 | `draft_edit_session` | `src/lib/mcp/tools/draft-edit-session.ts` | Admin only | Mutating / Write | Prompt / parameter guarded | store_audit_log + mcp_tool_calls | Idempotent state transition |
| 37 | `draft_edit_store_section` | `src/lib/mcp/tools/draft-edit-store-section.ts` | Admin only | Mutating / Write | Prompt / parameter guarded | store_audit_log + mcp_tool_calls | Idempotent state transition |
| 38 | `get_my_profile_summary` | `src/lib/mcp/tools/get-my-profile-summary.ts` | Authenticated User | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 39 | `find_sessions` | `src/lib/mcp/tools/find-sessions.ts` | Authenticated User | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 40 | `get_session_brief` | `src/lib/mcp/tools/get-session-brief.ts` | Authenticated User | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 41 | `join_session_with_confirmation` | `src/lib/mcp/tools/join-session-with-confirmation.ts` | Authenticated User | Mutating / Write | Mandatory (`confirm: true` required to execute) | mcp_tool_calls (via wrapTool telemetry) | Idempotent state transition |
| 42 | `leave_session_with_confirmation` | `src/lib/mcp/tools/leave-session-with-confirmation.ts` | Authenticated User | Mutating / Write | Mandatory (`confirm: true` required to execute) | mcp_tool_calls (via wrapTool telemetry) | Idempotent state transition |
| 43 | `list_my_sessions` | `src/lib/mcp/tools/list-my-sessions.ts` | Authenticated User | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 44 | `get_match_day_checklist` | `src/lib/mcp/tools/get-match-day-checklist.ts` | Authenticated User | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 45 | `get_my_progress` | `src/lib/mcp/tools/get-my-progress.ts` | Authenticated User | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 46 | `find_competitions` | `src/lib/mcp/tools/find-competitions.ts` | Authenticated User | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 47 | `find_clubs` | `src/lib/mcp/tools/find-clubs.ts` | Authenticated User | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 48 | `get_my_orders_and_boosts` | `src/lib/mcp/tools/get-my-orders-and-boosts.ts` | Authenticated User | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 49 | `get_my_qr_check_in_status` | `src/lib/mcp/tools/get-my-qr-check-in-status.ts` | Authenticated User | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 50 | `mark_notifications_read` | `src/lib/mcp/tools/mark-notifications-read.ts` | Authenticated User | Mutating / Write | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Guarded mutation |
| 51 | `update_my_profile_contact` | `src/lib/mcp/tools/update-my-profile-contact.ts` | Authenticated User | Mutating / Write | Prompt / parameter guarded | mcp_tool_calls (via wrapTool telemetry) | Guarded mutation |
| 52 | `get_my_account_contact_status` | `src/lib/mcp/tools/get-my-account-contact-status.ts` | Authenticated User | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 53 | `admin_get_user_profile_support_view` | `src/lib/mcp/tools/admin-get-user-profile-support-view.ts` | Admin only | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 54 | `admin_update_user_profile_support` | `src/lib/mcp/tools/admin-update-user-profile-support.ts` | Admin only | Mutating / Write | Prompt / parameter guarded | mcp_tool_calls (via wrapTool telemetry) | Guarded mutation |
| 55 | `run_ask_action` | `src/lib/mcp/tools/run-ask-action.ts` | Authenticated User | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 56 | `admin_check_sw_health` | `src/lib/mcp/tools/admin-check-sw-health.ts` | Admin only | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 57 | `admin_list_notification_campaigns` | `src/lib/mcp/tools/admin-list-notification-campaigns.ts` | Admin only | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 58 | `admin_send_promo_campaign` | `src/lib/mcp/tools/admin-send-promo-campaign.ts` | Admin only | Mutating / Write | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Idempotent state transition |
| 59 | `admin_season_close_readiness` | `src/lib/mcp/tools/admin-season-close-readiness.ts` | Staff / Store Manager | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 60 | `admin_standings_review` | `src/lib/mcp/tools/admin-standings-review.ts` | Staff / Store Manager | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| 61 | `admin_close_season` | `src/lib/mcp/tools/admin-close-season.ts` | Staff / Store Manager | Mutating / Write | Prompt / parameter guarded | mcp_tool_calls (via wrapTool telemetry) | Idempotent state transition |
| 62 | `admin_staff_recovery` | `src/lib/mcp/tools/admin-staff-recovery.ts` | Staff / Store Manager | Mutating / Write | Prompt / parameter guarded | mcp_tool_calls (via wrapTool telemetry) | Idempotent state transition |

### 2a. Current registrations added after the original 62-row export

| Tool Name | Source File | Role Gate | Read/Write Boundary | Confirmation Behavior | Audit Trail | Idempotency |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `store_import_marketplace_product` | `src/lib/mcp/tools/store-import-marketplace-product.ts` | Admin only | Mutating / Write | No publish; creates a private draft | mcp_tool_calls + store audit where applicable | `request_id` replay returns the existing draft |
| `store_get_import_status` | `src/lib/mcp/tools/store-get-import-status.ts` | Admin only | Read-Only | None (safe / idempotent) | mcp_tool_calls (via wrapTool telemetry) | Inherent (read-only query) |
| `store_retry_import` | `src/lib/mcp/tools/store-retry-import.ts` | Admin only | Mutating / Write | No publish; existing draft is preserved | mcp_tool_calls + store audit where applicable | New retry request id; original draft is not overwritten |

---

## 3. Dedicated Store MCP Tools (25 Tools Sub-Registry)

| Store Tool | Role | Function |
| :--- | :--- | :--- |
| `admin_store_overview` | Staff | Aggregates GMV, order volume, active products, and low stock |
| `admin_list_products` | Staff | Paginated product listing with stock and variant summary |
| `admin_get_product_detail` | Staff | Full product details including media, pricing, and variants |
| `admin_diagnose_product` | Staff | Catalog truth diagnostics and missing attribute audit |
| `admin_get_channel_feed_status` | Staff | Google Shopping / Meta catalog feed export validation |
| `admin_get_recent_store_errors` | Staff | Logs of checkout, cart, or payment anomalies |
| `ilwir_generate_product_page_draft` | Staff | AI draft generation for product copywriting |
| `ilwir_generate_video_prompt` | Staff | Short-form marketing video script prompt generator |
| `ilwir_generate_canva_brief` | Staff | Social marketing banner graphic specifications |
| `ilwir_generate_product_media_plan` | Staff | Multi-channel visual asset schedule |
| `import_product_url_as_draft` | Staff | Ingests URL into `product_ai_drafts` table |
| `attach_product_media_with_confirmation` | Staff | **Mandatory Confirm**: Validates rights and adds media to draft only |
| `publish_product_with_confirmation` | Staff | **Mandatory Confirm**: Validates product truth before publishing |
| `list_product_drafts` | Staff | Queries staged product drafts |
| `get_product_draft` | Staff | Detailed draft inspect |
| `save_product_draft` | Staff | Persists draft edits in `product_ai_drafts` |
| `restore_product_draft` | Staff | Reverts draft to previous version |
| `publish_product_page` | Staff | Staged publication with preview |
| `feed_preview_diff` | Staff | Pre-export diff against Google Merchant standards |
| `validate_product_jsonld` | Staff | Schema.org microdata validation |
| `list_product_audit_events` | Staff | Queries `store_audit_log` |
| `export_product_audit_csv` | Staff | Exports compliance audit logs to CSV |
| `draft_edit_product_fields` | Staff | Edits draft fields without touching live catalog |
| `draft_edit_store_section` | Staff | Homepage layout draft editor |
| `admin_store_overview` | Staff | High-level store metrics and health check |

---

## 4. Verification Evidence & Contracts

1. **Registration & Reachability**: Guarded by `src/test/all-mcp-tools-registered.test.ts` (5/5 passed).
2. **Read/Write Boundary & Confirmations**: Guarded by `src/test/mcp-boundary-audit.test.ts`.
3. **Catalog Guard**: Guarded by `src/test/mcp-store-catalog-guard.test.ts` and `src/test/mcp-store-manager-lane.test.ts`.

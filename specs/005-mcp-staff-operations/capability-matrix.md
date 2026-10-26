# MCP Capability Matrix

**Feature**: `005-mcp-staff-operations`
**Generated**: 2026-09-01 from `src/lib/mcp/tools/` — not hand-written.
**Scope**: all 62 registered tools (62 tool files after excluding the 6 `_`-prefixed helper modules, 62 registrations in `src/lib/mcp/index.ts`).

## How to read this

| Column | Meaning |
|---|---|
| **Auth** | `admin` = passes `requireAdmin` before any work. `signed-in` = checks `ctx.isAuthenticated()`. `public` = no identity check. |
| **DB client** | `service (RLS bypassed)` = `supabaseServiceRole()`, full database authority. `user (RLS applies)` = `supabaseForUser(ctx)`, the caller's own token. `none` = no direct database access. |
| **Writes** | `write` = performs insert/update/upsert/delete. |

## Totals

| Measure | Count |
|---|---|
| Registered tools | 62 |
| Requires `admin` only | 26 |
| Requires `staff` (`STORE_ROLES`) | 9 |
| Requires `staff` (`COMPETITION_ROLES`) | 3 |
| Requires `staff` (`STAFF_ROLES`) | 1 |
| Requires sign-in only | 22 |
| No identity check | 1 (`echo`, no database access) |
| Uses service role (RLS bypassed) | 29 |
| Performs writes | 20 |
| **Serves a non-`admin` staff role (`store_manager`, `tournament_manager`, `moderator`)** | **13** |
| **Performs a competition operation** | **3** |

## Authorization invariant (verified, holds today)

Every one of the 29 service-role tools calls `requireAdmin` or `requireStaff` **and enforces the
result with an early return** before constructing the service client. Checked
mechanically per file, not inferred from the helper. There is no RLS-bypass hole.

Any new tool using `supabaseServiceRole()` must preserve this invariant; FR-M06
makes it a test rather than a review habit.

## Matrix

| Tool | File | Auth | DB client | Writes |
|---|---|---|---|---|
| `admin_check_sw_health` | `admin-check-sw-health.ts` | admin | service (RLS bypassed) | read |
| `admin_close_season` | `admin-close-season.ts` | staff (competition_roles) | service (RLS bypassed) | write |
| `admin_delete` | `admin-delete.ts` | admin | service (RLS bypassed) | write |
| `admin_diagnose_product` | `admin-diagnose-product.ts` | staff (store_roles) | service (RLS bypassed) | read |
| `admin_get_channel_feed_status` | `admin-get-channel-feed-status.ts` | admin | none | read |
| `admin_get_product_detail` | `admin-get-product-detail.ts` | staff (store_roles) | service (RLS bypassed) | read |
| `admin_get_recent_store_errors` | `admin-get-recent-store-errors.ts` | admin | service (RLS bypassed) | read |
| `admin_get_user_profile_support_view` | `admin-get-user-profile-support-view.ts` | admin | service (RLS bypassed) | read |
| `admin_insert` | `admin-insert.ts` | admin | service (RLS bypassed) | write |
| `admin_list_notification_campaigns` | `admin-list-notification-campaigns.ts` | staff (store_roles) | service (RLS bypassed) | read |
| `admin_list_products` | `admin-list-products.ts` | staff (store_roles) | service (RLS bypassed) | read |
| `admin_list_tables` | `admin-list-tables.ts` | admin | service (RLS bypassed) | read |
| `admin_season_close_readiness` | `admin-season-close-readiness.ts` | staff (competition_roles) | service (RLS bypassed) | read |
| `admin_select` | `admin-select.ts` | admin | service (RLS bypassed) | read |
| `admin_send_promo_campaign` | `admin-send-promo-campaign.ts` | admin | service (RLS bypassed) | write (preview → confirm_token → audited) |
| `admin_staff_recovery` | `admin-staff-recovery.ts` | staff (all_roles) | service (RLS bypassed) | write |
| `admin_standings_review` | `admin-standings-review.ts` | staff (competition_roles) | service (RLS bypassed) | read |
| `admin_store_overview` | `admin-store-overview.ts` | staff (store_roles) | service (RLS bypassed) | read |
| `admin_update_user_profile_support` | `admin-update-user-profile-support.ts` | admin | service (RLS bypassed) | write |
| `admin_update` | `admin-update.ts` | admin | service (RLS bypassed) | write |
| `attach_product_media_with_confirmation` | `attach-product-media-with-confirmation.ts` | admin | service (RLS bypassed) | write |
| `draft_edit_product_fields` | `draft-edit-product-fields.ts` | staff (store_roles) | service (RLS bypassed) | write |
| `draft_edit_session` | `draft-edit-session.ts` | admin | service (RLS bypassed) | write |
| `draft_edit_store_section` | `draft-edit-store-section.ts` | admin | service (RLS bypassed) | write |
| `echo` | `echo.ts` | public | none | read |
| `export_product_audit_csv` | `export-product-audit-csv.ts` | admin | none | read |
| `feed_preview_diff` | `feed-preview-diff.ts` | admin | none | read |
| `find_clubs` | `find-clubs.ts` | signed-in | user (RLS applies) | read |
| `find_competitions` | `find-competitions.ts` | signed-in | user (RLS applies) | read |
| `find_sessions` | `find-sessions.ts` | signed-in | user (RLS applies) | read |
| `get_match_day_checklist` | `get-match-day-checklist.ts` | signed-in | user (RLS applies) | read |
| `get_my_account_contact_status` | `get-my-account-contact-status.ts` | signed-in | user (RLS applies) | read |
| `get_my_notifications_summary` | `get-my-notifications-summary.ts` | signed-in | user (RLS applies) | read |
| `get_my_orders_and_boosts` | `get-my-orders-and-boosts.ts` | signed-in | user (RLS applies) | read |
| `get_my_profile_summary` | `get-my-profile-summary.ts` | signed-in | user (RLS applies) | read |
| `get_my_profile` | `get-my-profile.ts` | signed-in | user (RLS applies) | read |
| `get_my_progress` | `get-my-progress.ts` | signed-in | user (RLS applies) | read |
| `get_my_qr_check_in_status` | `get-my-qr-check-in-status.ts` | signed-in | user (RLS applies) | read |
| `get_my_session_detail` | `get-my-session-detail.ts` | signed-in | user (RLS applies) | read |
| `get_my_store_rewards_or_boosts` | `get-my-store-rewards-or-boosts.ts` | signed-in | user (RLS applies) | read |
| `get_product_draft` | `get-product-draft.ts` | admin | none | read |
| `get_session_brief` | `get-session-brief.ts` | signed-in | user (RLS applies) | read |
| `ilwir_generate_canva_brief` | `ilwir-generate-canva-brief.ts` | admin | service (RLS bypassed) | read |
| `ilwir_generate_product_media_plan` | `ilwir-generate-product-media-plan.ts` | admin | service (RLS bypassed) | read |
| `ilwir_generate_product_page_draft` | `ilwir-generate-product-page-draft.ts` | admin | service (RLS bypassed) | read |
| `ilwir_generate_video_prompt` | `ilwir-generate-video-prompt.ts` | admin | service (RLS bypassed) | read |
| `import_product_url_as_draft` | `import-product-url-as-draft.ts` | admin | service (RLS bypassed) | write |
| `store_import_marketplace_product` | `store-import-marketplace-product.ts` | admin | service (RLS bypassed) | write (draft only, never publishes) |
| `store_get_import_status` | `store-get-import-status.ts` | admin | service (RLS bypassed) | read |
| `store_retry_import` | `store-retry-import.ts` | admin | service (RLS bypassed) | write (new draft attempt only) |

| `join_session_with_confirmation` | `join-session-with-confirmation.ts` | signed-in | user (RLS applies) | write |
| `leave_session_with_confirmation` | `leave-session-with-confirmation.ts` | signed-in | user (RLS applies) | write |
| `list_my_orders` | `list-my-orders.ts` | signed-in | user (RLS applies) | read |
| `list_my_sessions` | `list-my-sessions.ts` | signed-in | user (RLS applies) | read |
| `list_my_upcoming_sessions` | `list-my-upcoming-sessions.ts` | signed-in | user (RLS applies) | read |
| `list_product_audit_events` | `list-product-audit-events.ts` | admin | none | read |
| `list_product_drafts` | `list-product-drafts.ts` | admin | none | read |
| `mark_notifications_read` | `mark-notifications-read.ts` | signed-in | user (RLS applies) | write |
| `publish_product_page` | `publish-product-page.ts` | admin | none | write |
| `publish_product_with_confirmation` | `publish-product-with-confirmation.ts` | staff (store_roles) | service (RLS bypassed) | write |
| `restore_product_draft` | `restore-product-draft.ts` | staff (store_roles) | service (RLS bypassed) | write |
| `run_ask_action` | `run-ask-action.ts` | signed-in | user (RLS applies) | read |
| `save_product_draft` | `save-product-draft.ts` | staff (store_roles) | service (RLS bypassed) | write |
| `update_my_profile_contact` | `update-my-profile-contact.ts` | signed-in | user (RLS applies) | write |
| `validate_product_jsonld` | `validate-product-jsonld.ts` | admin | none | read |
| `store_create_product_draft` | `store-create-product-draft.ts` | staff (store_roles) | service (RLS bypassed) | write |
| `store_update_product_draft` | `store-update-product-draft.ts` | staff (store_roles) | service (RLS bypassed) | write |
| `store_set_variants` | `store-set-variants.ts` | staff (store_roles) | service (RLS bypassed) | write |
| `store_attach_digital_asset` | `store-attach-digital-asset.ts` | staff (store_roles) | service (RLS bypassed) | write |
| `store_publish_product_with_confirmation` | `store-publish-product-with-confirmation.ts` | staff (store_roles) | service (RLS bypassed) | write |
| `competition_staff_action` | `competition-staff-action.ts` + `competition-player-staff-actions.server.ts` | staff (competition_roles); web `staffCompetitionPlayerAction` wrapper requires authenticated competition staff | service (RLS bypassed) after server guard | MCP and admin Players UI share preview → state/reason-bound confirm token → audit-before-write for current player/team withdrawal with refund question only, current player reports, and one/all season player messages; no money is moved |
| `host_list_my_sessions` | `host-list-my-sessions.ts` | signed-in (own host_id only) | service via `session-host-ops.server.ts` | read |
| `host_get_roster` | `host-get-roster.ts` | session host or admin | service via `session-host-ops.server.ts` | read |
| `host_edit_session` | `host-edit-session.ts` | session host or admin | service via `session-host-ops.server.ts` | write |
| `host_cancel_session` | `host-cancel-session.ts` | session host or admin | service via `session-host-ops.server.ts` | write |
| `host_set_join_lock` | `host-set-join-lock.ts` | session host or admin | service via `session-host-ops.server.ts` | write |
| `host_message_players` | `host-message-players.ts` | session host or admin | service via `session-host-ops.server.ts` | write |
| `host_get_checkin_code` | `host-get-checkin-code.ts` | session host or admin | user (RLS + RPC host check) | read |
| `host_get_share_links` | `host-get-share-links.ts` | session host or admin | service via `session-host-ops.server.ts` | read |
| `store_update_live_product` | `store-update-live-product.ts` | staff (store_roles) | service (RLS bypassed) | write |
| `store_create_product_from_json` | `store-create-product-from-json.ts` | staff (store_roles) | service (RLS bypassed) | write |
| `store_set_product_active` | `store-set-product-active.ts` | staff (store_roles) | service (RLS bypassed) | write |
| `host_search_venue` | `host-search-venue.ts` | signed-in | none (Mapbox gateway / OSM) | read |
| `host_upload_payment_qr` | `host-upload-payment-qr.ts` | signed-in (stores under caller's own folder) | service (storage manual-payments) | write |
| `host_create_session` | `host-create-session.ts` | signed-in (two-step HMAC confirm token bound to caller + fields) | user (RLS applies) via createSessionCore | write |
| `host_set_payment_qr` | `host-set-payment-qr.ts` | session host or admin | service via `session-payment-ops.server.ts` | write |
| `host_list_payments` | `host-list-payments.ts` | session host or admin | service via `session-payment-ops.server.ts` | read |
| `host_decide_payment` | `host-decide-payment.ts` | session host or admin | service via `session-payment-ops.server.ts` | write |
| `store_manage_promo_code` | `store-manage-promo-code.ts` | staff (store_roles) | service (RLS bypassed) | write |
| `store_manage_product_media` | `store-manage-product-media.ts` | staff (store_roles) | service (RLS bypassed) | write |
| `host_session_options` | `host-session-options.ts` | signed-in | user (RLS applies) | read |
| `host_seat_myself` | `host-seat-myself.ts` | session host only (own token, join_session RPC) | user (RLS applies) | write |
| `store_manage_marketing` | `store-manage-marketing.ts` | staff (store_roles) | service (RLS bypassed) | write |
| `admin_user_contact_directory` | `admin-user-contact-directory.ts` | admin / super_admin (requireAdmin); every lookup audited | service (RLS bypassed) — profiles.phone | read |
| `host_remove_player` | `host-remove-player.ts` | session host or admin | service via `session-host-ops.server.ts` | write |
| `host_delete_session` | `host-delete-session.ts` | session host_id or admin (never co-host) | service via `session-host-ops.server.ts` | write |
| `host_mark_refund` | `host-mark-refund.ts` | session host or admin | service via `session-host-ops.server.ts` | write (ledger only) |
| `store_list_orders` | `store-list-orders.ts` | staff (store_roles) | service via `store-order-ops.server.ts` | read |
| `store_get_order` | `store-get-order.ts` | staff (store_roles) | service via `store-order-ops.server.ts` | read |
| `store_update_order_status` | `store-update-order-status.ts` | staff (store_roles) + updateOrderStatusCore role check | service via `store-order-ops.server.ts` | write |
| `store_refund_order` | `store-refund-order.ts` | admin/super_admin/store_manager + assertRefundAdmin | service via `store-order-ops.server.ts` (executeRefundOrder) | write (money) |
| `store_sales_report` | `store-sales-report.ts` | staff (store_roles) | service via `store-order-ops.server.ts` | read |
| `store_bulk_update_products` | `store-bulk-update-products.ts` | staff (store_roles) + product authority | service via `store-order-ops.server.ts` | write |
| `store_list_articles` | `store-list-articles.ts` | staff (store_roles) | service (RLS bypassed) — articles | read |
| `store_get_article` | `store-get-article.ts` | staff (store_roles) | service (RLS bypassed) — articles | read |
| `store_update_article` | `store-update-article.ts` | staff (store_roles); sets metadata.auto=false | service (RLS bypassed) — articles | write |
| `store_set_article_status` | `store-set-article-status.ts` | staff (store_roles) | service (RLS bypassed) — articles | write |
| `store_rerun_publish_effects` | `store-rerun-publish-effects.ts` | staff (store_roles) + publish authority | service (RLS bypassed) via `publish-effects.server.ts` | write |
| `admin_article_comments_moderate` | `admin-article-comments-moderate.ts` | staff (staff_roles) | user (RLS applies), RPC `moderate_article_comment` | write |
| `admin_campaign_action` | `admin-campaign-action.ts` | admin | service (RLS bypassed) | write (preview → confirm_token → audited; includes one-user push via messages preferences and quiet hours) |
| `admin_errors` | `admin-errors.ts` | admin | service (RLS bypassed) | read |
| `admin_feature_flags` | `admin-feature-flags.ts` | admin | service (RLS bypassed) | write (audited) |
| `admin_live_pulse` | `admin-live-pulse.ts` | staff (`assertStaffRole` in `admin-pulse.functions.ts`) | service (RLS bypassed) inside server function | read |
| `admin_membership_action` | `admin-membership-action.ts` | admin | service (RLS bypassed) | write (audited) |
| `admin_payments_action` | `admin-payments-action.ts` | admin | service (RLS bypassed) | write (audited) |
| `admin_payments_health` | `admin-payments-health.ts` | admin | none | read |
| `admin_qa_data_cleanup` | `admin-qa-data-cleanup.ts` | admin | service (RLS bypassed) | write (audited) |
| `admin_recent_signups` | `admin-recent-signups.ts` | staff (`assertStaffRole` in `admin-pulse.functions.ts`) | service (RLS bypassed) inside server function | read |
| `admin_reviews_moderate` | `admin-reviews-moderate.ts` | staff (staff_roles) | service (RLS bypassed) for lookups; user (RLS applies) for RPC `moderate_session_review` | write |
| `admin_security_findings` | `admin-security-findings.ts` | admin | service (RLS bypassed) | write (audited) |
| `admin_session_action` | `admin-session-action.ts` | staff (staff_roles) | service (RLS bypassed) | write (audited) |
| `admin_sessions` | `admin-sessions.ts` | staff (staff_roles) | service (RLS bypassed) | read |
| `admin_user_action` | `admin-user-action.ts` | admin | service (RLS bypassed) | write (audited) |
| `admin_user_activity_timeline` | `admin-user-activity-timeline.ts` | signed-in (`listUserJourney` asserts admin) | none (server functions) | read |
| `get_session_review_link` | `get-session-review-link.ts` | staff (review_link_roles) | user (RLS applies) | read |
| `get_session_reviews` | `get-session-reviews.ts` | signed-in | user (RLS applies) | read |
| `host_request_reviews` | `host-request-reviews.ts` | session host only (nudge service checks `session_host_required`) | user (RLS applies); service inside `session-reviews.nudges.server.ts` | write (sends reminders) |
| `seo_route_audit` | `seo-route-audit.ts` | staff (staff_roles) | service (RLS bypassed) | write (audit row only) |
| `share_article` | `share-article.ts` | signed-in | user (RLS applies) | read |
| `site_adsense_readiness` | `site-adsense-readiness.ts` | staff (staff_roles) | service (RLS bypassed) | write (audit row only) |
| `staff_close_flex_season` | `staff-close-flex-season.ts` | staff (competition_roles) | service (RLS bypassed) | write (audited) |
| `staff_set_season_playoff_size` | `staff-season-playoff-size.ts` | staff (competition_roles) | service (RLS bypassed) | write (audited; the preview binds the current and proposed size) |
| `staff_club_action` | `staff-club-action.ts` | staff (staff_roles) | service (RLS bypassed) | write (audited) |
| `staff_flex_match_action` | `staff-flex-match-action.ts` | staff (competition_roles) | service (RLS bypassed) | write (audited) |
| `staff_team_league_action` | `staff-team-league-action.ts` | staff (competition_roles) | service (RLS bypassed); user (RLS applies) for fixture load | write (audited) |
| `store_create_article` | `store-create-article.ts` | staff (store_roles) | service (RLS bypassed) — articles | write (audited) |
| `store_create_digital_upload` | `store-create-digital-upload.ts` | staff (store_roles) | service (RLS bypassed) | write (audit row, then signed upload URL) |
| `store_delete_article` | `store-delete-article.ts` | staff (store_roles) | service (RLS bypassed) — articles | write (audited) |
| `store_delete_product` | `store-delete-product.ts` | staff (store_roles) | user (RLS applies) via product authority | write (via product authority) |
| `store_manage_product_packages` | `store-manage-product-packages.ts` | staff (store_roles) | service (RLS bypassed) for reads; user (RLS applies) for authority writes | write (via product authority) |

> **015 additions (T042/T073).** These six tools were added by Spec 015 and all
> delegate to the single product authority / competition staff paths, enforce
> `requireStaff` with an early return before constructing the service client, and
> are audited. The counts in the header and Totals table above describe the
> 2026-09-01 snapshot (62 tools) and are **stale by design** — the matrix row set
> is the contract this file is tested on.
>
> **016 additions (FR-016-12 / FR-016-20).** Eleven tools: eight `host_*` tools
> guarded in `src/lib/session-host-ops.server.ts` (`requireSessionHost`: caller is
> `sessions.host_id`, or passes `requireAdmin`) that reuse the session-manage
> writes (change log, chat card, `enqueueMany`, auto-email); none can mark
> attendance. Three `store_*` tools on `requireStaff(STORE_ROLES)`; live edits are
> catalog-truth checked, drafts are created inactive, and publishing stays with
> `store_publish_product_with_confirmation`.

## Staff roles breakdown

`app_role` has six values (`src/integrations/supabase/types.ts:12050-12056`).
`is_staff()` recognises five of them. The MCP surface now recognises `store_manager`, `tournament_manager`, and `moderator`.

| Role | Recognised by `is_staff()` | Has any MCP tool | Note |
|---|---|---|---|
| `admin` | yes | yes (39) | canonical admin role |
| `super_admin` | yes | yes (13 staff + unproven generic) | admitted by `STORE_ROLES`, `COMPETITION_ROLES`, `STAFF_ROLES` |
| `store_manager` | yes | **yes (9)** | admitted by all 9 store tools |
| `tournament_manager` | yes | **yes (4)** | admitted by 3 competition tools + staff recovery |
| `moderator` | yes | **yes (1)** | admitted by staff recovery |
| `user` | no | n/a | player tools only, correctly |


---

## C2-07 — store coverage re-check (2026-10-24, Phase C worker #3)

Scope: can an assistant, through MCP alone, create and manage **every product kind** the
store supports? Method: read the shared contract (`src/lib/store-product-schema.ts`), the
authority (`src/lib/store/product-authority.server.ts`) and the store tool schemas, and
compare. **No tool was executed; no live data was read.** Every row is a source reading.

### The kinds, as the code actually defines them

`product_kind` is a legacy string (`physical`, `power_up`, and — in tool schemas —
`digital_download`, `external_link`). The capability resolver does not branch on it alone:
it reads `fulfillment_type` (`physical | digital | service | entitlement | none`),
`billing_model`, `inventory_policy`, `delivery_method` and `payment_policy`, with
`KIND_DEFAULTS` filling whatever is omitted. So "every product kind" means those atoms, not
the legacy kind string.

### Coverage

| Job | Tool | Guard | Preview → confirm | Audit | Test |
|---|---|---|---|---|---|
| Create any kind (draft) | `store_create_product_draft` | `STORE_ROLES` | no (drafts are non-destructive) | yes | `022-mcp-store-articles`, matrix |
| Create from a full JSON payload | `store_create_product_from_json` | `STORE_ROLES` | no | yes | `022-sm-store-mcp-matrix` |
| Edit any field incl. variants/stock/price/SEO | `store_update_product_draft` (`patch: draftPatchSchema`) | `STORE_ROLES` | preview → `diff_hash` | yes | `022-sm-price-propagation` |
| Variants / stock | `store_set_variants` | `STORE_ROLES` | preview → `diff_hash` | yes | `022-s-packages` |
| Photos (URL + upload), reorder, remove | `store_manage_product_media`, `attach_product_media_with_confirmation` | `STORE_ROLES` | attach: yes | yes | matrix |
| Digital file attach | `store_attach_digital_asset`, `store_create_digital_upload` | `STORE_ROLES` | — | yes | matrix |
| Publish / unpublish / archive / restore | `store_publish_product_with_confirmation`, `store_set_product_active` | `STORE_ROLES` | preview → bound confirm token | yes | `022-sm-publish-confirm-retry` |
| Delete | `store_delete_product` | `STORE_ROLES` | confirm token | yes | matrix |
| Orders + refunds | `store_list_orders`, `store_get_order`, `store_update_order_status`, `store_refund_order` | `STORE_ROLES` | refund: ceiling guard | yes | `022-s-refund-ceiling.pglite` |
| Promo codes / marketing / packages / bundles | `store_manage_promo_code`, `store_manage_marketing`, `store_manage_product_packages` | `STORE_ROLES` | — | yes | matrix |

### The one real gap, and why it is not a capability hole

`store_create_product_draft`'s `inputSchema` exposes `product_kind` and a two-value
`billing_model`, but **not** `fulfillment_type`, `inventory_policy`, `delivery_method`,
`payment_policy`, `requires_package`, `free_claim_limit` or `download_limit` — even though
the contract it feeds (`store-product-schema.ts`) accepts all of them and
`store_update_product_draft` accepts the whole `draftPatchSchema` as `patch`.

So an assistant **cannot** create a `fulfillment_type: "service"` or `"entitlement"`
product in one call. It can create the draft and then patch the atoms in a second call,
which is a real extra round trip but not a missing capability. `store_create_product_from_json`
has the same narrower surface (`kind` defaults to `physical`, `billing_model` is
`one_time | free`).

**FIXED (C2-07 follow-up).** The deferral was right for the wrong reason: I had said
`contractToProductFields` was UNVERIFIED. Reading it proved it forwarded only title,
product_kind, billing_model, price_cents, slug, description, currency,
compare_at_price_cents, external_url and metadata — every atom was dropped on the floor.
Widening the tool schema first would have accepted a field and then silently not written it,
which is worse than refusing it: the caller believes the product is digital while the row
says physical.

So all three layers were changed together:

1. `src/lib/store/product-contract.ts` — `commonFields` now carries `fulfillment_type`,
   `inventory_policy`, `delivery_method`, `payment_policy`, `requires_package`,
   `free_claim_limit`, `download_limit`, validated against the same closed enums the resolver
   reads. Because the union spreads `commonFields`, all four kinds gained them at once.
2. `contractToProductFields` forwards each atom **only when supplied**, so an omitted atom
   still means "kind default" and every pre-015 product stays correct with no backfill.
3. `store_create_product_draft` exposes them in its input schema, using the shared enum
   schemas rather than ad-hoc lists so the two cannot drift.

Test: `022-c2-07-create-atoms` — 11/11, including the negative controls that an unknown atom
value is still refused by name, that a non-contract field is still refused, and that an
unsupplied atom is **not invented** into the insert payload.

Regressions: `s019-product-contract` 47/47, `022-sm-store-mcp-matrix` 49/49. tsc 0 errors.

Still narrower: `store_create_product_from_json` keeps its own `kind`/`billing_model`
surface. It funnels through the same contract, so the atoms are now accepted if sent, but its
schema does not advertise them yet.

### Registry

No tool was added or removed, so `all-mcp-tools-registered`, `mcp-boundary-audit` S-M01,
`s019-article-tools` and `mcp-tool-error-contract-d9` counts are unchanged by this pass.

## C3-F — MCP completeness re-check (2026-10-25, Phase C worker #4)

Scope: the areas the owner listed. Each row was checked by reading the tool file (or the shared helper it delegates to) and by mapping each tool name to the test files that mention it. "Guard" is the `requireStaff` or `requireAdmin` call, or the shared helper a thin wrapper calls. A wrapper with no guard of its own is not a gap until its helper is read: `src/lib/store-order-ops.server.ts` applies `requireStaff` to every order call. "Test" lists files that name the tool; GAP means no file exercises its behaviour.

| Job | Tool | Guard | Preview → confirm | Audit | Test |
|---|---|---|---|---|---|
| Sessions: list and search | `admin_sessions` | `requireStaff`, STAFF_ROLES | not needed (read) | none (read) | `022-mcp-admin-sessions` |
| Sessions: cancel, refund, notify | `admin_session_action` | `requireStaff`, STAFF_ROLES | `confirm_token` | audit call | `022-mcp-admin-sessions` |
| Leagues: flex match staff reschedule proposal, resolve, void, force-confirm | `staff_flex_match_action` | `requireStaff`, COMPETITION_ROLES; shared `rescheduleFlexMatch` rechecks participant/staff authority | `confirm_token` binds match, proposed ISO time, and reason | shared reschedule ledger + audit call | `022-mcp-staff-flex`, `022-c3-e-flex-staff-reschedule` |
| Leagues: team fixtures, registrations, results, sheets | `staff_team_league_action` | `requireStaff`, COMPETITION_ROLES | `confirm_token` | audit call | `022-mcp-staff-team-league` |
| Leagues: close a flex season (C3-E) | `staff_close_flex_season` | `requireStaff`, COMPETITION_ROLES; the engine re-checks the staff role | `confirm_token` bound to `override_disputes`; the preview returns `would_close` and the outstanding counts | audit call; the engine writes `season_close_override` before any close write | `022-mcp-staff-flex`, `022-c3-e-season-close-override` |
| Leagues: close a team season (C3-E) | `admin_close_season` | `requireStaff`, COMPETITION_ROLES; the engine re-checks the staff role | `confirm_token` (preview, then confirm) | audit call; the engine writes `season_close_override` before any close write | `022-c3-e-admin-close-season`, `mcp-competition-lane` |
| Leagues: standings review | `admin_standings_review` | `requireStaff`, COMPETITION_ROLES | not needed (read) | none (read) | GAP: no test file names it |
| Articles: create | `store_create_article` | `requireStaff`, STORE_ROLES | `confirm_token` | audit call | `022-mcp-store-articles`, `s019-article-tools` |
| Articles: read and list | `store_get_article`, `store_list_articles` | `requireStaff`, STORE_ROLES | not needed (read) | none (read) | `s019-article-tools` |
| Articles: edit | `store_update_article` | `requireStaff`, STORE_ROLES | not needed; reversible; any edit locks the copy with `metadata.auto=false` | audit call | `s019-article-tools` |
| Articles: publish, schedule, unpublish | `store_set_article_status` | `requireStaff`, STORE_ROLES | not needed; readiness of 60 or more is enforced | audit call | `022-mcp-store-articles`, `s019-article-tools` |
| Articles: archive | `store_delete_article` | `requireStaff`, STORE_ROLES | `confirm_token` | audit call | `022-mcp-store-articles` |
| SEO: route audit | `seo_route_audit` | `requireStaff`, STAFF_ROLES | not needed (read; allow-listed origin only) | audit call | `022-mcp-seo-audit` |
| Reviews: list, hide, restore | `admin_reviews_moderate` | `requireStaff`, STAFF_ROLES | not needed; reversible; a reason of 8 or more characters is required | database moderation authority | `022-c3-f-reviews-moderate` (C3-F behaviour test) |
| Article comments: hide, restore | `admin_article_comments_moderate` | `requireStaff`, STAFF_ROLES | not needed; reversible; a reason of 8 or more characters is required | database moderation authority | `022-c3-f-article-comments-moderate` (C3-F behaviour test) |
| Members: membership grant, revoke, reset test | `admin_membership_action` | `requireAdmin` | `confirm_token` | audit call | `022-mcp-admin-membership` |
| Members: suspend, classify, role grants | `admin_user_action` | `requireAdmin`; role grants also need super_admin and two confirmations | `confirm_token` | audit call | `022-mcp-admin-user-action`, `022-mcp-confirm-token` |
| Payments: health (secret names only, never values) | `admin_payments_health` | `requireAdmin` | not needed (read) | none (read) | `022-mcp-admin-payments` |
| Payments: actions | `admin_payments_action` | `requireAdmin` | `confirm_token` | audit call | `022-mcp-admin-payments` |
| Feature flags | `admin_feature_flags` | `requireAdmin` | `confirm_token` | audit call | `022-mcp-feature-flags`, `022-mcp-confirm-token` |
| Errors | `admin_errors` | `requireAdmin` | not needed (read) | none (read) | `022-mcp-admin-errors` |
| Store orders: list, detail, sales | `store_list_orders`, `store_get_order`, `store_sales_report` | `guardStore` → `requireStaff` in `src/lib/store-order-ops.server.ts` | not needed (read) | none (read) | `mcp-full-control-1008` |
| Store orders: fulfil (pack, ship with tracking, deliver, cancel) | `store_update_order_status` | `guardStore`; shipment fields are refused on digital orders (C2-02) | the store's state machine | audit call | `022-c2-mcp-order-shipment`, `022-c2-admin-order-shipment` |
| Store orders: refund | `store_refund_order` | `guardStore` with `REFUND_TOOL_ROLES` (admin, super_admin, store_manager) | `dry_run` and a `confirm` flag; idempotent | audit call (two write paths) | `022-w4-store-refund-replay`, `022-mcp-confirm-token-uses.pglite` |
| Store products: create, edit, publish, media, packages, promos, marketing | see the C2-07 section above | see the C2-07 section above | see the C2-07 section above | see the C2-07 section above | see the C2-07 section above |

| Leagues: set the playoff size (C3-E) | `staff_set_season_playoff_size` | `requireStaff`, COMPETITION_ROLES | `confirm_token` bound to the current size, the proposed size and the reason; refused once the season is closed | audit call (`season_playoff_size.set`); an audit failure is returned as `audit_failed` | `022-c3-e-playoff-size-tool`, `022-c3-playoff-size-rule`, `022-c3-playoff-size-rpc.pglite` |
| Leagues: create Team/Flex league and season through existing shared create paths; edit safe fields, hide/show, archive, registration open/close, reasoned reopen (refused at preview while the league is hidden, archived or draft, or the season is hidden or not completed), season entry price change (future payments only; paid and pending amounts untouched; audited old and new), guarded league or season delete (C3-E Task 2, C3-E-d) | `staff_manage_league_lifecycle` | `requireStaff`, COMPETITION_ROLES | `confirm_token` bound to action, target, create fields or patch, reason, current record, parent and delete counts; blocked delete reports settled payment, pending checkout, live entrants, scheduled fixtures, open matches, played history, club honour records or kept history records and offers Archive | Shared create RPCs, `manage_league_lifecycle`, `delete_league_if_unused` and `delete_season_if_unused` write `admin_audit_log` in the same transaction as the change; audit failure returns a trace id and rolls back | `022-c3-mcp-league-lifecycle`, `022-c3-league-lifecycle.pglite`, `022-c3-lifecycle-create-authorization`, `022-c3-season-reopen-guard`, `022-c3-e-league-delete-guard` |

GAPS found by this pass (not fixed here):
- `admin_standings_review`: behaviour test added (`022-c3-f-standings-review`, 6 tests). It now reports `playoff_top_n` and `qualifies_for_playoff`.
- `admin_reviews_moderate` and `admin_article_comments_moderate`: behaviour tests added (`022-c3-f-reviews-moderate` 10 tests, `022-c3-f-article-comments-moderate` 6 tests), including the hide and restore paths and the RPC failure.
- Not present as MCP tools (checked by tool name): create league, create season, delete season, reschedule a flex match, and a staff report on a player. `admin_staff_recovery` no longer exposes `reopen_season`; reopening now goes through the lifecycle tool with a reason and confirm token. Create remains on the existing admin UI paths; it is not duplicated as an MCP insert. Present but outside the C3-E close path: `staff_flex_match_action` void_match, `staff_team_league_action` enter_result and reopen_sheet, and `host_remove_player` and `host_message_players` (host-scoped, not staff-wide).

## Spec 023 T18 — lineup and payment-by-name tools (2026-10-26)

Every write uses preview, then `confirm_token` (single use, bound to the exact state previewed), then the action, then an audit row. Players are found by exact display name inside the one session; an ambiguous name returns the candidate display names only. No tool here returns a phone number, an email, a payment reference or the WhatsApp link.

| Capability | Tool (file) | Guard | Confirm | Audit | Tests |
|---|---|---|---|---|---|
| Lineup view for the host | `host_get_lineup` (`host-get-lineup.ts`) | `requireSessionHost` (host or admin) | not needed (read) | none (read) | `023-mcp-lineup` |
| Lineup view for a signed-in viewer | `get_session_lineup` (`get-session-lineup.ts`) | signed in; the caller's own client, so RLS decides who sees the session and the spots | not needed (read) | none (read) | `023-mcp-lineup` |
| Lineup settings: team count, formation, team names | `host_set_lineup` (`host-set-lineup.ts`) | `requireSessionHost`; `saveLineupSettings` re-checks host or admin | `confirm_token` bound to the lineup snapshot | `lineup.settings.update` (lineup server) | `023-mcp-lineup` |
| Move a player to a team and slot | `host_move_player` (`host-move-player.ts`) | `requireSessionHost`; name resolved in this session; `hostMoveSpot` re-checks | `confirm_token` bound to the lineup snapshot and the target | `lineup.spot.host_move` (lineup server) | `023-mcp-lineup` |
| Save or clear the WhatsApp group link | `host_set_whatsapp_group` (`host-set-whatsapp-group.ts`) | `requireSessionHost`; `setWhatsappLink` re-checks host or admin | `confirm_token` bound to a digest of the URL (the URL is never echoed) | `lineup.whatsapp_link.set` (saved flag only, no URL) | `023-mcp-lineup` |
| Player takes a free spot | `pick_my_lineup_spot` (`pick-my-lineup-spot.ts`) | signed in; the claim RPC checks the join and the lock | `confirm_token` bound to the lineup snapshot and the spot | `lineup.spot.claim` (written by the tool) | `023-mcp-lineup` |
| Host or lineup options (formations, team counts) | `host_session_options` (`host-session-options.ts`) | signed in; read from `formations.ts` | not needed (read) | none (read) | `023-mcp-lineup` |
| Create a session with lineup fields | `host_create_session` (`host-create-session.ts`) | same guard as before; lineup planned before any write | existing `confirm_token`, fingerprint now includes the lineup plan | `lineup.settings.update` and `lineup.whatsapp_link.set` (lineup server) | `023-mcp-lineup`, `022-mcp-host-create-session-confirm` |
| One player's payment by name | `host_find_payment` (`host-find-payment.ts`) | `requireSessionHost`; name resolved in this session; ambiguous returns candidates only | not needed (read) | none (read) | `023-mcp-payment-by-name` |
| Receipt link (10 minutes) | `host_get_payment_receipt` (`host-get-payment-receipt.ts`) | `requireSessionHost` (host or admin); a player or other staff is refused | not needed (read); the link expires after 600 seconds | `mcp.host_get_payment_receipt`, written before the link is returned; if the audit fails, no link is given | `023-mcp-payment-by-name` |
| Story article regeneration (T26b, baseline gap closed here) | `admin_regenerate_session_article` (`admin-regenerate-session-article.ts`) | `requireStaff`, STORE_ROLES | `confirm_token` | audit call | `023-mcp-session-article` |
| Session story article status (T26b, baseline gap closed here) | `get_session_article` (`get-session-article.ts`) | signed in; the host, an active player (joined, attended, waitlist) or staff (admin, super_admin, moderator) only | not needed (read) | none (read) | `023-mcp-session-article` |
| Leagues: create, edit, registration, reopen, hide, archive, guarded delete (baseline gap closed here) | `staff_manage_league_lifecycle` (`staff-manage-league-lifecycle.ts`) | `requireStaff`, COMPETITION_ROLES | `confirm_token` bound to action, target, create fields or patch, reason, current record, parent and delete counts | audit call; blocked delete reports why and offers Archive | `022-c3-mcp-league-lifecycle` |

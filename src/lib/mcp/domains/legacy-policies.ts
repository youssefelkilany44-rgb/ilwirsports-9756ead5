/**
 * Reviewed exact legacy tool audiences (not name-prefix inference).
 * Role eligibility is not authorization to a specific resource or mode.
 * Per-handler auth, RLS, ownership, confirmation and capability checks remain mandatory.
 */
import type { OmniDomain, OmniPrincipal } from "./contracts";
export type OmniAccess = "public" | "customer" | "staff" | "admin" | "host" | "unclassified";
export type LegacyPolicy = {
  domain: OmniDomain; access: OmniAccess; audience: readonly OmniPrincipal[];
  authority: string; resource_scope: string;
};
const STAFF = ["admin","super_admin","moderator","store_manager","tournament_manager"] as const;
const STORE = ["admin","super_admin","store_manager"] as const;
const COMPETITION = ["admin","super_admin","tournament_manager"] as const;
const ADMIN = ["admin","super_admin"] as const;
const CUSTOMER = ["customer"] as const;
const PUBLIC = ["anonymous","customer"] as const;
const HOST = ["host","admin","super_admin"] as const;
export const LEGACY_POLICIES = new Map<string, LegacyPolicy>();
function add(names: string[], policy: LegacyPolicy) {
  for (const name of names) {
    if (LEGACY_POLICIES.has(name)) throw new Error("Duplicate legacy policy: "+name);
    LEGACY_POLICIES.set(name,Object.freeze({...policy,audience:Object.freeze([...policy.audience])}));
  }
}
add(["echo","get_session_reviews","share_article"],
  {domain:"buyer",access:"public",audience:PUBLIC,authority:"read-only handler; public RLS/published-state filters",resource_scope:"public content only; merchant transport still OAuth"});
add(["omni_discover_capabilities"],{domain:"developer",access:"customer",audience:CUSTOMER,authority:"verified caller role resolution",resource_scope:"role-filtered source metadata"});
add(["omni_get_workflow_guide","omni_get_error_playbook"],
  {domain:"developer",access:"public",audience:PUBLIC,authority:"read-only guidance; workflow role checks inside handler",resource_scope:"per-tool role-filtered metadata"});
add(["get_my_profile","list_my_upcoming_sessions","get_my_session_detail","list_my_orders",
  "get_my_store_rewards_or_boosts","get_my_notifications_summary","get_my_profile_summary",
  "find_sessions","get_session_brief","join_session_with_confirmation","leave_session_with_confirmation",
  "list_my_sessions","get_match_day_checklist","get_my_progress","find_competitions","find_clubs",
  "get_my_orders_and_boosts","get_my_qr_check_in_status","mark_notifications_read",
  "update_my_profile_contact","get_my_account_contact_status","run_ask_action",
  "get_session_lineup","pick_my_lineup_spot"],
  {domain:"customer",access:"customer",audience:CUSTOMER,authority:"ctx.isAuthenticated + verified ctx identity and delegated user-scoped/RLS checks",resource_scope:"own account or caller-visible resource; operation checks remain"});
add(["get_session_review_link","get_session_article"],
  {domain:"customer",access:"customer",audience:CUSTOMER,authority:"ctx.isAuthenticated; session host, active participant or admin/super_admin/moderator",resource_scope:"specific session membership or approved staff role"});
add(["host_list_my_sessions","host_search_venue","host_upload_payment_qr","host_create_session","host_session_options"],
  {domain:"customer",access:"customer",audience:CUSTOMER,authority:"authenticated host onboarding or own-host listing",resource_scope:"own identity; creation/onboarding/upload validation"});
add(["host_get_roster","host_edit_session","host_cancel_session","host_set_join_lock",
  "host_message_players","host_get_checkin_code","host_get_share_links","host_set_payment_qr",
  "host_list_payments","host_decide_payment","host_remove_player","host_delete_session","host_mark_refund",
  "host_get_lineup","host_set_lineup","host_move_player","host_set_whatsapp_group",
  "host_find_payment","host_get_payment_receipt"],
  {domain:"customer",access:"host",audience:HOST,authority:"requireSessionHost in session-host/payment-ops or direct handler",resource_scope:"specific session host or verified admin; payment mapped to session"});
add(["host_set_split_halves","host_seat_myself","host_request_reviews"],
  {domain:"customer",access:"host",audience:["host"],authority:"authenticated strict session owner check / hosted split-halves authority",resource_scope:"specific owned session only"});
add(["store_remote_health","store_remote_product_receipts","store_remote_import_failures",
  "store_collection_drafts","admin_store_overview","store_operations_health",
  "store_manage_kit_prices","store_manage_shipping_policy","admin_list_products","admin_get_product_detail",
  "admin_diagnose_product","admin_get_channel_feed_status","attach_product_media_with_confirmation",
  "store_create_product_draft","store_update_product_draft","store_set_variants","store_attach_digital_asset",
  "store_publish_product_with_confirmation","save_product_draft","restore_product_draft",
  "draft_edit_product_fields","admin_list_notification_campaigns","store_update_live_product",
  "store_create_product_from_json","store_set_product_active","store_delete_product","store_create_digital_upload",
  "store_upload_digital_asset_inline","store_manage_product_packages","store_manage_promo_code",
  "store_manage_product_media","store_manage_marketing","admin_create_advanced_product",
  "admin_attach_product_video","admin_generate_pillar_copy","admin_set_product_payment_rails",
  "store_list_orders","store_get_order","store_update_order_status","store_refund_order",
  "store_sales_report","store_bulk_update_products","store_list_articles","store_get_article",
  "store_update_article","store_set_article_status","store_rerun_publish_effects","store_create_article",
  "store_delete_article","admin_regenerate_session_article"],
  {domain:"merchant",access:"staff",audience:STORE,authority:"requireStaff(ctx, STORE_ROLES) or store-order-ops guardStore; elevated modes still require their own checks",resource_scope:"authorized store resources and mode-specific canonical service checks"});
add(["admin_get_recent_store_errors","ilwir_generate_product_page_draft","ilwir_generate_video_prompt",
  "ilwir_generate_canva_brief","ilwir_generate_product_media_plan","import_product_url_as_draft",
  "store_import_marketplace_product","store_get_import_status","store_retry_import","list_product_drafts",
  "get_product_draft","publish_product_page","feed_preview_diff","validate_product_jsonld",
  "list_product_audit_events","export_product_audit_csv","admin_list_tables","admin_select","admin_insert",
  "admin_update","admin_delete","draft_edit_session","draft_edit_store_section",
  "admin_get_user_profile_support_view","admin_update_user_profile_support","admin_check_sw_health",
  "admin_send_promo_campaign","admin_user_contact_directory","admin_user_activity_timeline",
  "admin_broadcast_product_launch","admin_get_store_analytics","admin_set_store_duitnow_qr","admin_errors",
  "admin_qa_data_cleanup","admin_membership_action","admin_campaign_action","admin_feature_flags",
  "admin_user_action","admin_payments_action","admin_payments_health","admin_security_findings"],
  {domain:"merchant",access:"admin",audience:ADMIN,authority:"requireAdmin or request-context-bound listUserJourney admin authority",resource_scope:"admin-only operations; existing allowlists, redaction, and action-specific restrictions"});
add(["admin_sessions","admin_session_action","staff_club_action","seo_route_audit","site_adsense_readiness",
  "admin_reviews_moderate","store_moderate_product_reviews","admin_article_comments_moderate","admin_live_pulse","admin_recent_signups"],
  {domain:"merchant",access:"staff",audience:STAFF,authority:"requireStaff(STAFF_ROLES) or request-context-bound assertStaffRole",resource_scope:"staff operations; role-specific projections and actions remain enforced"});
add(["admin_season_close_readiness","admin_standings_review","admin_close_season","competition_staff_action",
  "staff_flex_match_action","staff_close_flex_season","staff_set_season_playoff_size",
  "staff_manage_league_lifecycle","staff_team_league_action"],
  {domain:"merchant",access:"staff",audience:COMPETITION,authority:"requireStaff(COMPETITION_ROLES)",resource_scope:"competition operations; team/season/action-specific constraints"});
add(["admin_staff_recovery"],
  {domain:"merchant",access:"staff",audience:["admin","super_admin","tournament_manager","moderator"],authority:"requireStaff([...COMPETITION_ROLES, moderator])",resource_scope:"specific recovery action checks"});
add(["admin_article_agent_status","admin_article_agent_plan","admin_article_editorial_overview","admin_article_generate_hero"],
  {domain:"ai_operations",access:"admin",audience:ADMIN,authority:"requireAdmin",resource_scope:"authorized editorial/AI operation; existing action/confirmation constraints"});

// Explicit source inventory parity for Agent02; module metadata supplies runtime risk/confirmation.
add(["store_add_order_note"], {domain:"merchant",access:"staff",audience:STORE,authority:"requireStaff(ctx, STORE_ROLES)",resource_scope:"append-only actor-bound order note, explicit visibility, durable receipt"});
add(["store_list_locations","store_manage_stock_locations"], {domain:"merchant",access:"staff",audience:STORE,authority:"requireStaff(ctx, STORE_ROLES)",resource_scope:"private location metadata only; actor-bound preview, CAS and receipt; no allocated quantities"});
add(["store_adjust_inventory","store_get_inventory_history","store_preview_tax"],
  {domain:"merchant",access:"staff",audience:STORE,authority:"requireStaff(ctx, STORE_ROLES)",resource_scope:"canonical staff inventory or quote service; signed adjustment confirmation and receipt"});
add(["get_tool_help","validate_tool_payload","get_my_permissions"],
  {domain:"developer",access:"customer",audience:CUSTOMER,authority:"verified caller role resolution; no tool execution",resource_scope:"caller-visible registered metadata and own role eligibility only"});
add(["learn_ilwir_api","search_docs_chunks","fetch_full_docs","introspect_store_schema","get_api_version","get_deprecations","get_tool_examples"],
  {domain:"developer",access:"customer",audience:CUSTOMER,authority:"verified caller role resolution; read-only registered reference",resource_scope:"caller-visible registered API metadata and safe curated examples only"});

add(["store_get_inventory_levels","store_list_low_stock"],
  {domain:"merchant",access:"staff",audience:STORE,authority:"requireStaff(ctx, STORE_ROLES)",resource_scope:"authorized staff inventory reads"});
add(["store_list_pages","store_get_page","store_list_section_types","store_visual_page_mutate","store_get_visual_page_receipt","store_media_library_list","store_media_upload_create","store_media_upload_job","store_media_library_edit"],
  {domain:"merchant",access:"admin",audience:ADMIN,authority:"requireAdmin(ctx)",resource_scope:"authorized visual page and media operations; version and actor checks"});
add(["store_get_brain_finance","store_list_workflow_runs","store_manage_workflow"],
  {domain:"ai_operations",access:"admin",audience:ADMIN,authority:"requireAdmin(ctx)",resource_scope:"authorized analytics and workflow controls; signed confirmation for workflow mutation"});
add(["validate_store_schema"], {domain:"developer",access:"staff",audience:STORE,authority:"verified caller role and product draft tool visibility; no target execution",resource_scope:"canonical merchant product-create contract only"});


add(["store_get_order_timeline"], {domain:"merchant",access:"staff",audience:STORE,authority:"requireStaff(ctx, STORE_ROLES)",resource_scope:"authorized order timeline"});
add(["store_get_payment_settings","store_get_payment_settings_history","store_manage_payment_configuration"], {domain:"merchant",access:"admin",audience:ADMIN,authority:"requireAdmin(ctx)",resource_scope:"masked payment configuration; signed confirmation for writes"});
add(["store_get_product_media_slots","store_product_media_slot","store_get_product_media_slot_receipt"], {domain:"merchant",access:"staff",audience:STORE,authority:"requireStaff(ctx, STORE_ROLES)",resource_scope:"actor-bound product slot preview, exact revision and durable receipt"});
add(["store_media_library_get","store_get_media_usage","store_get_media_lineage","store_preview_social_share"], {domain:"merchant",access:"admin",audience:ADMIN,authority:"requireAdmin(ctx)",resource_scope:"verified asset and bounded references"});
add(["store_reconcile_channel_prices"], {domain:"ai_operations",access:"admin",audience:ADMIN,authority:"requireAdmin(ctx)",resource_scope:"channel reconciliation read-only"});
add(["validate_component_schema","validate_theme","validate_theme_codeblocks","validate_workflow"],{domain:"developer",access:"admin",audience:ADMIN,authority:"verified caller role and owning tool visibility; no target execution",resource_scope:"canonical visual page, homepage and workflow validation only"});

add(["store_get_product_payment_rails","store_get_free_claim_summary"], {domain:"merchant",access:"staff",audience:STORE,authority:"requireStaff(ctx, STORE_ROLES)",resource_scope:"masked rail policy and aggregate verified free claims; no credentials or recipient identifiers"});

add(["store_bulk_product_payment_rails"], {domain:"merchant",access:"staff",audience:STORE,authority:"requireStaff(ctx, STORE_ROLES)",resource_scope:"bounded signed per-product payment rail confirmations; no credential access"});

add(["store_media_library_jobs","store_media_create_derivative","store_media_import_artwork"], {domain:"merchant",access:"admin",audience:ADMIN,authority:"requireAdmin(ctx)",resource_scope:"actor-owned jobs and verified public licensed artwork"});
add(["store_get_article_skills"], {domain:"ai_operations",access:"admin",audience:ADMIN,authority:"requireAdmin(ctx)",resource_scope:"bounded editorial review receipts and local skill registry"});
add(["store_list_integrations","store_get_integration_status","store_validate_integration"],
  {domain:"merchant",access:"staff",audience:STORE,authority:"requireStaff(ctx, STORE_ROLES); payment rail diagnostics admin/super_admin only",resource_scope:"role-filtered canonical feed and payment configuration; no secrets or provider mutation"});
add(["store_get_feature_flags","store_get_webhook_deliveries"],
  {domain:"merchant",access:"admin",audience:ADMIN,authority:"requireAdmin(ctx); narrow persisted record projection",resource_scope:"authorized feature flags or redacted inbound HitPay webhook receipts only"});
add(["list_store_capabilities","list_tools_by_domain","diagnose_tool_error","get_mcp_health"],
  {domain:"developer",access:"customer",audience:CUSTOMER,authority:"verified identity and canonical role-filtered discovery/health; error-code guidance only",resource_scope:"caller-visible registered metadata, current invocation and documented recovery"});

add(["store_list_email_campaigns","store_manage_email_campaign"], {domain:"ai_operations",access:"admin",audience:ADMIN,authority:"requireAdmin(ctx)",resource_scope:"consented campaign aggregates, actor-signed queue/cancel; never bypass provider policy"});

add(["store_get_recent_errors"],{domain:"merchant",access:"admin",audience:ADMIN,authority:"requireAdmin(ctx)",resource_scope:"bounded store error metadata with non-reflective redaction"});

add(["store_media_reference_backfill"],{domain:"merchant",access:"admin",audience:ADMIN,authority:"requireAdmin(ctx)",resource_scope:"bounded pinned reference sources; never deletes content"});

add(["store_get_brain_insights","store_get_wishlist_alert_health"],{domain:"ai_operations",access:"admin",audience:ADMIN,authority:"requireAdmin(ctx)",resource_scope:"aggregate source receipts and currency-separated operational evidence"});

add(["store_get_audit_log"],{domain:"merchant",access:"admin",audience:ADMIN,authority:"requireAdmin(ctx)",resource_scope:"bounded redacted persisted audit metadata"});
add(["store_get_release_status"],{domain:"merchant",access:"staff",audience:STORE,authority:"requireStaff(ctx, STORE_ROLES)",resource_scope:"executing handler build metadata only"});

add(["admin_get_free_product_reward","admin_resolve_free_product_reward_scope","admin_set_free_product_reward"],{domain:"merchant",access:"admin",audience:ADMIN,authority:"requireStaff(ctx, admin/super_admin); exact signed operation and database role/receipt fence",resource_scope:"private cost and frozen paid-product/collection scope; no assumed costs; no customer account read"});

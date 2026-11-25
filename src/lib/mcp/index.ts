import storeGetBrainInsightsTool from "./tools/store-get-brain-insights";
import storeGetWishlistAlertHealthTool from "./tools/store-get-wishlist-alert-health";
import backfillMediaReferenceTool from "./tools/store-media-reference-backfill";
import storeGetRecentErrorsTool from "./tools/store-get-recent-errors";
import listEmailCampaignsTool from "./tools/store-list-email-campaigns";
import manageEmailCampaignTool from "./tools/store-manage-email-campaign";
import storeGetArticleSkillsTool from "./tools/store-get-article-skills";
import listMediaJobsTool from "./tools/store-media-library-jobs";
import createMediaDerivativeTool from "./tools/store-media-create-derivative";
import importMediaArtworkTool from "./tools/store-media-import-artwork";
import getFeatureFlagsTool from "./tools/store-get-feature-flags";
import getWebhookDeliveriesTool from "./tools/store-get-webhook-deliveries";
import listIntegrationsTool from "./tools/store-list-integrations";
import integrationStatusTool from "./tools/store-get-integration-status";
import validateIntegrationTool from "./tools/store-validate-integration";
import listStoreCapabilitiesTool from "./tools/list-store-capabilities";
import listToolsByDomainTool from "./tools/list-tools-by-domain";
import diagnoseToolErrorTool from "./tools/diagnose-tool-error";
import getMcpHealthTool from "./tools/get-mcp-health";
import validateComponentSchemaTool from "./tools/validate-component-schema";
import validateThemeTool from "./tools/validate-theme";
import validateThemeCodeblocksTool from "./tools/validate-theme-codeblocks";
import validateWorkflowTool from "./tools/validate-workflow";
import validateStoreSchemaTool from "./tools/validate-store-schema";
import learnIlwirApiTool from "./tools/learn-ilwir-api";
import searchDocsChunksTool from "./tools/search-docs-chunks";
import fetchFullDocsTool from "./tools/fetch-full-docs";
import introspectStoreSchemaTool from "./tools/introspect-store-schema";
import getApiVersionTool from "./tools/get-api-version";
import getDeprecationsTool from "./tools/get-deprecations";
import getToolExamplesTool from "./tools/get-tool-examples";
import getToolHelpTool from "./tools/get-tool-help";
import validateToolPayloadTool from "./tools/validate-tool-payload";
import getMyPermissionsTool from "./tools/get-my-permissions";
import { auth, defineMcp } from "@lovable.dev/mcp-js";
import { wrapTools } from "./_telemetry";
import { composeOmniDomainModules } from "./domains/registry";
import { agent2CommerceModule } from "./domains/agent2-commerce";
import storeGetOrderTimelineTool from "./tools/store-get-order-timeline";
import storeGetProductPaymentRailsTool from "./tools/store-get-product-payment-rails";
import storeGetFreeClaimSummaryTool from "./tools/store-get-free-claim-summary";
import storeBulkProductPaymentRailsTool from "./tools/store-bulk-product-payment-rails";
import storeGetPaymentSettingsTool from "./tools/store-get-payment-settings";
import storeGetPaymentSettingsHistoryTool from "./tools/store-get-payment-settings-history";
import storeManagePaymentConfigurationTool from "./tools/store-manage-payment-configuration";
import getMediaLineageTool from "./tools/store-get-media-lineage";
import inspectStoreShareTool from "./tools/store-share-diagnostics";
import getMediaAssetTool from "./tools/store-media-library-get";
import getMediaUsageTool from "./tools/store-get-media-usage";
import storeReconcileChannelPricesTool from "./tools/store-reconcile-channel-prices";
import { visualPageDomainModule } from "./domains/agent3-visual-pages";
import { mediaLibraryDomainModule } from "./domains/agent3-media-library";
import { agent4GrowthModule } from "./domains/agent4-growth";
import listVisualPagesTool from "./tools/store-list-pages";
import getVisualPageTool from "./tools/store-get-page";
import visualPageSchemaTool from "./tools/store-list-section-types";
import mutateVisualPageTool from "./tools/store-visual-page-mutate";
import visualPageReceiptTool from "./tools/store-get-visual-page-receipt";
import listMediaLibraryTool from "./tools/store-media-library-list";
import createMediaUploadTool from "./tools/store-media-upload-create";
import mediaJobTool from "./tools/store-media-upload-job";
import editMediaLibraryTool from "./tools/store-media-library-edit";
import storeGetInventoryLevelsTool from "./tools/store-get-inventory-levels";
import storeListLowStockTool from "./tools/store-list-low-stock";
import storeGetBrainFinanceTool from "./tools/store-get-brain-finance";
import storeListWorkflowRunsTool from "./tools/store-list-workflow-runs";
import storeManageWorkflowTool from "./tools/store-manage-workflow";
import storeAdjustInventoryTool from "./tools/store-adjust-inventory";
import storeGetInventoryHistoryTool from "./tools/store-get-inventory-history";
import storePreviewTaxTool from "./tools/store-preview-tax";
import omniDiscoverCapabilitiesTool from "./tools/omni-discover-capabilities";
import omniGetWorkflowGuideTool from "./tools/omni-get-workflow-guide";
import omniGetErrorPlaybookTool from "./tools/omni-get-error-playbook";
import echoTool from "./tools/echo";
import storeRemoteHealthTool from "./tools/store-remote-health";
import storeRemoteProductReceiptsTool from "./tools/store-remote-product-receipts";
import storeRemoteImportFailuresTool from "./tools/store-remote-import-failures";
import storeCollectionDraftsTool from "./tools/store-collection-drafts";
import getMyProfileTool from "./tools/get-my-profile";
import listMyUpcomingSessionsTool from "./tools/list-my-upcoming-sessions";
import getMySessionDetailTool from "./tools/get-my-session-detail";
import listMyOrdersTool from "./tools/list-my-orders";
import getMyStoreRewardsOrBoostsTool from "./tools/get-my-store-rewards-or-boosts";
import getMyNotificationsSummaryTool from "./tools/get-my-notifications-summary";
import adminStoreOverviewTool from "./tools/admin-store-overview";
import storeOperationsHealthTool from "./tools/store-operations-health";
import storeManageKitPricesTool from "./tools/store-manage-kit-prices";
import storeManageShippingPolicyTool from "./tools/store-manage-shipping-policy";
import adminListProductsTool from "./tools/admin-list-products";
import adminGetProductDetailTool from "./tools/admin-get-product-detail";
import adminDiagnoseProductTool from "./tools/admin-diagnose-product";
import adminGetChannelFeedStatusTool from "./tools/admin-get-channel-feed-status";
import adminGetRecentStoreErrorsTool from "./tools/admin-get-recent-store-errors";
import ilwirGenerateProductPageDraftTool from "./tools/ilwir-generate-product-page-draft";
import ilwirGenerateVideoPromptTool from "./tools/ilwir-generate-video-prompt";
import ilwirGenerateCanvaBriefTool from "./tools/ilwir-generate-canva-brief";
import ilwirGenerateProductMediaPlanTool from "./tools/ilwir-generate-product-media-plan";
import importProductUrlAsDraftTool from "./tools/import-product-url-as-draft";
import storeImportMarketplaceProductTool from "./tools/store-import-marketplace-product";
import storeGetImportStatusTool from "./tools/store-get-import-status";
import storeRetryImportTool from "./tools/store-retry-import";

import attachProductMediaWithConfirmationTool from "./tools/attach-product-media-with-confirmation";
import storeCreateProductDraftTool from "./tools/store-create-product-draft";
import storeUpdateProductDraftTool from "./tools/store-update-product-draft";
import storeSetVariantsTool from "./tools/store-set-variants";
import storeAttachDigitalAssetTool from "./tools/store-attach-digital-asset";
import storePublishProductWithConfirmationTool from "./tools/store-publish-product-with-confirmation";
import listProductDraftsTool from "./tools/list-product-drafts";
import getProductDraftTool from "./tools/get-product-draft";
import saveProductDraftTool from "./tools/save-product-draft";
import restoreProductDraftTool from "./tools/restore-product-draft";
import publishProductPageTool from "./tools/publish-product-page";
import feedPreviewDiffTool from "./tools/feed-preview-diff";
import validateProductJsonLdTool from "./tools/validate-product-jsonld";
import listProductAuditEventsTool from "./tools/list-product-audit-events";
import exportProductAuditCsvTool from "./tools/export-product-audit-csv";
import adminSelectTool from "./tools/admin-select";
import adminInsertTool from "./tools/admin-insert";
import adminUpdateTool from "./tools/admin-update";
import adminDeleteTool from "./tools/admin-delete";
import adminListTablesTool from "./tools/admin-list-tables";
import draftEditProductFieldsTool from "./tools/draft-edit-product-fields";
import draftEditSessionTool from "./tools/draft-edit-session";
import draftEditStoreSectionTool from "./tools/draft-edit-store-section";
// Ask ILWIR â€” user-facing player assistant tools
import getMyProfileSummaryTool from "./tools/get-my-profile-summary";
import findSessionsTool from "./tools/find-sessions";
import getSessionBriefTool from "./tools/get-session-brief";
import joinSessionWithConfirmationTool from "./tools/join-session-with-confirmation";
import leaveSessionWithConfirmationTool from "./tools/leave-session-with-confirmation";
import listMySessionsTool from "./tools/list-my-sessions";
import getMatchDayChecklistTool from "./tools/get-match-day-checklist";
import getMyProgressTool from "./tools/get-my-progress";
import findCompetitionsTool from "./tools/find-competitions";
import findClubsTool from "./tools/find-clubs";
import getMyOrdersAndBoostsTool from "./tools/get-my-orders-and-boosts";
import getMyQrCheckInStatusTool from "./tools/get-my-qr-check-in-status";
import markNotificationsReadTool from "./tools/mark-notifications-read";
import updateMyProfileContactTool from "./tools/update-my-profile-contact";
import getMyAccountContactStatusTool from "./tools/get-my-account-contact-status";
import adminGetUserProfileSupportViewTool from "./tools/admin-get-user-profile-support-view";
import adminUpdateUserProfileSupportTool from "./tools/admin-update-user-profile-support";
import runAskActionTool from "./tools/run-ask-action";
import adminCheckSwHealthTool from "./tools/admin-check-sw-health";
import adminListNotificationCampaignsTool from "./tools/admin-list-notification-campaigns";
import adminSendPromoCampaignTool from "./tools/admin-send-promo-campaign";
import adminSeasonCloseReadinessTool from "./tools/admin-season-close-readiness";
import adminStandingsReviewTool from "./tools/admin-standings-review";
import adminCloseSeasonTool from "./tools/admin-close-season";
import adminStaffRecoveryTool from "./tools/admin-staff-recovery";
import competitionStaffActionTool from "./tools/competition-staff-action";
// Spec 016 FR-016-12 / FR-016-20 â€” host operations + safe live-store edits
import hostListMySessionsTool from "./tools/host-list-my-sessions";
import hostGetRosterTool from "./tools/host-get-roster";
import hostEditSessionTool from "./tools/host-edit-session";
import hostSetSplitHalvesTool from "./tools/host-set-split-halves";
import hostCancelSessionTool from "./tools/host-cancel-session";
import hostSetJoinLockTool from "./tools/host-set-join-lock";
import hostMessagePlayersTool from "./tools/host-message-players";
import hostGetCheckinCodeTool from "./tools/host-get-checkin-code";
import hostGetShareLinksTool from "./tools/host-get-share-links";
import storeUpdateLiveProductTool from "./tools/store-update-live-product";
import storeCreateProductFromJsonTool from "./tools/store-create-product-from-json";
import storeSetProductActiveTool from "./tools/store-set-product-active";
// 021 G2 â€” confirmed safe delete (T039). Registered here so the tool is reachable, not only present on disk.
import storeDeleteProductTool from "./tools/store-delete-product";
// 021 T043 â€” signed upload grant (preview metadata only; grant on confirm, audited first).
import storeCreateDigitalUploadTool from "./tools/store-create-digital-upload";
import storeUploadDigitalAssetInlineTool from "./tools/store-upload-digital-asset-inline";
// 021 T044 â€” link or unlink a package on product variants (owner decision 2026-10-19).
import storeManageProductPackagesTool from "./tools/store-manage-product-packages";
// Spec 017 FR-017-20..31 â€” guided session creation, payment console, marketing, media
import hostSearchVenueTool from "./tools/host-search-venue";
import hostUploadPaymentQrTool from "./tools/host-upload-payment-qr";
import hostCreateSessionTool from "./tools/host-create-session";
import hostSetPaymentQrTool from "./tools/host-set-payment-qr";
import hostListPaymentsTool from "./tools/host-list-payments";
import hostDecidePaymentTool from "./tools/host-decide-payment";
import storeManagePromoCodeTool from "./tools/store-manage-promo-code";
import storeManageProductMediaTool from "./tools/store-manage-product-media";
import hostSessionOptionsTool from "./tools/host-session-options";
import hostSeatMyselfTool from "./tools/host-seat-myself";
import storeManageMarketingTool from "./tools/store-manage-marketing";
import adminUserContactDirectoryTool from "./tools/admin-user-contact-directory";
import adminUserActivityTimelineTool from "./tools/admin-user-activity-timeline";
import adminLivePulseTool from "./tools/admin-live-pulse";
import adminCreateAdvancedProductTool from "./tools/admin-create-advanced-product";
import adminAttachProductVideoTool from "./tools/admin-attach-product-video";
import adminGeneratePillarCopyTool from "./tools/admin-generate-pillar-copy";
import adminBroadcastProductLaunchTool from "./tools/admin-broadcast-product-launch";
import adminGetStoreAnalyticsTool from "./tools/admin-get-store-analytics";
import adminSetProductPaymentRailsTool from "./tools/admin-set-product-payment-rails";
import adminGetFreeProductRewardTool from "./tools/admin-get-free-product-reward";
import adminSetFreeProductRewardTool from "./tools/admin-set-free-product-reward";
import adminResolveFreeProductRewardScopeTool from "./tools/admin-resolve-free-product-reward-scope";
import storeAddOrderNoteTool from "./tools/store-add-order-note";
import adminSetStoreDuitnowQrTool from "./tools/admin-set-store-duitnow-qr";
import adminRecentSignupsTool from "./tools/admin-recent-signups";
import adminErrorsTool from "./tools/admin-errors";
// 2026-10-08 full control: host roster/session lifecycle + Shopify-style orders
import hostRemovePlayerTool from "./tools/host-remove-player";
import hostDeleteSessionTool from "./tools/host-delete-session";
import hostMarkRefundTool from "./tools/host-mark-refund";
import storeListOrdersTool from "./tools/store-list-orders";
import storeGetOrderTool from "./tools/store-get-order";
import storeUpdateOrderStatusTool from "./tools/store-update-order-status";
import storeRefundOrderTool from "./tools/store-refund-order";
import storeSalesReportTool from "./tools/store-sales-report";
import storeBulkUpdateProductsTool from "./tools/store-bulk-update-products";
// Spec 019 T208 â€” article lifecycle tools (staff only, audited)
import storeListArticlesTool from "./tools/store-list-articles";
import storeGetArticleTool from "./tools/store-get-article";
import storeUpdateArticleTool from "./tools/store-update-article";
import storeSetArticleStatusTool from "./tools/store-set-article-status";
import storeRerunPublishEffectsTool from "./tools/store-rerun-publish-effects";
// Spec 022 T054-T066 â€” full staff & admin MCP control plane + T147 review/article social tools
import adminSessionsTool from "./tools/admin-sessions";
import adminSessionActionTool from "./tools/admin-session-action";
import staffFlexMatchActionTool from "./tools/staff-flex-match-action";
import staffCloseFlexSeasonTool from "./tools/staff-close-flex-season";
import staffSeasonPlayoffSizeTool from "./tools/staff-season-playoff-size";
import staffManageLeagueLifecycleTool from "./tools/staff-manage-league-lifecycle";
import staffTeamLeagueActionTool from "./tools/staff-team-league-action";
import staffClubActionTool from "./tools/staff-club-action";
import storeCreateArticleTool from "./tools/store-create-article";
import storeDeleteArticleTool from "./tools/store-delete-article";
import adminQaDataCleanupTool from "./tools/admin-qa-data-cleanup";
import seoRouteAuditTool from "./tools/seo-route-audit";
import siteAdsenseReadinessTool from "./tools/site-adsense-readiness";
import adminMembershipActionTool from "./tools/admin-membership-action";
import adminCampaignActionTool from "./tools/admin-campaign-action";
import adminFeatureFlagsTool from "./tools/admin-feature-flags";
import adminUserActionTool from "./tools/admin-user-action";
import adminPaymentsActionTool from "./tools/admin-payments-action";
import adminPaymentsHealthTool from "./tools/admin-payments-health";
import adminSecurityFindingsTool from "./tools/admin-security-findings";
import getSessionReviewsTool from "./tools/get-session-reviews";
import hostRequestReviewsTool from "./tools/host-request-reviews";
import adminReviewsModerateTool from "./tools/admin-reviews-moderate";
import shareArticleTool from "./tools/share-article";
import adminArticleCommentsModerateTool from "./tools/admin-article-comments-moderate";
import getSessionReviewLinkTool from "./tools/get-session-review-link";
// Spec 023 FR-024 â€” session story article status (read) and staff regeneration (preview -> confirm)
import getSessionArticleTool from "./tools/get-session-article";
import adminRegenerateSessionArticleTool from "./tools/admin-regenerate-session-article";
import adminArticleAgentStatusTool from "./tools/admin-article-agent-status";
import adminArticleAgentPlanTool from "./tools/admin-article-agent-plan";
import adminArticleEditorialOverviewTool from "./tools/admin-article-editorial-overview";
import adminArticleGenerateHeroTool from "./tools/admin-article-generate-hero";
// 023 T18 (FR-017): lineup and payment-by-name tools.
import hostGetLineupTool from "./tools/host-get-lineup";
import hostSetLineupTool from "./tools/host-set-lineup";
import hostMovePlayerTool from "./tools/host-move-player";
import hostSetWhatsappGroupTool from "./tools/host-set-whatsapp-group";
import hostFindPaymentTool from "./tools/host-find-payment";
import hostGetPaymentReceiptTool from "./tools/host-get-payment-receipt";
import getSessionLineupTool from "./tools/get-session-lineup";
import pickMyLineupSpotTool from "./tools/pick-my-lineup-spot";

// OAuth issuer must match Supabase's actual JWT `iss`, never a hosting proxy.
// The SDK's manifest extractor evaluates this module without deployment env, so
// keep a public nonsecret fallback for extraction only; runtime CI verifies
// the generated manifest references the actual project rather than fallback.
const projectRef = import.meta.env.VITE_SUPABASE_PROJECT_ID ?? "project-ref-unset";
const oauthIssuer = `https://${projectRef}.supabase.co/auth/v1`;
// Independent of redirects, Host headers, previews and Lovable deployment URLs.
// MCP clients must bind refresh and re-authorization to ONE stable resource.
const canonicalMcpResource = "https://ilwirsports.app/mcp";

/**
 * Spec 017 FR-017-28 â€” the playbook every connected assistant (ChatGPT,
 * Gemini, Claude) receives. It decides which tool to use for which intent and
 * how to talk to hosts and players: guided, choice-based, never guessing.
 */
const ILWIR_MCP_INSTRUCTIONS = [
  "You are the ILWIR SPORTS assistant (Malaysia, Muslim-values sports community). Every tool acts as the signed-in user; the app's rules and permissions always apply. Be warm, short and premium; times are Malaysia time (MYT).",
  "CREATE A SESSION: use host_create_session ONLY (never admin_insert â€” generic writes to sessions are blocked). Walk the host through the app's 5 steps â€” 1 Basics (title, sport, date, start/end time, location), 2 Format (total players, are you playing, free or paid + price), 3 Sport (format e.g. 5v5, match style), 4 Community (men / women / mixed, level, visibility), 5 Review. Call host_create_session with what the host already said; it returns the missing questions WITH their choices â€” ask them, offer the choices (host_session_options lists them), and never pick an answer yourself.",
  "LOCATION: search the place with host_search_venue (and your own web search if useful), show the top results with their map links and ask 'Is this the location?'. Only after a clear yes pass venue_confirmed=true with that result's name/address/lat/lng.",
  "PAID SESSIONS: a fee needs a verified payment QR. Ask for a clear screenshot and call host_upload_payment_qr with its HTTPS image_url OR raw image_base64, not a guessed hosting URL. Malaysian EMVCo DuitNow / recognized payment links are decoded from the pixels; unsupported personal-wallet QR must not be falsely approved. Read back the verified merchant name so the host can confirm it is their account, then pass payment_qr_url. A rejected QR is a payment-rail mismatch, not a failed image upload.",
  "HOST LINEUP: If host_plays=true and a football/futsal lineup is enabled, ALWAYS ask which team (host_team_index) and which position (host_slot_key; GK/CB/ST/SUB from the actual formation). Being on the roster is not being seated in the lineup. The create preview includes those answers and the confirmation binds them. For an existing session, host_get_lineup then host_seat_myself (supports optional team_index and slot) or pick_my_lineup_spot (preview/confirm); in the app, Manage Session â†’ Format â†’ Your team & position. Never choose a default spot or retry create after a partial success.",
  "CONFIRM: show the summary from host_create_session as a neat card and ask 'Shall I create it?'. Only on yes, call again with the same answers + confirm_token. Only describe a new session as share-ready if status is created and host_position is saved when required. Otherwise return the repair action without creating a duplicate.",
  "HOSTS: roster â†’ host_get_roster (shows whether the host is on the roster; if they play but aren't, offer host_seat_myself). Check-in code â†’ host_get_checkin_code. Edit â†’ host_edit_session. Football/Futsal Pay as You Play package mode and prices â†’ host_set_split_halves (preview then confirm, release-gated; admin availability may hide it; never alter joined playersâ€™ fee snapshots). Fee/QR â†’ host_set_payment_qr. Payments â†’ host_list_payments / host_decide_payment. Cancel â†’ host_cancel_session. Lock joins â†’ host_set_join_lock. Message players â†’ host_message_players. Share links â†’ host_get_share_links. Remove a player â†’ host_remove_player (paid player: ask whether a refund is owed). Refund owed to a player â†’ host_mark_refund (records it; never moves money). Delete â†’ host_delete_session only for a never-used future session; otherwise cancel with host_cancel_session. LINEUP (football/futsal): host_get_lineup to view the pitch; host_set_lineup for teams, formation and names (preview then confirm); host_move_player to place a player by exact name or user_id (preview then confirm; ambiguous names: ask which). WHATSAPP GROUP â†’ host_set_whatsapp_group (preview then confirm). PAYMENT BY NAME â†’ host_find_payment; receipt image â†’ host_get_payment_receipt (10-minute link, host or admin only).",
  "PLAYERS: find_sessions to discover, join_session_with_confirmation ONLY when the user wants to join (preview first, then confirm). After joining give the session link: their own rotating check-in QR + backup code appear there 30 minutes before kickoff; paid sessions need the receipt approved first. LINEUP: get_session_lineup shows the pitch; pick_my_lineup_spot takes a free spot after you have joined (preview then confirm).",
  "STORE (staff): products â†’ store_create_product_from_json / import_product_url_as_draft (drafts), admin_create_advanced_product (preview -> confirm_token; physical/digital/free, tier restrictions, and digital downloads), admin_attach_product_video (preview -> confirm_token; 16:9/9:16/1:1), admin_generate_pillar_copy (read-only draft from supplied details with owner review; requires_owner_approval), admin_broadcast_product_launch (preview -> confirm_token; only push is queued; email/in-app/WhatsApp are returned as not queued; canonical audiences and preference/quiet-hour filters), admin_get_store_analytics (live SQL analytics, gross/net GMV with confirmed refund reconciliation, AOV, UPT, deltas, funnel; errors on unknown refunds), store_update_live_product (precise edits), store_manage_product_media (photos: add/remove/reorder/alt/primary), publish via store_publish_product_with_confirmation, unpublish via store_set_product_active; payment rails â†’ admin_set_product_payment_rails (preview -> confirm_token; HitPay/WhatsApp/DuitNow toggles; Boost XP power_up locked to HitPay only; paid active product requires >= 1 rail); store DuitNow QR â†’ admin_set_store_duitnow_qr (preview -> confirm_token; verifies EMVCo Malaysia standard with jsQR, extracts merchant name, stores to manual-payments bucket with audit); promo codes â†’ store_manage_promo_code; banners / bundles / buy-more-save-more / marketing overview â†’ store_manage_marketing (live only after the owner confirms); bulk price/tags/publish â†’ store_bulk_update_products. ORDERS: store_list_orders / store_get_order; fulfil (pack, ship + tracking, deliver, cancel) â†’ store_update_order_status; refunds â†’ store_refund_order (read the amount back, confirm first; UNVERIFIED means not confirmed); sales â†’ store_sales_report (paid orders only). ARTICLES: store_list_articles / store_get_article to review, store_create_article to create a draft or schedule (requires readiness >= 60), store_update_article to edit (any edit locks the copy with metadata.auto=false so the pipeline never overwrites it), store_set_article_status to draft/publish/schedule (readiness >= 60 required), store_delete_article to archive with confirmation, store_rerun_publish_effects to retry SEO + article + launch for a published product, share_article to get OG share links. Never invent prices, stock, reviews, sales or claims.",
  "STAFF & ADMIN CONTROL PLANE (destructive and money tools use preview -> confirm_token; reason (>= 8 chars) is required where the tool states it):SESSIONS â†’ admin_sessions (list/search), admin_session_action (cancel with refund/notification preview). COMPETITIONS â†’ staff_flex_match_action (resolve_dispute, void_match, force_confirm), staff_close_flex_season (preview then confirm_token; override_disputes=true with a reason closes over disputed results only), admin_close_season (the same two steps for team leagues), staff_team_league_action (generate_fixtures, approve_registration, reject_registration, enter_result, reopen_sheet), competition_staff_action (void fixtures, auto-confirm stale sheets, notify captains, message one/all current season players, report a current player, or withdraw eligible Flex/team entries; player/team removal requires a reason and, for verified paid entries, an explicit refund_owed answer that is recorded only in audit and never moves money. Team withdrawal is blocked until scheduled/played fixtures are resolved; pending team registration uses reject_registration. Every write uses preview, confirm_token and audit.), staff_manage_league_lifecycle (preview then confirm_token for Team/Flex league or season creation through the shared create paths, safe field edits, registration open/close, reasoned season reopen, hide, archive and guarded league delete; only delete when no settled payment, pending checkout, live entrant, scheduled fixture, open Flex match or played history would be stranded; a blocked delete explains why and offers Archive). CLUBS â†’ staff_club_action (feature, suspend, listing_kind). REVIEWS & COMMENTS â†’ get_session_reviews (public), host_request_reviews (host nudge), admin_reviews_moderate, admin_article_comments_moderate. GROWTH, SEO & QA â†’ seo_route_audit (allow-listed https://ilwirsports.app/* only), site_adsense_readiness, admin_qa_data_cleanup (dry-run batch -> confirm_token soft-archive, never hard-delete). ADMIN OPS â†’ admin_live_pulse, admin_recent_signups, admin_user_activity_timeline, admin_errors, admin_membership_action (view/grant/revoke/reset_test), admin_campaign_action, admin_feature_flags, admin_user_action (suspend/unsuspend/classify; grant_role/revoke_role require super_admin + two confirmations), admin_payments_action, admin_payments_health (secret names only, never values), admin_security_findings. LEAGUES (staff) PLAYBOOK: create a league or season only with the preview and then the confirm step of staff_manage_league_lifecycle, which reuses the same audited create engine as the admin create paths. A season closes only through the preview and then confirm step of admin_close_season or staff_close_flex_season, never in one call. Disputed results block the close: resolve each with staff_flex_match_action (resolve_dispute), or close over them with override_disputes=true and a reason of 8 or more characters, which is audited before the close runs. Unplayed matches, unsigned results, unpaid teams, a season with no matches and a date that has not passed always block the close. The playoff size is the season's qualifier rule (top 8 unless set): staff_set_season_playoff_size sets it (preview, then confirm; a reason of 8 or more characters; refused once the season is closed), and every close preview reports playoff_top_n.",
  "LEAGUE RESCHEDULE (staff): staff_flex_match_action(action=reschedule_match) previews the exact ISO time and requires the matching confirm_token. It records a proposal through rescheduleFlexMatch; the match does not move until a participant submits the same time. Staff cannot agree on a participant's proposal.",
  "PROMO CAMPAIGNS: admin_send_promo_campaign (preview -> confirm_token -> audit); include an 8+ character reason, review the exact audience/timing/copy preview, then confirm only with the returned token. Use category=promos policy; delivery honors opted-out categories, minimal mode, and user-local quiet hours.",
  "ADMIN SINGLE-USER PUSH: admin_campaign_action(action=send_user_message) targets one verified profile only, uses category=messages, rejects PII-bearing copy, and sends through the normal opt-out/quiet-hours dispatcher. Preview the exact target and copy, then confirm with confirm_token; no email is sent by this action.",
  "ADMINS: to contact members (e.g. WhatsApp) use admin_user_contact_directory â€” full numbers + wa.me links, admin-only and audited; always state the purpose. Members missing a number: has_phone=false.",
  "SESSION STORY: get_session_article returns a session's story article status (pending, live_noindex with reason, live_indexed, private_draft, none) and its public URL for the host, a player or staff. Staff regenerate one session story with admin_regenerate_session_article (preview -> confirm_token; locked prose is refused).",
  "AUTONOMOUS ARTICLE AGENT: Admins can ask what the AI publisher planned, published, blocked or last ran. Call admin_article_editorial_overview first to learn the actual ILWIR Journal categories (Session stories / Store & kits / Guides & tips), source-backed article counts, hero states, GSC snapshot and precise available MCP lifecycle controls. Call admin_article_agent_status (read-only) to report real ledger receipts, planning memory, weekly report receipts, published articles and GSC snapshot freshness; use admin_article_agent_plan only for an authenticated admin to queue a verified public product as editorial priority, not to bypass the publish gate; never claim the scheduler is active unless an actual run receipt or cron verification exists. An authenticated article manager can use store_create_article / store_update_article / store_set_article_status to create, edit, publish and unpublish while respecting readiness, authorship protection and preview/confirm. To generate an article hero from any connected MCP client, call admin_article_generate_hero(action=status) first, then action=generate for its cost-aware preview and return its single-use confirm_token only after owner approval; it generates one low/medium quality image for a draft/scheduled article without changing body or publishing. Google Analytics requires a separately authenticated connector. Google indexing cannot be guaranteed. No tool may bypass automatic source/quality gates.",
  "OMNICOMMERCE DISCOVERY: omni_discover_capabilities provides role-scoped source-registered tool guidance and pagination; omni_get_workflow_guide gives safe product, media, page, pricing, publishing, OAuth and buyer workflows; omni_get_error_playbook explains recoverable error codes. Never treat source discovery as permission or deployed evidence; inspect actual tools/list schemas and use each protected handler. Buyer UCP is separate from merchant /mcp.",
  "TIMEOUTS: a [timeout] result means the response deadline passed; the operation may still finish. Check its status before retrying a write.",
  "SAFETY: never expose phone numbers to non-admins, nor emails, payment or worship data. A host alone never marks attendance. If a tool refuses, explain the reason in plain words and offer the next step.",
].join("\n\n");

// Register explicit domain contracts before wrapping the canonical tool array.
composeOmniDomainModules([agent2CommerceModule, visualPageDomainModule, mediaLibraryDomainModule, agent4GrowthModule]);

export default defineMcp({
  name: "ilwir-mcp",
  title: "ILWIR Sports",
  version: "0.1.5",
  instructions: ILWIR_MCP_INSTRUCTIONS,
  auth: auth.oauth.issuer({
    issuer: oauthIssuer,
    resource: canonicalMcpResource,
    acceptedAudiences: ["authenticated", canonicalMcpResource],
    // The official Supabase JWKS endpoint responds with ES256 signing keys.
    // Pinning it skips a live issuer-discovery dependency in token verification
    // while still fetching fresh signing keys on rotation. Never bypass JWKS.
    jwksUri: `${oauthIssuer}/.well-known/jwks.json`,
    // OAuth grant tokens carry client_id; reject copied web session JWTs.
    requireOAuthClientClaim: true,
  }),
  tools: wrapTools([
    echoTool,
    listStoreCapabilitiesTool,
    listToolsByDomainTool,
    diagnoseToolErrorTool,
    getMcpHealthTool,
    storeRemoteHealthTool,
    storeRemoteProductReceiptsTool,
    storeRemoteImportFailuresTool,
    storeCollectionDraftsTool,
    getMyProfileTool,
    listMyUpcomingSessionsTool,
    getMySessionDetailTool,
    listMyOrdersTool,
    getMyStoreRewardsOrBoostsTool,
    getMyNotificationsSummaryTool,
    adminStoreOverviewTool,
    storeOperationsHealthTool,
    storeManageKitPricesTool,
    storeManageShippingPolicyTool,
    adminListProductsTool,
    adminGetProductDetailTool,
    adminDiagnoseProductTool,
    adminGetChannelFeedStatusTool,
    listIntegrationsTool,
    integrationStatusTool,
    validateIntegrationTool,
    getFeatureFlagsTool,
    getWebhookDeliveriesTool,
    adminGetRecentStoreErrorsTool,
    ilwirGenerateProductPageDraftTool,
    ilwirGenerateVideoPromptTool,
    ilwirGenerateCanvaBriefTool,
    ilwirGenerateProductMediaPlanTool,
    importProductUrlAsDraftTool,
    storeImportMarketplaceProductTool,
    storeGetImportStatusTool,
    storeRetryImportTool,

    attachProductMediaWithConfirmationTool,
    storeCreateProductDraftTool,
    storeUpdateProductDraftTool,
    storeSetVariantsTool,
    storeAttachDigitalAssetTool,
    storePublishProductWithConfirmationTool,
    listProductDraftsTool,
    getProductDraftTool,
    saveProductDraftTool,
    restoreProductDraftTool,
    publishProductPageTool,
    feedPreviewDiffTool,
    validateProductJsonLdTool,
    listProductAuditEventsTool,
    exportProductAuditCsvTool,
    adminListTablesTool,
    adminSelectTool,
    adminInsertTool,
    adminUpdateTool,
    adminDeleteTool,
    draftEditProductFieldsTool,
    draftEditSessionTool,
    draftEditStoreSectionTool,
    getMyProfileSummaryTool,
    findSessionsTool,
    getSessionBriefTool,
    joinSessionWithConfirmationTool,
    leaveSessionWithConfirmationTool,
    listMySessionsTool,
    getMatchDayChecklistTool,
    getMyProgressTool,
    findCompetitionsTool,
    findClubsTool,
    getMyOrdersAndBoostsTool,
    getMyQrCheckInStatusTool,
    markNotificationsReadTool,
    updateMyProfileContactTool,
    getMyAccountContactStatusTool,
    adminGetUserProfileSupportViewTool,
    adminUpdateUserProfileSupportTool,
    runAskActionTool,
    adminCheckSwHealthTool,
    adminListNotificationCampaignsTool,
    adminSendPromoCampaignTool,
    adminSeasonCloseReadinessTool,
    adminStandingsReviewTool,
    adminCloseSeasonTool,
    adminStaffRecoveryTool,
    competitionStaffActionTool,
    hostListMySessionsTool,
    hostGetRosterTool,
    hostEditSessionTool,
    hostSetSplitHalvesTool,
    hostCancelSessionTool,
    hostSetJoinLockTool,
    hostMessagePlayersTool,
    hostGetCheckinCodeTool,
    hostGetShareLinksTool,
    storeUpdateLiveProductTool,
    storeCreateProductFromJsonTool,
    storeSetProductActiveTool,
    storeDeleteProductTool,
    storeCreateDigitalUploadTool,
    storeUploadDigitalAssetInlineTool,
    storeManageProductPackagesTool,
    hostSearchVenueTool,
    hostUploadPaymentQrTool,
    hostCreateSessionTool,
    hostSetPaymentQrTool,
    hostListPaymentsTool,
    hostDecidePaymentTool,
    storeManagePromoCodeTool,
    storeManageProductMediaTool,
    hostSessionOptionsTool,
    hostSeatMyselfTool,
    storeManageMarketingTool,
    adminUserContactDirectoryTool,
    adminUserActivityTimelineTool,
    adminLivePulseTool,
    adminCreateAdvancedProductTool,
    adminAttachProductVideoTool,
    adminGeneratePillarCopyTool,
    adminBroadcastProductLaunchTool,
    adminGetStoreAnalyticsTool,
    adminSetProductPaymentRailsTool,
    adminGetFreeProductRewardTool,
    adminSetFreeProductRewardTool,
    adminResolveFreeProductRewardScopeTool,
    storeAddOrderNoteTool,
    adminSetStoreDuitnowQrTool,
    adminRecentSignupsTool,
    adminErrorsTool,
    hostRemovePlayerTool,
    hostDeleteSessionTool,
    hostMarkRefundTool,
    storeListOrdersTool,
    storeGetOrderTool,
    storeUpdateOrderStatusTool,
    storeRefundOrderTool,
    storeSalesReportTool,
    storeBulkUpdateProductsTool,
    storeListArticlesTool,
    storeGetArticleTool,
    storeUpdateArticleTool,
    storeSetArticleStatusTool,
    storeRerunPublishEffectsTool,
    adminSessionsTool,
    adminSessionActionTool,
    staffFlexMatchActionTool,
    staffCloseFlexSeasonTool,
    staffSeasonPlayoffSizeTool,
    staffManageLeagueLifecycleTool,
    staffTeamLeagueActionTool,
    staffClubActionTool,
    storeCreateArticleTool,
    storeDeleteArticleTool,
    adminQaDataCleanupTool,
    seoRouteAuditTool,
    siteAdsenseReadinessTool,
    adminMembershipActionTool,
    adminCampaignActionTool,
    adminFeatureFlagsTool,
    adminUserActionTool,
    adminPaymentsActionTool,
    adminPaymentsHealthTool,
    adminSecurityFindingsTool,
    getSessionReviewsTool,
    hostRequestReviewsTool,
    adminReviewsModerateTool,
    shareArticleTool,
    adminArticleCommentsModerateTool,
    getSessionReviewLinkTool,
    getSessionArticleTool,
    adminRegenerateSessionArticleTool,
    adminArticleAgentStatusTool,
    adminArticleAgentPlanTool,
    adminArticleEditorialOverviewTool,
    adminArticleGenerateHeroTool,
    hostGetLineupTool,
    hostSetLineupTool,
    hostMovePlayerTool,
    hostSetWhatsappGroupTool,
    hostFindPaymentTool,
    hostGetPaymentReceiptTool,
    getSessionLineupTool,
    pickMyLineupSpotTool,
    listVisualPagesTool,
    getVisualPageTool,
    visualPageSchemaTool,
    mutateVisualPageTool,
    visualPageReceiptTool,
    listMediaLibraryTool,
    storeGetRecentErrorsTool,
    storeGetBrainInsightsTool,
    storeGetWishlistAlertHealthTool,
    listEmailCampaignsTool,
    manageEmailCampaignTool,
    storeGetArticleSkillsTool,
    listMediaJobsTool,
    createMediaDerivativeTool,
    importMediaArtworkTool,
    createMediaUploadTool,
    mediaJobTool,
    editMediaLibraryTool,
    storeGetInventoryLevelsTool,
    storeListLowStockTool,
    storeGetBrainFinanceTool,
    storeListWorkflowRunsTool,
    storeManageWorkflowTool,
    storeGetOrderTimelineTool,
    storeGetProductPaymentRailsTool,
    storeGetFreeClaimSummaryTool,
    storeBulkProductPaymentRailsTool,
    storeGetPaymentSettingsTool,
    storeGetPaymentSettingsHistoryTool,
    storeManagePaymentConfigurationTool,
    backfillMediaReferenceTool,
    getMediaLineageTool,
    inspectStoreShareTool,
    getMediaAssetTool,
    getMediaUsageTool,
    storeReconcileChannelPricesTool,
    storeAdjustInventoryTool,
    storeGetInventoryHistoryTool,
    storePreviewTaxTool,
    learnIlwirApiTool,
    searchDocsChunksTool,
    fetchFullDocsTool,
    introspectStoreSchemaTool,
    getApiVersionTool,
    getDeprecationsTool,
    getToolExamplesTool,
    getToolHelpTool,
    validateToolPayloadTool,
    validateStoreSchemaTool,
    validateComponentSchemaTool,
    validateThemeTool,
    validateThemeCodeblocksTool,
    validateWorkflowTool,
    getMyPermissionsTool,
    omniDiscoverCapabilitiesTool,
    omniGetWorkflowGuideTool,
    omniGetErrorPlaybookTool,
  ]),
});


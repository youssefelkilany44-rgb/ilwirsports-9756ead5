import { auth, defineMcp } from "@lovable.dev/mcp-js";
import { wrapTools } from "./_telemetry";
import echoTool from "./tools/echo";
import getMyProfileTool from "./tools/get-my-profile";
import listMyUpcomingSessionsTool from "./tools/list-my-upcoming-sessions";
import getMySessionDetailTool from "./tools/get-my-session-detail";
import listMyOrdersTool from "./tools/list-my-orders";
import getMyStoreRewardsOrBoostsTool from "./tools/get-my-store-rewards-or-boosts";
import getMyNotificationsSummaryTool from "./tools/get-my-notifications-summary";
import adminStoreOverviewTool from "./tools/admin-store-overview";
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
import publishProductWithConfirmationTool from "./tools/publish-product-with-confirmation";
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
// Ask ILWIR — user-facing player assistant tools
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
// Spec 016 FR-016-12 / FR-016-20 — host operations + safe live-store edits
import hostListMySessionsTool from "./tools/host-list-my-sessions";
import hostGetRosterTool from "./tools/host-get-roster";
import hostEditSessionTool from "./tools/host-edit-session";
import hostCancelSessionTool from "./tools/host-cancel-session";
import hostSetJoinLockTool from "./tools/host-set-join-lock";
import hostMessagePlayersTool from "./tools/host-message-players";
import hostGetCheckinCodeTool from "./tools/host-get-checkin-code";
import hostGetShareLinksTool from "./tools/host-get-share-links";
import storeUpdateLiveProductTool from "./tools/store-update-live-product";
import storeCreateProductFromJsonTool from "./tools/store-create-product-from-json";
import storeSetProductActiveTool from "./tools/store-set-product-active";
// Spec 017 FR-017-20..31 — guided session creation, payment console, marketing, media
import hostSearchVenueTool from "./tools/host-search-venue";
import hostUploadPaymentQrTool from "./tools/host-upload-payment-qr";
import hostCreateSessionTool from "./tools/host-create-session";
import hostSetPaymentQrTool from "./tools/host-set-payment-qr";
import hostListPaymentsTool from "./tools/host-list-payments";
import hostDecidePaymentTool from "./tools/host-decide-payment";
import storeManagePromoCodeTool from "./tools/store-manage-promo-code";
import storeManageProductMediaTool from "./tools/store-manage-product-media";

// Use the direct Supabase issuer, not the .lovable.cloud proxy — mcp-js rejects
// a proxy issuer under RFC 8414. VITE_SUPABASE_PROJECT_ID is inlined by Vite at
// build time; the fallback keeps the issuer well-formed during the throwaway
// manifest-extract eval where the literal may be absent.
const projectRef = import.meta.env.VITE_SUPABASE_PROJECT_ID ?? "project-ref-unset";

export default defineMcp({
  name: "ilwir-mcp",
  title: "ILWIR Sports",
  version: "0.1.0",
  instructions:
    "Tools for the ILWIR Sports platform. Every tool acts as the signed-in ILWIR user; RLS enforces per-user access. Use `echo` to verify connectivity, `get_my_profile` for the user's profile, and `list_my_upcoming_sessions` for their upcoming sports sessions.",
  auth: auth.oauth.issuer({
    issuer: `https://${projectRef}.supabase.co/auth/v1`,
    acceptedAudiences: "authenticated",
  }),
  tools: wrapTools([
    echoTool,
    getMyProfileTool,
    listMyUpcomingSessionsTool,
    getMySessionDetailTool,
    listMyOrdersTool,
    getMyStoreRewardsOrBoostsTool,
    getMyNotificationsSummaryTool,
    adminStoreOverviewTool,
    adminListProductsTool,
    adminGetProductDetailTool,
    adminDiagnoseProductTool,
    adminGetChannelFeedStatusTool,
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
    publishProductWithConfirmationTool,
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
    hostCancelSessionTool,
    hostSetJoinLockTool,
    hostMessagePlayersTool,
    hostGetCheckinCodeTool,
    hostGetShareLinksTool,
    storeUpdateLiveProductTool,
    storeCreateProductFromJsonTool,
    storeSetProductActiveTool,
    hostSearchVenueTool,
    hostUploadPaymentQrTool,
    hostCreateSessionTool,
    hostSetPaymentQrTool,
    hostListPaymentsTool,
    hostDecidePaymentTool,
    storeManagePromoCodeTool,
    storeManageProductMediaTool,
  ]),
});


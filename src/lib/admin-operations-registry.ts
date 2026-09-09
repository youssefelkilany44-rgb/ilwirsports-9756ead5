/**
 * ILWIR Admin Operations Registry — SLICE A backbone.
 *
 * Single canonical source of truth for every /admin surface: pattern,
 * classification, evidence status, guide status, batch assignment, and
 * resolver metadata used by breadcrumbs, coverage scanner and future
 * AdminSurfaceGuide rollouts.
 *
 * Rules (see slice-A brief):
 *  - No invented sources, freshness models or roles. Unproven items MUST
 *    carry sourceStatus="needs_live_proof" or classification
 *    "blocked_missing_source".
 *  - No duplicate registries. Extend THIS file only.
 *  - No generic guide filler. `guideStatus` starts as "not_started" for
 *    everything that hasn't been audited into a full guide yet.
 */

export type Classification =
  | "primary_operational"
  | "contextual_child"
  | "diagnostic"
  | "redirect"
  | "auth_only"
  | "setup_only"
  | "retired"
  | "blocked_missing_source";

export type SourceCategory =
  | "account_truth"
  | "browser_telemetry"
  | "provider_reported"
  | "manually_entered"
  | "derived"
  | "diagnostic"
  | "external_configuration"
  | "unverified";

export type FreshnessModel =
  | "realtime"
  | "polling"
  | "scheduled"
  | "provider_refresh"
  | "manual"
  | "static"
  | "unknown";

export type ActionTrace = "traced" | "verified" | "read_only" | "unverified" | "blocked";
export type GuideStatus = "not_started" | "compact_only" | "full_guide" | "intentionally_excluded";
export type EvidenceStatus = "verified" | "source_read_only" | "needs_live_proof" | "blocked";
export type Batch = 1 | 2 | 3 | 4 | 5 | "excluded" | "host_operations";

/**
 * Registry scope — extends the same registry/resolver/guide/coverage system
 * to host-side session operations under `sessions_.$sessionId.*`.
 * Host entries do NOT appear in the /admin sidebar and are counted
 * separately by the coverage scanner.
 */
export type Scope = "admin" | "host_operator";

/**
 * Host-side classification (only meaningful when scope === "host_operator").
 * Kept distinct from admin `Classification` so admin totals stay unchanged.
 */
export type HostClassification =
  | "host_primary"
  | "host_contextual"
  | "participant_shared"
  | "read_only"
  | "unavailable";

export type Visibility = {
  sidebar: boolean;
  contextual: boolean;
  hidden: boolean;
  diagnostic: boolean;
  redirect: boolean;
  authOnly: boolean;
};

export interface AdminRouteEntry {
  id: string;
  /** Which operating-system slice this entry belongs to. Defaults to "admin". */
  scope: Scope;
  /** TanStack pattern, e.g. "/admin/leagues/$leagueId". */
  routePattern: string;
  /** Where breadcrumbs/redirects should resolve to (usually === routePattern). */
  canonicalRoute: string;
  parentRoute: string | null;
  /** Search-param tab key when the route houses multiple sub-tabs. */
  searchParamTab?: string;
  title: string;
  category: string;
  classification: Classification;
  /** Host-scope classification (present only when scope === "host_operator"). */
  hostClassification?: HostClassification;
  visibility: Visibility;
  allowedRoles: string[];
  founderPurpose: string;
  sourceCategory: SourceCategory;
  exactInputSources: string[];
  outputs: string[];
  actions: string[];
  actionTrace: ActionTrace;
  auditDestination: string | null;
  freshnessModel: FreshnessModel;
  emptyMeaning: string;
  warningMeaning: string;
  failureMeaning: string;
  firstFounderAction: string;
  safeNextDrilldown: string | null;
  dangerousActions: string[];
  rollbackOrRecovery: string;
  privacyBoundary: string;
  accountEligibilityRule?: string;
  guideStatus: GuideStatus;
  evidenceStatus: EvidenceStatus;
  batch: Batch;
  notes?: string;
}

// ---------------------------------------------------------------------------
// Default entry factory — keeps unproven fields honest.
// ---------------------------------------------------------------------------
function entry(
  partial: Partial<AdminRouteEntry> &
    Pick<AdminRouteEntry, "id" | "routePattern" | "title" | "category" | "classification">,
): AdminRouteEntry {
  const p = partial.routePattern;
  const defaultVisibility: Visibility = {
    sidebar: false,
    contextual: false,
    hidden: false,
    diagnostic: partial.classification === "diagnostic",
    redirect: partial.classification === "redirect",
    authOnly: partial.classification === "auth_only",
  };
  const { visibility: overrideVisibility, ...rest } = partial;
  return {
    scope: "admin",
    canonicalRoute: p,
    parentRoute: p === "/admin" ? null : "/admin",

    allowedRoles: ["admin"],
    founderPurpose: "Unverified purpose — awaiting audit.",
    sourceCategory: "unverified",
    exactInputSources: [],
    outputs: [],
    actions: [],
    actionTrace: "unverified",
    auditDestination: null,
    freshnessModel: "unknown",
    emptyMeaning: "Unverified.",
    warningMeaning: "Unverified.",
    failureMeaning: "Unverified.",
    firstFounderAction: "Audit this surface and populate the registry entry.",
    safeNextDrilldown: null,
    dangerousActions: [],
    rollbackOrRecovery: "Unverified.",
    privacyBoundary: "Admin-only.",
    guideStatus: "not_started",
    evidenceStatus: "needs_live_proof",
    batch: 5,
    ...rest,
    visibility: { ...defaultVisibility, ...(overrideVisibility ?? {}) },
  };
}

// ---------------------------------------------------------------------------
// Known nav surfaces — used by coverage scanner for cross-checks.
// Sourced by grep against src/routes/admin.tsx (sidebar) and
// src/routes/admin.index.tsx (Mission Control quick actions) 2026-06.
// ---------------------------------------------------------------------------
export const ADMIN_SIDEBAR_PATHS: readonly string[] = [
  "/admin",
  "/admin/analytics",
  "/admin/announcements",
  "/admin/article-clusters",
  "/admin/articles",
  "/admin/audit-log",
  "/admin/auth-email-diagnostics",
  "/admin/auth-emails",
  "/admin/authorization-outcomes",
  "/admin/branding",
  "/admin/competitions-queue",
  "/admin/debug",
  "/admin/diagnostics",
  "/admin/dm-security",
  "/admin/email-domains",
  "/admin/email-health",
  "/admin/entity-backfill",
  "/admin/errors",
  "/admin/features",
  "/admin/forgot-password",
  "/admin/funnel",
  "/admin/import-audit",
  "/admin/import-verify",
  "/admin/installs",
  "/admin/invite-analytics",
  "/admin/invite-tokens",
  "/admin/leagues",
  "/admin/login",
  "/admin/memberships",
  "/admin/mvp",
  "/admin/notifications",
  "/admin/notifications/campaigns",
  "/admin/notifications/deep-link-tester",
  "/admin/notifications/monitoring",
  "/admin/onboarding-diagnostics",
  "/admin/orders",
  "/admin/organizers",
  "/admin/payments",
  "/admin/payments-health",
  "/admin/perf",
  "/admin/permission-denied-analytics",
  "/admin/permissions-test",
  "/admin/personal-motivation-errors",
  "/admin/play-page-audit",
  "/admin/pwa",
  "/admin/qr",
  "/admin/reports",
  "/admin/reset-password",
  "/admin/roles",
  "/admin/sandbox-checklist",
  "/admin/seo-audit",
  "/admin/seo-dispatch",
  "/admin/seo-findings",
  "/admin/seo-hub-qa",
  "/admin/seo-insights",
  "/admin/seo-scan",
  "/admin/shipping",
  "/admin/splash",
  "/admin/sponsors",
  "/admin/store",
  "/admin/store/analytics",
  "/admin/store/audit",
  "/admin/store/collections",
  "/admin/store/homepage",
  "/admin/store/preview",
  "/admin/store/products",
  "/admin/store/versions",
  "/admin/support",
  "/admin/users",
  "/admin/venue-coverage",
  "/admin/venue-coverage-reports",
  "/admin/venue-signals",
  "/admin/venues",
  "/admin/webhook-logs",
  "/admin/xp-audit",
];

export const ADMIN_QUICK_ACTION_PATHS: readonly string[] = [
  "/admin/users",
  "/admin/orders",
  "/admin/payments",
  "/admin/memberships",
  "/admin/organizers",
  "/admin/competitions-queue",
  "/admin/leagues",
  "/admin/notifications/campaigns",
  "/admin/announcements",
  "/admin/audit-log", // canonical — legacy /admin/audit removed 2026-07 (Slice A2)
];

// ---------------------------------------------------------------------------
// REGISTRY — one entry per reachable admin surface.
// ---------------------------------------------------------------------------
// Per-sheet operator copy for the Player Command Center sheets (T020 / FR-006).
// Each sentence is grounded in that sheet's own source list in the PCC factory
// below. No sentence may repeat across sheets — admin-guide-clauses.test.ts
// fails on any shared empty-meaning or next-action text.
const PCC_SHEET_COPY: Record<string, { empty: string; next: string }> = {
  "pcc-overview": {
    empty: "No profile row came back for this player, so there is no identity or account state to show.",
    next: "Check the identity and account state here against the Directory row before any action.",
  },
  "pcc-activity": {
    empty: "No auth, session, payment or support event in the stored window — NOT proof the player was inactive.",
    next: "Open the newest support or payment event and confirm a matching record exists before acting on it.",
  },
  "pcc-sessions": {
    empty: "No session_participants or club_members rows for this player — the stored data shows no session or club activity.",
    next: "Confirm the latest session_participants row before changing any attendance state.",
  },
  "pcc-payments": {
    empty: "No payments or orders rows for this player — this is not a claim that the player never paid.",
    next: "Reconcile the newest payments row against its order before any refund decision.",
  },
  "pcc-errors": {
    empty: "No rows for this user in the current window — NOT proof the player never hit an error.",
    next: "Open the newest grouped client error and check whether it recurs for this user.",
  },
  "pcc-safety": {
    empty: "No reports and no user_suspensions rows for this player. Nothing has been filed; no risk score is implied.",
    next: "Read the open report and the suspension history before suspending anyone.",
  },
  "pcc-roles": {
    empty: "No user_roles rows beyond the default — the player holds no admin or moderator role.",
    next: "Confirm current role set before granting anything new.",
  },
};

export const ADMIN_OPERATIONS_REGISTRY: AdminRouteEntry[] = [
  // ---- Batch 1: Core Founder Operations ------------------------------------
  entry({
    id: "mission-control",
    routePattern: "/admin",
    title: "Mission Control",
    category: "Command",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    founderPurpose: "Landing screen for admin quick actions and health cards.",
    sourceCategory: "derived",
    exactInputSources: ["src/routes/admin.index.tsx quick-action list"],
    outputs: ["Quick-action tiles", "Mission cards"],
    actions: [
      "Navigate to Users/Orders/Payments/Memberships/Organizers/Competitions/Leagues/Campaigns/Announcements/Audit",
    ],
    actionTrace: "read_only",
    freshnessModel: "static",
    emptyMeaning: "N/A — static landing.",
    warningMeaning: "Quick action route missing → coverage scanner flags it.",
    failureMeaning: "Layout crash blocks all admin nav.",
    firstFounderAction: "Pick a quick action tile.",
    safeNextDrilldown: "/admin/analytics",
    rollbackOrRecovery: "Revert admin.index.tsx.",
    privacyBoundary: "Admin-only via admin.tsx guard.",
    guideStatus: "full_guide",

    evidenceStatus: "verified",
    batch: 1,
  }),
  entry({
    id: "analytics",
    routePattern: "/admin/analytics",
    title: "Onboarding & Account Analytics",
    category: "Analytics",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    founderPurpose:
      "Authoritative onboarding & account truth using onboarding-manifest v6.2026-06.",
    sourceCategory: "account_truth",
    exactInputSources: [
      "profiles",
      "getAdminAccountsTruth (admin-truth.functions.ts)",
      "onboarding-manifest.ts",
    ],
    outputs: ["Accounts truth cards", "Onboarding step manifest"],
    actions: ["Filter internal-test toggle"],
    actionTrace: "read_only",
    auditDestination: "admin_audit_log (surface_view)",
    freshnessModel: "polling",
    emptyMeaning: "Zero eligible real accounts.",
    warningMeaning: "Legacy profiles with onboarded=true and onboarded_at=NULL.",
    failureMeaning: "Server function unreachable → cards show error.",
    firstFounderAction: "Read Accounts truth strip.",
    safeNextDrilldown: "/admin/funnel",
    rollbackOrRecovery: "Revert admin.analytics.tsx.",
    privacyBoundary: "Aggregate only; excludes account_kind != 'real'.",
    accountEligibilityRule: "account_kind='real' predicate enforced server-side.",
    guideStatus: "full_guide",

    evidenceStatus: "verified",
    batch: 1,
  }),
  entry({
    id: "funnel",
    routePattern: "/admin/funnel",
    title: "Session Join Funnel",
    category: "Analytics",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    founderPurpose: "Real session join funnel truth — free vs paid, payment sub-states.",
    sourceCategory: "account_truth",
    exactInputSources: ["session_participants.status", "sessions", "getAdminJoinFunnelTruth"],
    outputs: ["Funnel counts by stage", "Free/Paid split"],
    actions: [],
    actionTrace: "read_only",
    freshnessModel: "polling",
    emptyMeaning: "No qualifying sessions in window.",
    warningMeaning: "High payment-pending share signals HitPay/webhook drift.",
    failureMeaning: "RPC error blocks the page.",
    firstFounderAction: "Compare Free vs Paid drop-off.",
    safeNextDrilldown: "/admin/payments-health",
    rollbackOrRecovery: "Revert admin-truth.functions.ts.",
    privacyBoundary: "Aggregate only.",
    guideStatus: "compact_only",
    evidenceStatus: "verified",
    batch: 1,
  }),
  entry({
    id: "users",
    routePattern: "/admin/users",
    title: "Player Command Center",
    category: "Players",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    searchParamTab: "tab",
    founderPurpose:
      "Manage real player accounts, support, safety, activity and growth from one protected admin workspace. Parent screen for tabs: Directory / Live / Growth Atlas / Insights, and the Player Command Sheet.",
    sourceCategory: "account_truth",
    exactInputSources: [
      "profiles",
      "user_roles",
      "account_classifications",
      "admin-player-command.functions.ts",
      "admin-users.functions.ts",
    ],
    outputs: ["Directory rows", "Live event stream", "City aggregates", "PlayerCommandSheet"],
    actions: [
      "Open support thread (SDEF)",
      "Assign/remove role",
      "Suspend/unsuspend",
      "Jump to Errors",
    ],
    actionTrace: "traced",
    auditDestination: "admin_audit_log",
    freshnessModel: "polling",
    emptyMeaning:
      "No profiles match the current filter — this is a filter result, not proof there are zero real players.",
    warningMeaning:
      "Orphan profile (missing auth user), needs_classification account, or integrity banner triggered.",
    failureMeaning: "listAdminUsers / getAdminUserDetail RPC failure blocks directory or sheet.",
    firstFounderAction:
      "Pick a tab: Directory to search, Live to watch operational events, Growth Atlas for cities, Insights for aggregates.",
    safeNextDrilldown: "/admin/support",
    dangerousActions: ["Role grant", "Suspension"],
    rollbackOrRecovery:
      "user_roles / user_suspensions rows are reversible; audit log records actor.",
    privacyBoundary:
      "Owner PII (phone/payout) only via get_my_* SDEF RPCs; admin sees masked fields. Internal / test / needs_classification accounts excluded from real-player counts.",
    accountEligibilityRule:
      "Real-player = account_kind='real' AND non-orphan; internal/test/needs_classification are excluded from real-player metrics.",
    guideStatus: "full_guide",
    evidenceStatus: "verified",
    batch: 1,
  }),
  // ---- Player Command Center contextual tabs (URL search-param) -----------
  entry({
    id: "users-directory",
    routePattern: "/admin/users?tab=directory",
    parentRoute: "/admin/users",
    title: "PCC · Directory",
    category: "Players",
    classification: "contextual_child",
    visibility: {
      sidebar: false,
      contextual: true,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    founderPurpose:
      "Search, filter and classify real player accounts. Open a row to launch the Player Command Sheet.",
    sourceCategory: "account_truth",
    exactInputSources: ["listAdminUsers", "profiles", "account_classifications"],
    outputs: ["Filterable player rows", "Classification chips", "Profile integrity flags"],
    actions: [
      "Search by handle/email/city",
      "Filter by classification",
      "Open Player Command Sheet",
      "Classify account (real/internal/test)",
    ],
    actionTrace: "traced",
    auditDestination: "admin_audit_log (classify_account)",
    freshnessModel: "polling",
    emptyMeaning:
      "No profiles match the current filter — internal/test/orphan rows are excluded from real-player counts.",
    warningMeaning:
      "Rows marked needs_classification or flagged as orphan profiles (missing auth user).",
    failureMeaning: "listAdminUsers RPC failure blocks the directory table.",
    firstFounderAction: "Search a real player by handle or email, then open the sheet.",
    safeNextDrilldown: "/admin/users",
    dangerousActions: ["Reclassify account"],
    rollbackOrRecovery:
      "Reclassification is reversible via re-classify. account_classifications is audit-logged.",
    privacyBoundary:
      "Admin-only. Owner PII (phone/payout) only via get_my_* SDEF RPCs; masked fields shown here.",
    accountEligibilityRule:
      "Real-player = account_kind='real' AND non-orphan; internal/test/needs_classification excluded from real-player metrics.",
    guideStatus: "full_guide",
    evidenceStatus: "verified",
    batch: 1,
  }),
  entry({
    id: "users-insights",
    routePattern: "/admin/users?tab=insights",
    parentRoute: "/admin/users",
    title: "PCC · Insights",
    category: "Players",
    classification: "contextual_child",
    visibility: {
      sidebar: false,
      contextual: true,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    founderPurpose: "Aggregate insights across real player accounts (UsersAnalytics component).",
    sourceCategory: "account_truth",
    exactInputSources: ["UsersAnalytics component", "profiles", "account_classifications"],
    outputs: ["Aggregate charts and counts (real-player scope only)"],
    actions: [],
    actionTrace: "read_only",
    freshnessModel: "polling",
    emptyMeaning: "No qualifying real-player data in current window.",
    warningMeaning: "Signal drift — inspect Directory to confirm classification is current.",
    failureMeaning: "UsersAnalytics query error blocks charts.",
    firstFounderAction: "Confirm real-player counts align with Directory.",
    safeNextDrilldown: "/admin/analytics",
    rollbackOrRecovery: "Read-only.",
    privacyBoundary: "Aggregate only; excludes account_kind != 'real'.",
    accountEligibilityRule: "account_kind='real' predicate enforced.",
    guideStatus: "full_guide",
    evidenceStatus: "verified",
    batch: 1,
  }),
  // ---- Player Command Sheet contextual sub-tabs (resolved by entryId) -----
  ...(
    [
      [
        "pcc-overview",
        "Overview",
        "Player identity, counts and account state. Next best admin action only when a real source (support unread, suspension, orphan) exists.",
        ["profiles", "getAdminUserDetail", "getAdminUserExtras"],
      ],
      [
        "pcc-activity",
        "Activity",
        "Source-backed operational timeline only (auth, sessions, payments, support events). No fabricated combined stream.",
        ["getAdminUserExtras", "session_participants", "payment_audit_logs", "support_messages"],
      ],
      [
        "pcc-sessions",
        "Sessions & Clubs",
        "Session participation, attendance and clubs. No XP-as-attendance claim; no no-show claim unless an actual attendance source records it.",
        ["session_participants", "sessions", "club_members"],
      ],
      [
        "pcc-payments",
        "Payments & Orders",
        "Role-protected financial summary. Card/bank/raw provider data is never surfaced here.",
        ["payments", "orders", "getAdminUserExtras"],
      ],
      [
        "pcc-support",
        "Support",
        "support_threads / support_messages for this player only. A staff-created empty shell is NOT a player request and never notifies the player until a real message is sent.",
        ["support_threads", "support_messages", "open_or_reuse_support_thread"],
      ],
      [
        "pcc-errors",
        "Errors",
        "Grouped client_errors + safe sanitized occurrence context filtered to this user. 'No rows' is NOT proof the player never hit an error.",
        ["client_errors", "client_error_occurrences"],
      ],
      [
        "pcc-safety",
        "Safety",
        "Reports and suspensions filtered to this player. No fabricated risk scoring.",
        ["reports", "user_suspensions"],
      ],
      [
        "pcc-roles",
        "Roles",
        "Actual user_roles for this player. Grants/revocations require server authorization and are written to admin_audit_log.",
        ["user_roles", "grantAdminByEmail", "revokeAdminRole"],
      ],
      [
        "pcc-lifecycle",
        "Account Lifecycle",
        "Real account state: active / suspended / deletion-requested (30-day grace) / orphaned profile. Reads existing lifecycle sources only — no new deletion system, no hard-delete controls, no direct auth-user delete path.",
        [
          "profiles_private.deletion_requested_at",
          "user_suspensions",
          "account_classifications",
          "get_profile_integrity_report",
          "cancelAccountDeletion",
        ],
      ],
    ] as const
  ).map(([id, tab, purpose, sources]) =>
    entry({
      id,
      routePattern: `/admin/users?sheet=${id.replace("pcc-", "")}`,
      canonicalRoute: `/admin/users?sheet=${id.replace("pcc-", "")}`,
      parentRoute: "/admin/users",
      title: `PCC Sheet · ${tab}`,
      category: "Players",
      classification: "contextual_child",
      visibility: {
        sidebar: false,
        contextual: true,
        hidden: false,
        diagnostic: false,
        redirect: false,
        authOnly: false,
      },
      founderPurpose: purpose,
      sourceCategory: "account_truth",
      exactInputSources: [...sources],
      outputs: [`${tab} panel content`],
      actions:
        id === "pcc-support"
          ? ["Open or reuse thread (SDEF)"]
          : id === "pcc-safety"
            ? ["Suspend / unsuspend"]
            : id === "pcc-roles"
              ? ["Grant role by email", "Revoke role"]
              : id === "pcc-lifecycle"
                ? ["Review deletion request (read-only)", "Open account-lifecycle workflow"]
                : [],
      actionTrace:
        id === "pcc-roles" || id === "pcc-safety" || id === "pcc-support"
          ? "traced"
          : id === "pcc-lifecycle"
            ? "read_only"
            : "read_only",
      auditDestination:
        id === "pcc-roles"
          ? "admin_audit_log (role_grant / role_revoke)"
          : id === "pcc-safety"
            ? "admin_audit_log (user_suspension)"
            : id === "pcc-support"
              ? "admin_audit_log (support_thread_open / support_thread_reuse)"
              : id === "pcc-lifecycle"
                ? "admin_audit_log (account_lifecycle_view) — read-only panel; deletion is user-initiated"
                : null,
      freshnessModel: "polling",
      emptyMeaning:
        id === "pcc-errors"
          ? "No rows for this user in the current window — NOT proof the player never hit an error."
          : id === "pcc-support"
            ? "No support threads for this player yet — a staff-created empty shell would not notify them."
            : id === "pcc-lifecycle"
              ? "Account is active — no suspension, no deletion request, no orphan condition detected."
              : (PCC_SHEET_COPY[id]?.empty ?? "No source data for this player in scope."),
      warningMeaning:
        id === "pcc-safety"
          ? "Open report or active suspension against this player."
          : id === "pcc-support"
            ? "admin_unread_count > 0 on any thread."
            : id === "pcc-lifecycle"
              ? "Deletion requested (30-day grace), active suspension, or orphaned profile row (no auth identity)."
              : "None recorded.",
      failureMeaning: "Detail RPC error blocks this panel.",
      firstFounderAction:
        id === "pcc-support"
          ? "Reply to the oldest unanswered player message."
          : id === "pcc-roles"
            ? "Confirm current role set before granting anything new."
            : id === "pcc-lifecycle"
              ? "Confirm state honestly; never introduce a casual delete path from this panel."
              : (PCC_SHEET_COPY[id]?.next ?? "Read-only inspection."),
      safeNextDrilldown: null,
      dangerousActions:
        id === "pcc-roles"
          ? ["Grant admin/moderator"]
          : id === "pcc-safety"
            ? ["Suspend account"]
            : [],
      rollbackOrRecovery:
        id === "pcc-roles"
          ? "Role changes are reversible; audited."
          : id === "pcc-safety"
            ? "Suspensions can be lifted; audited."
            : id === "pcc-lifecycle"
              ? "Deletion is a self-serve 30-day grace window — user cancels by signing in, or staff can clear deletion_requested_at via the existing account-lifecycle workflow. No hard-delete here."
              : "Read-only; no rollback needed.",
      privacyBoundary:
        id === "pcc-payments"
          ? "Admin-only. Never surface card/bank/raw provider data."
          : id === "pcc-support"
            ? "Support messages are private player↔staff content — never surface bodies in generic dashboards."
            : id === "pcc-lifecycle"
              ? "Admin-only. Shows internal state markers only (timestamps, flags). No PII beyond what Directory already exposes; no legal/consent bodies; no auth-provider identifiers."
              : "Admin-only. Owner PII only via SDEF RPCs.",
      accountEligibilityRule:
        "Sheet resolves for any profile row selected in Directory; classification is shown but does not block the sheet.",
      guideStatus: "full_guide",
      evidenceStatus: "verified",
      batch: 1,
      notes:
        "URL is not user-addressable; sheet tab is resolved by entryId from PlayerCommandSheet.",
    }),
  ),
  entry({
    id: "support",
    routePattern: "/admin/support",
    title: "Support Threads",
    category: "Support",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    founderPurpose:
      "Manage real player support conversations using ILWIR's support thread and message system.",
    sourceCategory: "account_truth",
    exactInputSources: ["support_threads", "support_messages"],
    outputs: [
      "Thread inbox (last_message_at, admin_unread_count, status)",
      "Message pane via SupportChat",
    ],
    actions: [
      "Open or reuse thread (open_or_reuse_support_thread SDEF)",
      "Reply as staff",
      "Mark resolved where supported",
    ],
    actionTrace: "traced",
    auditDestination: "admin_audit_log (support_thread_open / support_thread_reuse)",
    freshnessModel: "realtime",
    emptyMeaning:
      "No support threads exist yet — distinct from 'no player has an issue'. A staff-created empty shell does not notify the player until a real message is sent.",
    warningMeaning: "Threads with admin_unread_count > 0 or last player message unanswered.",
    failureMeaning: "Realtime channel dropped or support_threads read denied — reload to recover.",
    firstFounderAction: "Open the oldest thread with admin_unread_count > 0.",
    safeNextDrilldown: null,
    rollbackOrRecovery:
      "support_messages are append-only; sender identity is trigger-enforced. Empty staff shells can be closed without sending.",
    privacyBoundary:
      "Support messages are private player↔staff content. Never surface message bodies in generic dashboards or summaries.",
    guideStatus: "full_guide",
    evidenceStatus: "verified",
    batch: 1,
  }),
  entry({
    id: "errors",
    routePattern: "/admin/errors",
    title: "Client Error Forensics",
    category: "Reliability",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    founderPurpose:
      "Investigate grouped client issues and safe individual occurrences affecting players.",
    sourceCategory: "browser_telemetry",
    exactInputSources: [
      "client_errors (grouped)",
      "client_error_occurrences",
      "client_error_ingest_drops",
      "client_error_prune_runs",
      "verify_error_pipeline RPC",
    ],
    outputs: [
      "Grouped error list",
      "Per-occurrence timeline",
      "Sanitized route/device context",
      "Pipeline health panel",
    ],
    actions: ["Jump to affected user", "Run pipeline verification (RPC)"],
    actionTrace: "traced",
    auditDestination:
      "admin_audit_log (pipeline verification only — normal ingest is intentionally not audited to avoid audit spam)",
    freshnessModel: "polling",
    emptyMeaning:
      "No persisted issues matching the current filter — this is diagnostic evidence only, NOT proof that no player ever hit an error.",
    warningMeaning:
      "Elevated ingest drops (client_error_ingest_drops) or rising per-route occurrence rate.",
    failureMeaning: "Retention/prune job stalled (client_error_prune_runs) or ingest RPC failing.",
    firstFounderAction:
      "Sort by most recent occurrence, then inspect top group's route + affected users.",
    safeNextDrilldown: "/admin/users",
    rollbackOrRecovery: "Per-occurrence rows prune via scheduled job; grouped aggregates persist.",
    privacyBoundary:
      "Occurrence context is sanitized on ingest: no tokens, cookies, raw form values, raw request bodies, or private messages are stored or displayed. This is diagnostics, not account truth.",
    guideStatus: "full_guide",
    evidenceStatus: "verified",
    batch: 1,
  }),
  entry({
    id: "security-findings",
    routePattern: "/admin/security-findings",
    title: "Security Register",
    category: "Security",
    classification: "primary_operational",
    visibility: {
      sidebar: false,
      contextual: true,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    founderPurpose:
      "A manually maintained register of recorded security findings and follow-up actions. This is NOT an automated scanner, vulnerability report, or proof that the app is secure.",
    sourceCategory: "manually_entered",
    exactInputSources: [
      "admin_security_findings",
      "admin_linter_warnings",
      "admin_security_scan_meta",
    ],
    outputs: [
      "Recorded findings list (severity, status)",
      "Linter warning entries",
      "Last manual scan meta",
    ],
    actions: ["Add finding", "Update severity/status", "Mark resolved", "Delete finding"],
    actionTrace: "traced",
    auditDestination:
      "admin_audit_log (security_finding_add / security_finding_update / security_finding_delete)",
    freshnessModel: "manual",
    emptyMeaning:
      "No findings have been recorded. This is NOT proof that the application has no vulnerabilities.",
    warningMeaning:
      "One or more open Critical/High/Medium findings exist in admin_security_findings.",
    failureMeaning: "Register unreachable — admin_security_findings read blocked.",
    firstFounderAction:
      "Review the highest-severity unresolved finding; if none recorded, request a real external scan or pen-test.",
    safeNextDrilldown: null,
    rollbackOrRecovery:
      "Findings are append-first; delete/update actions are audited and reversible via new entries.",
    privacyBoundary:
      "Admin-only. Do not paste exploit payloads, secrets, vulnerable endpoint credentials, or sensitive evidence into public summaries.",
    guideStatus: "full_guide",
    evidenceStatus: "verified",
    batch: 1,
  }),
  entry({
    id: "audit-log",
    routePattern: "/admin/audit-log",
    title: "Admin Audit Log",
    category: "Security",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    founderPurpose:
      "Immutable admin action log — every privileged mutation with actor, target, and before/after.",
    sourceCategory: "account_truth",
    exactInputSources: ["admin_audit_log"],
    outputs: ["Action rows (actor, action, target_table, target_id, before, after)"],
    actions: [],
    actionTrace: "read_only",
    auditDestination: null,
    freshnessModel: "polling",
    emptyMeaning: "No recent admin actions match filters.",
    warningMeaning: "Unexpected volume of role_grant or suspension actions.",
    failureMeaning: "Audit insert trigger failed or listAdminAuditLog server function denied.",
    firstFounderAction: "Filter by actor to trace a specific admin's mutations.",
    safeNextDrilldown: null,
    rollbackOrRecovery: "Append-only.",
    privacyBoundary: "Admin-only.",
    guideStatus: "full_guide",
    evidenceStatus: "verified",
    batch: 1,
  }),
  entry({
    id: "audit-legacy",
    routePattern: "/admin/audit",
    title: "Legacy Audit (redirects)",
    category: "Security",
    classification: "redirect",
    canonicalRoute: "/admin/audit-log",
    founderPurpose: "Legacy alias — hard-redirects to /admin/audit-log via beforeLoad.",
    guideStatus: "intentionally_excluded",
    evidenceStatus: "verified",
    batch: 1,
    notes:
      "Route file only defines a redirect; no page component. Do not target from sidebar or quick actions.",
  }),
  entry({
    id: "diagnostics",
    routePattern: "/admin/diagnostics",
    title: "Diagnostics",
    category: "Reliability",
    classification: "diagnostic",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: true,
      redirect: false,
      authOnly: false,
    },
    founderPurpose:
      "Aggregate operational diagnostics for the signed-in admin session. This is NOT a business dashboard.",
    sourceCategory: "diagnostic",
    exactInputSources: [
      "adminDiagnostics server function (auth, RLS, role grants, edge function probes)",
    ],
    outputs: [
      "Session context",
      "RLS probe result",
      "Role grant probe result",
      "Edge function probe result",
    ],
    actions: ["Run diagnostics (manual)", "Re-run individual probe"],
    actionTrace: "read_only",
    auditDestination: null,
    freshnessModel: "manual",
    emptyMeaning:
      "No probe result yet — this is NOT automatically healthy; it means nothing has been probed in this session.",
    warningMeaning:
      "A probe returned a non-success response or missing configuration where a real probe attempted a check.",
    failureMeaning:
      "Probe request errored or timed out — inspect the raw payload; a failure here usually indicates config or migration drift, not a UI bug.",
    firstFounderAction:
      "Run diagnostics, then inspect any failing probe payload before drilling into other admin tabs.",
    safeNextDrilldown: "/admin/roles",
    rollbackOrRecovery: "Read-only diagnostic; re-run after fixing config.",
    privacyBoundary:
      "Admin-only. Payloads may include email and role IDs — do not paste into public channels.",
    guideStatus: "full_guide",
    evidenceStatus: "needs_live_proof",
    batch: 1,
    notes:
      "Freshness is manual/on-demand. Do not label results 'healthy' without a real successful probe timestamp on screen.",
  }),

  // ---- Batch 2: Sessions, Venues, Competitions -----------------------------
  // NOTE (Batch 2A): /admin/qr is a payment-QR asset surface (DuitNow image +
  // branded jersey/event QR generator). It is NOT attendance truth, NOT a
  // session check-in log, and NOT a rotating auth token. Attendance/scan truth
  // for flex matches lives in flex_match_scan_audit (Flex Dispute detail) and
  // session_participants (attendance audit surfaces, not in Batch 2A scope).
  entry({
    id: "qr",
    routePattern: "/admin/qr",
    title: "DuitNow QR & Branded QR",
    category: "Payments",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    founderPurpose:
      "Manage the DuitNow payment QR image shown on manual-payment checkout, and generate branded jersey/event/club/invite/store marketing QRs. This surface does NOT record attendance and does NOT rotate any auth/session token.",
    sourceCategory: "manually_entered",
    exactInputSources: [
      "Storage: admin/duitnow-qr.png via getDuitnowQrUrl / getDuitnowQrUploadUrl (admin.functions.ts)",
      "Client-generated branded QR (QR_VARIANTS in admin.qr.tsx) — static marketing URLs",
    ],
    outputs: [
      "Current DuitNow QR preview",
      "Signed upload URL",
      "Downloadable branded QR variants (jersey/event/club/invite/store)",
    ],
    actions: [
      "Upload/replace DuitNow QR image",
      "Refresh preview",
      "Generate/download branded QR variants (client-side)",
    ],
    actionTrace: "traced",
    auditDestination:
      "Storage object replace (admin bucket). Branded-QR generation is client-only, no audit row.",
    freshnessModel: "manual",
    emptyMeaning:
      "No DuitNow QR uploaded yet — the manual-payment checkout will show 'No QR uploaded'. This is a payment-configuration gap, not an attendance state.",
    warningMeaning:
      "Upload failure (413/415/permission) — the previous QR remains active. Never claim scans/attendance from this surface.",
    failureMeaning:
      "Signed-URL fetch or storage PUT rejected. Payment page keeps prior QR; investigate storage bucket policy.",
    firstFounderAction:
      "Confirm the current preview matches the intended DuitNow merchant, then upload a replacement only if it is stale.",
    safeNextDrilldown: "/admin/payments-health",
    dangerousActions: [
      "Uploading the wrong merchant QR routes real customer payments to a wrong account until replaced.",
    ],
    rollbackOrRecovery:
      "Re-upload the previous QR image (keep an offline copy of the current QR before replacing).",
    privacyBoundary:
      "Admin-only route. The generated branded QRs contain public marketing URLs only.",
    guideStatus: "full_guide",
    evidenceStatus: "verified",
    batch: 2,
    notes:
      "Do not present this as attendance / scan / trust infrastructure. Rotation, scan attempts and attendance confirmation are separate systems (flex_match_scan_audit, session_participants).",
  }),
  entry({
    id: "venues",
    routePattern: "/admin/venues",
    title: "Venues",
    category: "Venues",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    founderPurpose:
      "Curate the venue directory used by real sessions, clubs and competitions: search venues, filter by Featured/Verified state, flip Featured/Verified flags, and trigger an on-demand refresh of the discovery signals cache. This is NOT where venues are created — creation happens from the host session flow and community submissions.",
    sourceCategory: "account_truth",
    exactInputSources: [
      "venues (listAdminVenuesFn → SELECT id,name,slug,city,country,ecosystem,featured,verified,is_active,source,popularity_score)",
      "venue_signals (SELECT trending_score,popular_score,favorites_count,sessions_count,sessions_30d,updated_at joined by venue_id)",
    ],
    outputs: [
      "Filtered venue list (all/featured/verified/unverified) with per-row signal counters",
      "Toggle Featured/Verified flags one venue at a time",
      "Trigger refresh_venue_signals RPC (rebuilds venue_signals rollup)",
    ],
    actions: [
      "setVenueAdminFlagsFn → rpc('update_venue_admin_flags_with_audit') — single DB transaction: admin re-check + row lock + venue update + admin_audit_log insert",
      "refreshVenueSignalsFn → rpc('refresh_venue_signals') then read latest venue_signals_runs row",
    ],
    actionTrace: "verified",
    auditDestination:
      "admin_audit_log — Featured and Verified changes are written with their audit record in one protected operation (Postgres SECURITY DEFINER RPC update_venue_admin_flags_with_audit). One row per change (action=venue.featured_updated | venue.verified_updated | venue.flags_updated, resource_type=venues, resource_id=<venue id>, before/after columns + metadata={surface:'admin/venues', before, after, changed}). Row-level FOR UPDATE lock serialises concurrent admin edits. No-op submissions write no row. Refresh writes venue_signals_runs (started_at, finished_at, rows_upserted, error).",
    freshnessModel: "manual",
    emptyMeaning:
      "No rows can mean (a) the venue table is empty for this filter, (b) the search string matches nothing, or (c) the filter excludes every row (e.g. 'verified' when nothing is verified yet). It does NOT mean venues are broken.",
    warningMeaning:
      "Row shows source='community'/'seed' + verified=false: unreviewed submission. Popularity/trending 0 with sessions_count>0: signals stale — click Refresh signals now. is_active=false rows are hidden from discovery (this admin view still lists them via base query).",
    failureMeaning:
      "Refresh error toast surfaces the Postgres error from refresh_venue_signals; check /admin/venue-signals for the failed run row and stack. Flag toggle error toast: 'Forbidden' = caller is not admin (RPC raised 42501 before any write), 'Venue not found' = row missing, anything else = the atomic RPC rolled back — no venue change and no audit row persisted.",
    firstFounderAction:
      "Search for the venue you already know is real, verify its city/country, then flip Verified before Featured. Never Feature a venue that isn't Verified.",
    safeNextDrilldown: "/admin/venue-signals",
    dangerousActions: [
      "Toggling Verified: the venue immediately gains the 'Verified' badge in discovery, session creation and public pages. Change is recorded in admin_audit_log in the same transaction as the flag change.",
      "Toggling Featured: the venue jumps to the top of Featured tabs across every ecosystem this venue belongs to. Change is recorded in admin_audit_log in the same transaction as the flag change.",
    ],
    rollbackOrRecovery:
      "Toggle the same switch back off — a second audit row will record the reversal. Full history is queryable from /admin/audit-log filtered by resource_type=venues.",
    privacyBoundary:
      "Admin-only route. Row-level venue fields shown here (name, slug, city, country, ecosystem, source, popularity, flags) are all fields that already appear in public discovery. Private venue contact/host notes are NOT surfaced here. Audit metadata (actor, before/after) is admin-only.",
    guideStatus: "full_guide",
    evidenceStatus: "verified",
    batch: 2,
    notes:
      "Featured and Verified changes are written with their audit record in one protected operation — an atomic SECURITY DEFINER RPC that locks the venue row, re-checks admin role from auth.uid(), and either commits both writes or rolls both back. No application-level compensation path.",
  }),

  entry({
    id: "venue-coverage",
    routePattern: "/admin/venue-coverage",
    title: "Venue Coverage",
    category: "Venues",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    founderPurpose:
      "Live ecosystem → country → state → city venue count audit. Answers 'where do we have zero venues right now?' so seeding decisions are data-driven, not vibes. This is the LIVE audit — historical snapshots live at /admin/venue-coverage-reports.",
    sourceCategory: "derived",
    exactInputSources: [
      "venues (getVenueCoverageAuditFn → aggregated GROUP BY ecosystem/country/state/city, filtered by is_active + optional country/ecosystem/sportSlug)",
      "country_sports (default target-market countries used to compute 'countries with zero coverage')",
    ],
    outputs: [
      "Total venues, cities covered, countries covered",
      "Countries with zero venues (target-market minus covered)",
      "Cities with zero venues (configured default cities minus covered)",
      "Per-row ecosystem/country/state/city venue_count table",
      "CSV / PDF export of the current filter snapshot",
    ],
    actions: [
      "exportVenueCoverageCsv (client-side, no server write)",
      "exportVenueCoveragePdf (client-side, no server write)",
      "Refresh (re-runs getVenueCoverageAuditFn with the same filters)",
    ],
    actionTrace: "read_only",
    auditDestination:
      "None — this surface is read-only. Exports leave no server trail; treat CSV/PDF as personal working documents, not published artifacts.",
    freshnessModel: "realtime",
    emptyMeaning:
      "'No venues match the current filters' means the FILTER is empty, NOT that coverage is healthy. 'Countries w/ 0 venues = 0' only means the configured target-market list is fully covered — it does NOT mean the world is covered. Coverage percentage does NOT exist here and is not computed.",
    warningMeaning:
      "'Countries with zero coverage' > 0 and 'Cities with zero coverage' > 0 are the ONLY real warnings on this page — both are literal set-differences against country_sports/configured default cities.",
    failureMeaning:
      "Error banner shows the Postgres error; the aggregation query failed. Try narrowing the country/ecosystem filter or check /admin/venue-signals for pipeline failures.",
    firstFounderAction:
      "Set the country ISO-2 filter to your priority market, look at Cities with zero coverage, and queue a seeding run from /admin/venue-coverage-reports for the top gap.",
    safeNextDrilldown: "/admin/venue-coverage-reports",
    dangerousActions: [],
    rollbackOrRecovery:
      "Read-only — nothing to roll back. If the numbers look wrong, click Refresh; if still wrong, check /admin/venue-signals for a failed refresh run.",
    privacyBoundary:
      "Aggregate only (counts by ecosystem/country/state/city). No venue names, host identities, or coordinates are exposed here — safe to screenshot for internal weekly reviews. Do NOT include the CSV row-level export in an external share without redacting the venue-source column.",
    guideStatus: "full_guide",
    evidenceStatus: "verified",
    batch: 2,
    notes:
      "Ecosystem/country/state/city fields are stored strings on the venues table — this surface does NOT geocode, project onto a map, or derive centroids. Growth Atlas redesign is out of scope for Batch 2B.",
  }),
  entry({
    id: "venue-coverage-reports",
    routePattern: "/admin/venue-coverage-reports",
    title: "Venue Coverage Reports",
    category: "Venues",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    founderPurpose:
      "Historical + scheduled venue coverage snapshots and the per-ecosystem seeding job queue. Use this to compare 'today vs last week' coverage totals and to watch seeding runs move through queued → running → completed/failed.",
    sourceCategory: "account_truth",
    exactInputSources: [
      "coverage_reports (listCoverageReportsFn → SELECT id, kind, status, generated_at, totals JSONB)",
      "venue_seeding_runs (listSeedingRunsFn → SELECT id, ecosystem, country, sport_slug, status, venues_added, queued_at, finished_at, report_id, filtered by status)",
    ],
    outputs: [
      "Scheduled report table: kind, status, venues, zero-country / zero-city counts, generated_at",
      "Seeding-run table filtered by all/queued/running/completed/failed with ecosystem/country/sport/status/venues-added/timestamps",
    ],
    actions: [
      "Filter seeding runs by status",
      "Refresh either table (re-runs the server fn)",
      "Follow report_id link back to the live audit",
    ],
    actionTrace: "read_only",
    auditDestination:
      "None — this surface only READS coverage_reports and venue_seeding_runs. The daily 02:00 UTC snapshot cron and the seeding pipeline write those rows; nothing on this page mutates them.",
    freshnessModel: "scheduled",
    emptyMeaning:
      "'No coverage reports yet' means the 02:00 UTC daily snapshot has not run in this environment. 'No seeding runs match this filter' means the queue is empty for the selected status — check 'all' before concluding the pipeline is down.",
    warningMeaning:
      "Seeding run status='failed' with venues_added=0: the run errored before writing venues. Seeding run stuck in 'running' > a few hours: worker likely died — do NOT re-queue blindly, check /admin/venue-signals for cron health first.",
    failureMeaning:
      "Query error surfaces in the table cell as a loading state that never resolves; check server function logs for listCoverageReportsFn / listSeedingRunsFn.",
    firstFounderAction:
      "Sort by 'Last run' and confirm the most recent 'completed' snapshot is < 26h old. If it is > 26h, the 02:00 UTC cron missed and coverage numbers on the live audit reflect that.",
    safeNextDrilldown: "/admin/venue-coverage",
    dangerousActions: [],
    rollbackOrRecovery:
      "Read-only — nothing to roll back. If a seeding run shows the wrong outcome, remediate via the seeding pipeline, not from this UI.",
    privacyBoundary:
      "Admin-only aggregate figures and pipeline metadata. No venue names or host identities appear on this route.",
    guideStatus: "full_guide",
    evidenceStatus: "verified",
    batch: 2,
    notes:
      "Kicking off a new seeding run is NOT available from this UI — it happens via the seeding pipeline directly. This route is a monitor, not a control panel.",
  }),
  entry({
    id: "venue-signals",
    routePattern: "/admin/venue-signals",
    title: "Venue Signals",
    category: "Venues",
    classification: "diagnostic",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: true,
      redirect: false,
      authOnly: false,
    },
    founderPurpose:
      "Diagnostic surface for the discovery ranking pipeline: cron run history, failures, notification alerts, and a NO-WRITE preview of the proposed rerank (featured → trending → popularity) for a chosen ecosystem/country scope.",
    sourceCategory: "derived",
    exactInputSources: [
      "venue_signals_runs (listVenueSignalsRunsFn → SELECT id, started_at, finished_at, status, triggered_by, rows_upserted, duration_ms, error, filtered by status)",
      "venue_signals + venues joined in previewVenueRerankFn (no writes) — computes proposed_rank from featured, trending_score, popularity_score",
      "admin_email_alerts (listVenueSignalsAlertsFn → SELECT created_at, severity, message, failure_count, acknowledged_at, sample, scoped to venue-signals source)",
    ],
    outputs: [
      "Runs table with pill statuses (success/failure/skipped/running) and per-row error dialog",
      "Preview rerank diff table + CSV export (client-side, no server write)",
      "Notification delivery log for venue_signals alerts, with raw payload sample",
    ],
    actions: [
      "refreshVenueSignalsFn → rpc('refresh_venue_signals'), then re-reads venue_signals_runs",
      "previewVenueRerankFn (read-only projection, does NOT write to venues or venue_signals)",
      "Export preview diff to CSV (client-side Blob download)",
    ],
    actionTrace: "traced",
    auditDestination:
      "venue_signals_runs (every refresh appends a row with triggered_by='admin_ui' or 'cron', started_at, finished_at, rows_upserted, error). Preview rerank is read-only and leaves NO trail — that is intentional; only the cron-driven refresh mutates venue_signals.",
    freshnessModel: "scheduled",
    emptyMeaning:
      "'No runs recorded yet' means the venue_signals cron has never run in this environment — venue ranking will fall back to raw venue table order. 'No alerts recorded' means no webhook/email alert has fired for venue-signals recently, which is the healthy state.",
    warningMeaning:
      "Latest run status='failure': discovery ranking is stale as of started_at. Latest run status='skipped': previous run still holding the advisory lock — usually resolves on its own. severity='critical' alert with acknowledged_at=null: on-call attention required.",
    failureMeaning:
      "Refresh error toast surfaces the Postgres error from refresh_venue_signals — the same error appears in the runs table 'Error' column with 'Details' dialog for full payload. The RPC is transactional; a failure leaves venue_signals unchanged.",
    firstFounderAction:
      "Confirm the most recent run is 'success' within the last ~1h. If it is 'failure', open Details, copy the error, then check the notification log for a matching alert before triggering a manual Refresh.",
    safeNextDrilldown: "/admin/venue-coverage",
    dangerousActions: [
      "Refresh signals: takes the advisory lock and rebuilds venue_signals for every venue. Safe to click, but if the cron is already running you will get a 'skipped' row rather than an error.",
    ],
    rollbackOrRecovery:
      "The RPC is transactional — a failed refresh leaves the previous venue_signals rollup in place. No manual rollback is needed. Preview rerank never writes, so it has nothing to roll back.",
    privacyBoundary:
      "Admin-only. Preview rerank includes venue name/city/country + numeric scores + Featured/Verified flags — same fields already public in discovery. Alert payload samples may contain venue IDs and error stack lines; treat the raw sample as internal-only.",
    guideStatus: "full_guide",
    evidenceStatus: "verified",
    batch: 2,
    notes:
      "'Signal' here means DERIVED discovery-ranking inputs (trending_score, popularity_score, favorites/sessions counters), NOT user reports, moderation flags, or 'verified venue' truth. Verification is a separate boolean on venues owned by /admin/venues.",
  }),

  entry({
    id: "leagues",
    routePattern: "/admin/leagues",
    title: "Leagues",
    category: "Competitions",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    founderPurpose:
      "Real league inventory (Flex singles/doubles/team). Create leagues, inspect seed divisions (E/A/B/C/V), open a league for season management. Standings and results are NOT edited from this parent — drill into the league detail.",
    sourceCategory: "account_truth",
    exactInputSources: [
      "leagues (adminListLeagues → SELECT id,name,slug,sport,format,status,city,region,created_at)",
      "createFlexLeague (flex-leagues.functions.ts) — INSERT leagues + seed league_divisions",
    ],
    outputs: [
      "League rows: name, sport, format, status (draft/active/archived), season & player counts",
    ],
    actions: [
      "Create league (name, sport, format, entry fee, city/region)",
      "Refresh list",
      "Open league detail",
    ],
    actionTrace: "traced",
    auditDestination: "admin_audit_log via writeAdminAudit — actions: league.create.",
    freshnessModel: "polling",
    emptyMeaning:
      "No leagues have ever been created in this environment. This is a blank-slate state, not a data outage.",
    warningMeaning:
      "adminListLeagues returned an error (role check failed or DB error) — the header renders the error message. Do not treat as 'no leagues'.",
    failureMeaning:
      "assertAdmin threw (403/role_check_failed) or leagues SELECT failed — no data shown.",
    firstFounderAction:
      "Scan status column for stuck 'draft' leagues; open the newest active league to verify its current season.",
    safeNextDrilldown: "/admin/competitions-queue",
    dangerousActions: [
      "Creating a duplicate league with a similar name confuses discovery — check the list before creating.",
    ],
    rollbackOrRecovery:
      "New leagues can only be archived (not hard-deleted) from the detail page's Danger Zone.",
    privacyBoundary: "Admin-only. Requires has_role('admin').",
    guideStatus: "full_guide",
    evidenceStatus: "verified",
    batch: 2,
    notes:
      "Platform Flex leagues on ILWIR use HitPay for entry fees; this surface does not process any payment itself.",
  }),
  entry({
    id: "leagues-detail",
    routePattern: "/admin/leagues/$leagueId",
    parentRoute: "/admin/leagues",
    title: "League Detail",
    category: "Competitions",
    classification: "contextual_child",
    visibility: {
      sidebar: false,
      contextual: true,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    founderPurpose:
      "Operate ONE league: create seasons, edit season name/entry-fee/max-players/status, close a season → generate playoffs, review seeded divisions, archive the league. Entry fee is locked while a season is 'active'.",
    sourceCategory: "account_truth",
    exactInputSources: [
      "leagues + league_seasons + league_divisions (adminGetLeague)",
      "createFlexSeason / closeFlexSeason (flex-leagues.functions.ts)",
      "adminUpdateSeason / adminArchiveLeague (admin-leagues.functions.ts)",
    ],
    outputs: [
      "League header (sport/format/status/city)",
      "Season rows with editable fields",
      "Division seeds",
      "Danger zone (archive)",
    ],
    actions: [
      "Create season (name, entry fee, max players, start/end, code of conduct)",
      "Update season (name, entry fee — only if not active, max_teams, status: draft/open/active/completed/archived)",
      "Close season → auto-generate playoffs",
      "Archive league (soft — data preserved)",
    ],
    actionTrace: "traced",
    auditDestination:
      "admin_audit_log via writeAdminAudit — actions: season.create, season.update, season.price_update, league.archive, league.update. closeFlexSeason writes its own DB state (playoffs).",
    freshnessModel: "polling",
    emptyMeaning:
      "'No seasons yet' means the league exists but hasn't been opened for any season. It does NOT mean the league is broken.",
    warningMeaning:
      "'locked' fee tag on a season = season.status='active' (fee changes rejected server-side). Status='draft' + no start/end = unpublished. Close→playoffs button disabled = already 'completed'.",
    failureMeaning:
      "adminGetLeague returns no league → 'League not found' (invalid id or archived by another admin). Mutation error surfaces via toast.",
    firstFounderAction:
      "Verify the newest season's status, entry fee and max_players match the organizer intent before touching status.",
    safeNextDrilldown: "/admin/leagues",
    dangerousActions: [
      "Changing entry_fee_cents on an 'open' season affects new registrations only; players who paid at the old fee are not refunded here.",
      "Close season → generates playoffs and cannot be undone from this UI.",
      "Archive league hides it from discovery — reversible only by editing status back via DB.",
    ],
    rollbackOrRecovery:
      "Season status can be reset to draft/open only while no playoffs are locked in. Archive is a soft state — DB revert required to undo.",
    privacyBoundary: "Admin-only. Requires has_role('admin'). No player PII exposed beyond counts.",
    guideStatus: "full_guide",
    evidenceStatus: "verified",
    batch: 2,
    notes:
      "Standings/points are not edited here — dispute resolution and result verification live in the flex-disputes and flex match systems.",
  }),
  entry({
    id: "competitions-queue",
    routePattern: "/admin/competitions-queue",
    // "Competitions Queue" read as a generic inbox; the route has always been
    // the approval gate for community-organized leagues and tournaments, so
    // the label now says what clicking it does.
    title: "Competition Approvals",
    category: "Competitions",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    founderPurpose:
      "Review community-organized leagues + tournaments awaiting admin approval. Approve publishes to discovery; Reject requires a note posted back to the organizer's support thread.",
    sourceCategory: "account_truth",
    exactInputSources: [
      "leagues WHERE status='pending_review' (listCompetitionsPendingReview)",
      "tournaments WHERE status='pending_review'",
      "decideCompetitionReview (organizer.functions.ts)",
    ],
    outputs: [
      "Merged list of {_type: 'league'|'tournament', id, name, sport, fee_cents, organizer, created_at}",
      "Filter tabs: pending_review | approved | rejected",
    ],
    actions: [
      "Approve league or tournament (status → approved/published)",
      "Reject with mandatory note (≥5 chars) — note stored + posted to organizer support thread",
      "Open organizer chat thread",
      "View organizer console (/leagues/$id/console or /tournaments/$id/manage)",
    ],
    actionTrace: "traced",
    auditDestination:
      "admin_audit_log — actions: league.approved / league.rejected / tournament.approved / tournament.rejected (organizer.functions.ts:965).",
    freshnessModel: "polling",
    emptyMeaning:
      "'Nothing here' under Pending = no community organizer has submitted a competition awaiting review. Not a health claim about the organizer pipeline.",
    warningMeaning:
      "A rejected item still visible under Rejected filter means the organizer has not yet resubmitted. Review the note before re-engaging.",
    failureMeaning:
      "listCompetitionsPendingReview or decideCompetitionReview error surfaces via toast; nothing is written.",
    firstFounderAction:
      "Open Pending tab, read organizer chip and fee, then Approve or Reject with a specific note.",
    safeNextDrilldown: "/admin/organizers",
    dangerousActions: [
      "Approving a competition with missing venue/fee/rules publishes it to discovery immediately.",
      "Rejecting without a specific, actionable note leaves the organizer unable to fix the issue.",
    ],
    rollbackOrRecovery:
      "Rejected competitions can be resubmitted by the organizer (organizer.functions.ts:1095 → resubmitted_for_review). Approved competitions must be archived from their own detail page.",
    privacyBoundary: "Admin-only. Do not paste organizer PII outside the review thread.",
    guideStatus: "full_guide",
    evidenceStatus: "verified",
    batch: 2,
    notes:
      "ILWIR platform Flex leagues use HitPay only. Manual-receipt collection is a separate organizer flow and is not represented here.",
  }),
  entry({
    id: "organizers",
    routePattern: "/admin/organizers",
    title: "Organizer Applications",
    category: "Competitions",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    founderPurpose:
      "Decide organizer-application requests: approve (grants organizer authority + verifies), reject, or needs_info (note required, posted to applicant support thread). Approve does NOT grant admin role and does NOT auto-approve future competitions.",
    sourceCategory: "account_truth",
    exactInputSources: [
      "organizer_applications (listOrganizerApplications)",
      "profiles + profiles_private (applicant identity/verification)",
      "support_threads (last_message preview)",
      "decideOrganizerApplication (organizer.functions.ts)",
    ],
    outputs: [
      "Applications filtered by status: pending | needs_info | approved | rejected",
      "Applicant chip, sport/city, last support-thread message, action buttons",
    ],
    actions: [
      "Approve → sets application status='approved', flips profile.can_organize=true and profile.is_verified=true",
      "Reject → sets application status='rejected' (optional note)",
      "Needs info → mandatory note posted to support thread, status='needs_info'",
      "Open support thread",
    ],
    actionTrace: "traced",
    auditDestination:
      "admin_audit_log — actions: organizer.application_decided, user.organizer_approved, user.verified (organizer.functions.ts:431–447).",
    freshnessModel: "polling",
    emptyMeaning:
      "'No applications match these filters' under Pending is a queue-empty state, NOT a claim that the organizer pipeline is healthy. It could also mean nobody has applied.",
    warningMeaning:
      "Applicant profile missing display_name/username, or last message shows an unresolved question — inspect the thread before deciding.",
    failureMeaning:
      "listOrganizerApplications or decideOrganizerApplication throws → toast error, no writes.",
    firstFounderAction: "Filter Pending, open the applicant support thread, then decide.",
    safeNextDrilldown: "/admin/competitions-queue",
    dangerousActions: [
      "Approve grants can_organize + verified tick — reversible only via a separate admin action, not from this screen.",
      "Rejecting without a note leaves the applicant unclear on why.",
    ],
    rollbackOrRecovery:
      "Revoking organizer authority requires a separate admin action (not on this surface). Rejected applicants can reapply.",
    privacyBoundary:
      "Admin-only. Applicant WhatsApp / IG shown inside the decide panel — do not screenshot outside admin.",
    guideStatus: "full_guide",
    evidenceStatus: "verified",
    batch: 2,
    notes: "Payout/commission logic is not exposed on this surface and is not implied by approval.",
  }),
  entry({
    id: "flex-disputes",
    routePattern: "/admin/flex-disputes/$matchId",
    parentRoute: "/admin/competitions-queue",
    title: "Flex Dispute Timeline",
    category: "Competitions",
    classification: "contextual_child",
    visibility: {
      sidebar: false,
      contextual: true,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    founderPurpose:
      "Read-only forensic timeline for ONE flex match: side A / side B server-confirmed scan timestamps, current match status, QR-token expiry, and every QR scan ATTEMPT (with outcome, IP, UA). Use this to investigate disputed results — this page does NOT itself change results or standings.",
    sourceCategory: "account_truth",
    exactInputSources: [
      "flex_matches (side_a_user_id, side_b_user_id, side_*_scanned_at, status, qr_token_expires_at)",
      "flex_match_scan_audit (per-attempt: outcome, side, user_id, ip_address, user_agent, created_at)",
      "getFlexMatchDisputeTimeline (flex-leagues.functions.ts)",
    ],
    outputs: [
      "Side A/B scanned_at truth (server-confirmed scan, not attendance)",
      "Match status + QR expiry",
      "Filtered/paginated scan attempt log with outcome badges",
    ],
    actions: [
      "Filter attempts by side / outcome / free-text (user, IP, UA)",
      "Paginate through attempts",
    ],
    actionTrace: "read_only",
    auditDestination:
      "No writes from this surface. flex_match_scan_audit is written by the scan pipeline itself.",
    freshnessModel: "polling",
    emptyMeaning:
      "'No scan attempts match these filters' = filtered set is empty. If overall event count is 0 the match has never been scanned by either side.",
    warningMeaning:
      "Outcomes rate_limited / qr_token_expired = the token cycle failed for that attempt. Outcomes other than scan_recorded / already_scanned are red — investigate abuse or timing.",
    failureMeaning:
      "getFlexMatchDisputeTimeline throws → error banner. Invalid matchId returns no match.",
    firstFounderAction:
      "Compare side_a_scanned_at vs side_b_scanned_at; then scan the attempt log for repeated same-IP failures or expired-token loops.",
    safeNextDrilldown: "/admin/competitions-queue",
    dangerousActions: [],
    rollbackOrRecovery:
      "Read-only surface. Result/standings changes are performed elsewhere with explicit audit.",
    privacyBoundary:
      "Admin-only. IP + UA are shown — do not paste outside admin. A 'scan_recorded' outcome is a server-confirmed scan of the QR, NOT a claim the player physically attended or was not cheating.",
    guideStatus: "full_guide",
    evidenceStatus: "verified",
    batch: 2,
    notes:
      "Trust ladder: (1) side_*_scanned_at = server-confirmed scan; (2) flex_match_scan_audit rows = attempts (including failures); (3) XP / chat access / browser telemetry are NEVER attendance truth. Do not call any player 'no-show' or 'cheating' from this surface alone.",
  }),
  entry({
    id: "mvp",
    routePattern: "/admin/mvp",
    title: "MVP Awards",
    category: "Competitions",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 2,
  }),
  entry({
    id: "reports",
    routePattern: "/admin/reports",
    title: "Reports",
    category: "Safety",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 2,
  }),
  entry({
    id: "reputation-verify",
    routePattern: "/admin/reputation-verify",
    title: "Reputation Verify",
    category: "Players",
    classification: "diagnostic",
    visibility: {
      sidebar: false,
      contextual: false,
      hidden: true,
      diagnostic: true,
      redirect: false,
      authOnly: false,
    },
    founderPurpose:
      "Diagnostic parity verifier — compares canonical self vs public reputation compute outputs for a userId and surfaces axis (ATT/PAC/STA/ENG/DIS/IMM) and OVR mismatches. This is NOT a player leaderboard.",
    sourceCategory: "diagnostic",
    exactInputSources: [
      "reputation-compute.server.ts (canonical compute)",
      "verifyReputationParity server function",
    ],
    outputs: ["Per-axis parity result", "OVR parity", "Mismatch detail"],
    actions: ["Run parity check for a userId (manual)"],
    actionTrace: "read_only",
    auditDestination: null,
    freshnessModel: "manual",
    emptyMeaning:
      "No result yet — parity has not been checked for this userId. NOT proof reputation is correct.",
    warningMeaning: "Axis or OVR mismatch reported for the checked userId.",
    failureMeaning: "verifyReputationParity RPC error blocks the result.",
    firstFounderAction:
      "Paste a userId and run parity; if mismatch, inspect axis diff before touching compute.",
    safeNextDrilldown: null,
    rollbackOrRecovery:
      "Read-only diagnostic; if compute regressed, revert reputation-compute.server.ts.",
    privacyBoundary: "Admin-only. Do not paste real userIds into public channels.",
    guideStatus: "full_guide",
    evidenceStatus: "verified",
    batch: 2,
    notes:
      "Clean result = 'No mismatch found in the checked scope', NOT proof every profile is permanently correct. Result is not persisted or audited.",
  }),

  // ---- Batch 3: Revenue & Store --------------------------------------------
  entry({
    id: "orders",
    routePattern: "/admin/orders",
    title: "Orders",
    category: "Revenue",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 3,
  }),
  entry({
    id: "payments",
    routePattern: "/admin/payments",
    title: "Payments",
    category: "Revenue",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 3,
  }),
  entry({
    id: "payments-health",
    routePattern: "/admin/payments-health",
    title: "Payments Health",
    category: "Revenue",
    classification: "diagnostic",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: true,
      redirect: false,
      authOnly: false,
    },
    batch: 3,
  }),
  entry({
    id: "payouts",
    routePattern: "/admin/payouts",
    title: "Payouts",
    category: "Revenue",
    classification: "primary_operational",
    visibility: {
      sidebar: false,
      contextual: false,
      hidden: true,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 3,
    notes: "Route exists but no sidebar link — verify intended reachability.",
  }),
  entry({
    id: "webhook-logs",
    routePattern: "/admin/webhook-logs",
    title: "Webhook Logs",
    category: "Revenue",
    classification: "diagnostic",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: true,
      redirect: false,
      authOnly: false,
    },
    batch: 3,
  }),
  entry({
    id: "shipping",
    routePattern: "/admin/shipping",
    title: "Shipping",
    category: "Store",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 3,
  }),
  entry({
    id: "memberships",
    routePattern: "/admin/memberships",
    title: "Memberships",
    category: "Revenue",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 3,
  }),
  entry({
    id: "store",
    routePattern: "/admin/store",
    title: "Store",
    category: "Store",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 3,
  }),
  entry({
    id: "store-products",
    routePattern: "/admin/store/products",
    parentRoute: "/admin/store",
    title: "Store Products",
    category: "Store",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: true,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 3,
  }),
  entry({
    id: "store-collections",
    routePattern: "/admin/store/collections",
    parentRoute: "/admin/store",
    title: "Store Collections",
    category: "Store",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: true,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 3,
  }),
  entry({
    id: "store-homepage",
    routePattern: "/admin/store/homepage",
    parentRoute: "/admin/store",
    title: "Store Homepage",
    category: "Store",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: true,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 3,
  }),
  entry({
    id: "store-analytics",
    routePattern: "/admin/store/analytics",
    parentRoute: "/admin/store",
    title: "Store Analytics",
    category: "Store",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: true,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 3,
  }),
  entry({
    id: "store-audit",
    routePattern: "/admin/store/audit",
    parentRoute: "/admin/store",
    title: "Store Audit",
    category: "Store",
    classification: "diagnostic",
    visibility: {
      sidebar: true,
      contextual: true,
      hidden: false,
      diagnostic: true,
      redirect: false,
      authOnly: false,
    },
    batch: 3,
  }),
  entry({
    id: "store-versions",
    routePattern: "/admin/store/versions",
    parentRoute: "/admin/store",
    title: "Store Versions",
    category: "Store",
    classification: "diagnostic",
    visibility: {
      sidebar: true,
      contextual: true,
      hidden: false,
      diagnostic: true,
      redirect: false,
      authOnly: false,
    },
    batch: 3,
  }),
  entry({
    id: "store-settings",
    routePattern: "/admin/store/settings",
    parentRoute: "/admin/store",
    title: "Store Settings",
    category: "Store",
    classification: "primary_operational",
    visibility: {
      sidebar: false,
      contextual: true,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 3,
    notes: "Present in routes but no sidebar link.",
  }),
  entry({
    id: "store-preview",
    routePattern: "/admin/store/preview",
    parentRoute: "/admin/store",
    title: "Store Preview",
    category: "Store",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: true,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 3,
  }),
  entry({
    id: "store-preview-index",
    routePattern: "/admin/store/preview/",
    parentRoute: "/admin/store/preview",
    title: "Preview Home",
    category: "Store",
    classification: "contextual_child",
    visibility: {
      sidebar: false,
      contextual: true,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 3,
  }),
  entry({
    id: "store-preview-cart",
    routePattern: "/admin/store/preview/cart",
    parentRoute: "/admin/store/preview",
    title: "Preview Cart",
    category: "Store",
    classification: "contextual_child",
    visibility: {
      sidebar: false,
      contextual: true,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 3,
  }),
  entry({
    id: "store-preview-checkout",
    routePattern: "/admin/store/preview/checkout",
    parentRoute: "/admin/store/preview",
    title: "Preview Checkout",
    category: "Store",
    classification: "contextual_child",
    visibility: {
      sidebar: false,
      contextual: true,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 3,
  }),
  entry({
    id: "store-preview-order",
    routePattern: "/admin/store/preview/order/$id",
    parentRoute: "/admin/store/preview",
    title: "Preview Order",
    category: "Store",
    classification: "contextual_child",
    visibility: {
      sidebar: false,
      contextual: true,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 3,
  }),
  entry({
    id: "store-preview-product",
    routePattern: "/admin/store/preview/product/$slug",
    parentRoute: "/admin/store/preview",
    title: "Preview Product",
    category: "Store",
    classification: "contextual_child",
    visibility: {
      sidebar: false,
      contextual: true,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 3,
  }),
  entry({
    id: "xp-audit",
    routePattern: "/admin/xp-audit",
    title: "XP Audit",
    category: "Store",
    classification: "diagnostic",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: true,
      redirect: false,
      authOnly: false,
    },
    batch: 3,
  }),

  // ---- Batch 4: Growth, Content & Communication ----------------------------
  entry({
    id: "articles",
    routePattern: "/admin/articles",
    title: "Articles",
    category: "Content",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 4,
  }),
  entry({
    id: "articles-detail",
    routePattern: "/admin/articles/$id",
    parentRoute: "/admin/articles",
    title: "Article Detail",
    category: "Content",
    classification: "contextual_child",
    visibility: {
      sidebar: false,
      contextual: true,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 4,
  }),
  entry({
    id: "article-clusters",
    routePattern: "/admin/article-clusters",
    title: "Article Clusters",
    category: "Content",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 4,
  }),
  entry({
    id: "seo-audit",
    routePattern: "/admin/seo-audit",
    title: "SEO Audit",
    category: "SEO",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 4,
  }),
  entry({
    id: "seo-scan",
    routePattern: "/admin/seo-scan",
    title: "SEO Scan",
    category: "SEO",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 4,
  }),
  entry({
    id: "seo-findings",
    routePattern: "/admin/seo-findings",
    title: "SEO Findings",
    category: "SEO",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 4,
  }),
  entry({
    id: "seo-dispatch",
    routePattern: "/admin/seo-dispatch",
    title: "SEO Dispatch",
    category: "SEO",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 4,
  }),
  entry({
    id: "seo-insights",
    routePattern: "/admin/seo-insights",
    title: "SEO Insights",
    category: "SEO",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 4,
  }),
  entry({
    id: "seo-hub-qa",
    routePattern: "/admin/seo-hub-qa",
    title: "SEO Hub QA",
    category: "SEO",
    classification: "diagnostic",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: true,
      redirect: false,
      authOnly: false,
    },
    batch: 4,
  }),
  entry({
    id: "notifications",
    routePattern: "/admin/notifications",
    title: "Notifications",
    category: "Comms",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 4,
  }),
  entry({
    id: "notifications-campaigns",
    routePattern: "/admin/notifications/campaigns",
    parentRoute: "/admin/notifications",
    title: "Campaigns",
    category: "Comms",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: true,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 4,
  }),
  entry({
    id: "notifications-campaign-detail",
    routePattern: "/admin/notifications/campaigns/$campaignId",
    parentRoute: "/admin/notifications/campaigns",
    title: "Campaign Detail",
    category: "Comms",
    classification: "contextual_child",
    visibility: {
      sidebar: false,
      contextual: true,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 4,
  }),
  entry({
    id: "notifications-deep-link",
    routePattern: "/admin/notifications/deep-link-tester",
    parentRoute: "/admin/notifications",
    title: "Deep Link Tester",
    category: "Comms",
    classification: "diagnostic",
    visibility: {
      sidebar: true,
      contextual: true,
      hidden: false,
      diagnostic: true,
      redirect: false,
      authOnly: false,
    },
    batch: 4,
  }),
  entry({
    id: "notifications-monitoring",
    routePattern: "/admin/notifications/monitoring",
    parentRoute: "/admin/notifications",
    title: "Notifications Monitoring",
    category: "Comms",
    classification: "diagnostic",
    visibility: {
      sidebar: true,
      contextual: true,
      hidden: false,
      diagnostic: true,
      redirect: false,
      authOnly: false,
    },
    batch: 4,
  }),
  entry({
    id: "announcements",
    routePattern: "/admin/announcements",
    title: "Announcements",
    category: "Comms",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 4,
  }),
  entry({
    id: "invite-analytics",
    routePattern: "/admin/invite-analytics",
    title: "Invite Analytics",
    category: "Growth",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 4,
  }),
  entry({
    id: "invite-tokens",
    routePattern: "/admin/invite-tokens",
    title: "Invite Tokens",
    category: "Growth",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 4,
  }),
  entry({
    id: "invite-token-child",
    routePattern: "/admin/invite/$token",
    parentRoute: "/admin/invite-tokens",
    title: "Invite Token",
    category: "Growth",
    classification: "contextual_child",
    visibility: {
      sidebar: false,
      contextual: true,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 4,
  }),
  entry({
    id: "sponsors",
    routePattern: "/admin/sponsors",
    title: "Sponsors",
    category: "Growth",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 4,
  }),
  entry({
    id: "pwa",
    routePattern: "/admin/pwa",
    title: "PWA Install",
    category: "Growth",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 4,
  }),
  entry({
    id: "installs",
    routePattern: "/admin/installs",
    title: "Installs",
    category: "Growth",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 4,
  }),
  entry({
    id: "branding",
    routePattern: "/admin/branding",
    title: "Branding",
    category: "Growth",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 4,
  }),
  entry({
    id: "splash",
    routePattern: "/admin/splash",
    title: "Splash",
    category: "Growth",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 4,
  }),
  entry({
    id: "play-page-audit",
    routePattern: "/admin/play-page-audit",
    title: "Play Page Audit",
    category: "Growth",
    classification: "diagnostic",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: true,
      redirect: false,
      authOnly: false,
    },
    batch: 4,
  }),

  // ---- Batch 5: Security, Diagnostics & Admin Maintenance ------------------
  entry({
    id: "roles",
    routePattern: "/admin/roles",
    title: "Roles",
    category: "Security",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    dangerousActions: ["Grant admin/moderator"],
    batch: 5,
  }),
  entry({
    id: "features",
    routePattern: "/admin/features",
    title: "Feature Flags",
    category: "Security",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    founderPurpose:
      "Globally enable or disable major app modules without a deploy. Toggling a flag changes the runtime behaviour for every user; disabled modules disappear from the bottom nav and render a maintenance screen. No user data is deleted.",
    sourceCategory: "external_configuration",
    exactInputSources: ["feature_flags table", "feature_flag_history"],
    outputs: ["Flag rows with enabled/config", "Enabled-module count"],
    actions: ["Toggle enabled", "Edit config JSON", "Bulk enable / disable"],
    actionTrace: "traced",
    auditDestination: "feature_flag_history",
    freshnessModel: "realtime",
    emptyMeaning: "FEATURE_KEYS is empty — configuration bug, NOT proof that no flags exist.",
    warningMeaning:
      "A kill-switch flag (e.g. ai_calls) is OFF while a dependent surface is otherwise wired.",
    failureMeaning:
      "feature_flags upsert failed or realtime channel dropped — refresh and re-check history.",
    firstFounderAction:
      "Always toggle in preview first. Confirm feature_flag_history row appears before flipping production.",
    safeNextDrilldown: "/admin/audit-log",
    dangerousActions: ["Bulk disable all modules"],
    rollbackOrRecovery:
      "Every toggle writes a feature_flag_history row → restore prior state by re-toggling. Do not use flags to bypass payment/security/RLS controls.",
    privacyBoundary: "Admin-only. Flags never carry user PII.",
    guideStatus: "full_guide",
    evidenceStatus: "verified",
    batch: 5,
  }),
  entry({
    id: "permissions-test",
    routePattern: "/admin/permissions-test",
    title: "Permissions Test",
    category: "Security",
    classification: "diagnostic",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: true,
      redirect: false,
      authOnly: false,
    },
    batch: 5,
  }),
  entry({
    id: "authorization-outcomes",
    routePattern: "/admin/authorization-outcomes",
    title: "Authorization Outcomes",
    category: "Security",
    classification: "diagnostic",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: true,
      redirect: false,
      authOnly: false,
    },
    batch: 5,
  }),
  entry({
    id: "permission-denied-analytics",
    routePattern: "/admin/permission-denied-analytics",
    title: "Permission-Denied Analytics",
    category: "Security",
    classification: "diagnostic",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: true,
      redirect: false,
      authOnly: false,
    },
    batch: 5,
  }),
  entry({
    id: "dm-security",
    routePattern: "/admin/dm-security",
    title: "DM Security",
    category: "Security",
    classification: "diagnostic",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: true,
      redirect: false,
      authOnly: false,
    },
    batch: 5,
  }),
  entry({
    id: "debug",
    routePattern: "/admin/debug",
    title: "Debug",
    category: "Diagnostics",
    classification: "diagnostic",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: true,
      redirect: false,
      authOnly: false,
    },
    batch: 5,
  }),
  entry({
    id: "perf",
    routePattern: "/admin/perf",
    title: "Performance",
    category: "Diagnostics",
    classification: "diagnostic",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: true,
      redirect: false,
      authOnly: false,
    },
    batch: 5,
  }),
  entry({
    id: "sandbox-checklist",
    routePattern: "/admin/sandbox-checklist",
    title: "Sandbox Checklist",
    category: "Diagnostics",
    classification: "diagnostic",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: true,
      redirect: false,
      authOnly: false,
    },
    batch: 5,
  }),
  entry({
    id: "email-domains",
    routePattern: "/admin/email-domains",
    title: "Email Domains",
    category: "Email",
    classification: "setup_only",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 5,
  }),
  entry({
    id: "email-health",
    routePattern: "/admin/email-health",
    title: "Email Health",
    category: "Email",
    classification: "diagnostic",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: true,
      redirect: false,
      authOnly: false,
    },
    batch: 5,
  }),
  entry({
    id: "auth-emails",
    routePattern: "/admin/auth-emails",
    title: "Auth Emails",
    category: "Email",
    classification: "primary_operational",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    batch: 5,
  }),
  entry({
    id: "auth-email-diagnostics",
    routePattern: "/admin/auth-email-diagnostics",
    title: "Auth Email Diagnostics",
    category: "Email",
    classification: "diagnostic",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: true,
      redirect: false,
      authOnly: false,
    },
    batch: 5,
  }),
  entry({
    id: "import-audit",
    routePattern: "/admin/import-audit",
    title: "Import Audit",
    category: "Data",
    classification: "diagnostic",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: true,
      redirect: false,
      authOnly: false,
    },
    batch: 5,
  }),
  entry({
    id: "import-verify",
    routePattern: "/admin/import-verify",
    title: "Import Verify",
    category: "Data",
    classification: "diagnostic",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: true,
      redirect: false,
      authOnly: false,
    },
    batch: 5,
  }),
  entry({
    id: "entity-backfill",
    routePattern: "/admin/entity-backfill",
    title: "Entity Backfill",
    category: "Data",
    classification: "diagnostic",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: true,
      redirect: false,
      authOnly: false,
    },
    batch: 5,
  }),
  entry({
    id: "ai-calls",
    routePattern: "/admin/ai-calls",
    title: "AI Confirm Calls",
    category: "Comms",
    classification: "primary_operational",
    visibility: {
      sidebar: false,
      contextual: false,
      hidden: true,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    founderPurpose:
      "Configure the AI voice + script that ILWIR uses to place short, warm confirmation calls (Bland provider) to unconfirmed players near kickoff. Test to yourself before enabling for hosts.",
    sourceCategory: "external_configuration",
    exactInputSources: [
      "feature_flags.ai_calls (kill switch)",
      "ai_call_config",
      "ai_call_audits",
      "getAiCallsFlagStatus / listAiCallAudits / simulateAiConfirm",
    ],
    outputs: [
      "Flag status banner + cron branch",
      "AI Call Config (voice + script)",
      "Test call history",
      "Simulate pending players result",
      "Audit log rows",
    ],
    actions: [
      "Toggle ai_calls flag via /admin/features",
      "Edit config / script",
      "Place test call to yourself (capped 5/24h per admin)",
      "Simulate pending players (dry-run)",
      "Filter/export audit log",
    ],
    actionTrace: "traced",
    auditDestination: "ai_call_audits + admin_audit_log",
    freshnessModel: "polling",
    emptyMeaning:
      "No calls recorded — this is NOT proof the provider is configured. Confirm ai_calls flag ON and config saved before treating this feature as live.",
    warningMeaning:
      "ai_calls flag ON but config incomplete, or test-call cap reached, or Bland provider returned a non-success response.",
    failureMeaning:
      "Bland provider auth/network failure, or ai_call_config write blocked — inspect payload; T-30m cron will skip when flag is OFF.",
    firstFounderAction:
      "Read the flag status banner; if OFF, decide intentionally before enabling. Then test a call to yourself.",
    safeNextDrilldown: "/admin/features",
    dangerousActions: [
      "Enable ai_calls flag for real hosts",
      "Place test call (creates external Bland cost)",
    ],
    rollbackOrRecovery:
      "Disable ai_calls via /admin/features — the T-30m cron will skip and hosts see a tasteful notice. Config edits are reversible via history.",
    privacyBoundary:
      "Admin-only. Test calls dial the admin's own verified phone; real calls dial the player's phone with consent inferred from participation. Never place calls to numbers outside a participating session.",
    guideStatus: "full_guide",
    evidenceStatus: "verified",
    batch: 5,
    notes:
      "Deep-linked from Mission Control kill switch — not in generic sidebar. Test calls create real external Bland cost; simulate is dry-run only.",
  }),
  entry({
    id: "personal-motivation-errors",
    routePattern: "/admin/personal-motivation-errors",
    title: "Personal Motivation Errors",
    category: "Reliability",
    classification: "diagnostic",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: true,
      redirect: false,
      authOnly: false,
    },
    batch: 5,
  }),
  entry({
    id: "onboarding-diagnostics",
    routePattern: "/admin/onboarding-diagnostics",
    title: "Onboarding Diagnostics",
    category: "Analytics",
    classification: "diagnostic",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: true,
      redirect: false,
      authOnly: false,
    },
    batch: 5,
  }),
  entry({
    id: "push-diagnostics",
    routePattern: "/admin/push-diagnostics",
    title: "Push Diagnostics",
    category: "Comms",
    classification: "diagnostic",
    visibility: {
      sidebar: false,
      contextual: false,
      hidden: true,
      diagnostic: true,
      redirect: false,
      authOnly: false,
    },
    batch: 5,
    notes: "Route exists but no sidebar link discovered.",
  }),

  // ---- Auth-only surfaces --------------------------------------------------
  entry({
    id: "login",
    routePattern: "/admin/login",
    title: "Admin Login",
    category: "Auth",
    classification: "auth_only",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: true,
    },
    allowedRoles: ["public"],
    guideStatus: "intentionally_excluded",
    evidenceStatus: "source_read_only",
    batch: "excluded",
  }),
  entry({
    id: "forgot-password",
    routePattern: "/admin/forgot-password",
    title: "Forgot Password",
    category: "Auth",
    classification: "auth_only",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: true,
    },
    allowedRoles: ["public"],
    guideStatus: "intentionally_excluded",
    evidenceStatus: "source_read_only",
    batch: "excluded",
  }),
  entry({
    id: "reset-password",
    routePattern: "/admin/reset-password",
    title: "Reset Password",
    category: "Auth",
    classification: "auth_only",
    visibility: {
      sidebar: true,
      contextual: false,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: true,
    },
    allowedRoles: ["public"],
    guideStatus: "intentionally_excluded",
    evidenceStatus: "source_read_only",
    batch: "excluded",
  }),

  // ---- Growth Atlas / Live Pulse: contextual sub-tabs of Player Command
  //      Center. Runtime uses `?tab=` search state (NOT hash anchors).
  entry({
    id: "growth-atlas",
    routePattern: "/admin/users?tab=atlas",
    canonicalRoute: "/admin/users?tab=atlas",
    parentRoute: "/admin/users",
    title: "PCC · Growth Atlas (Operations Map + Showcase)",
    category: "Players",
    classification: "contextual_child",
    visibility: {
      sidebar: false,
      contextual: true,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    founderPurpose:
      "Player city aggregates are sourced from profiles.city. City-to-centroid display mapping is pending verification. Unknown or unmapped values remain Location not available. Operations Map threshold ≥3 real players; privacy-safe Showcase ≥5 real players.",
    sourceCategory: "account_truth",
    exactInputSources: ["profiles.city", "getGrowthAtlasCityDrill", "admin-pulse.functions.ts"],
    outputs: [
      "City aggregates (verified)",
      "CityDrillSheet",
      "City → centroid display mapping (needs_live_proof)",
    ],
    actions: ["Toggle Operations / Showcase", "Open CityDrillSheet"],
    actionTrace: "read_only",
    freshnessModel: "polling",
    emptyMeaning:
      "No city has ≥3 real players yet. Unknown/unmapped locations render in the 'Location not available' bucket — NOT proof of zero players.",
    warningMeaning:
      "City in Operations but below Showcase threshold (5) — showcase suppresses it. Centroid mapping is unverified: pin placement accuracy is NOT claimed.",
    failureMeaning:
      "City → centroid mapping unresolved — cities without a centroid render in 'Location not available' bucket.",
    firstFounderAction:
      "Verify eligible-city count matches Live Pulse. Do not claim verified pin accuracy.",
    safeNextDrilldown: "/admin/users?tab=live",
    rollbackOrRecovery: "Revert admin-pulse.functions.ts / GrowthAtlas.tsx.",
    privacyBoundary:
      "Operations threshold = 3; Showcase threshold = 5. No identities or user timestamps in Showcase.",
    accountEligibilityRule: "account_kind='real' predicate enforced.",
    guideStatus: "full_guide",
    evidenceStatus: "needs_live_proof",
    notes:
      "Aggregate city data: VERIFIED (source = profiles.city). City → centroid display mapping: NEEDS_LIVE_PROOF. Do not claim verified city-pin accuracy on either Operations Map or Showcase. Retired anchor '/admin/analytics#growth-atlas' — runtime does not use hash routing.",
    batch: 1,
  }),
  entry({
    id: "live-player-pulse",
    routePattern: "/admin/users?tab=live",
    canonicalRoute: "/admin/users?tab=live",
    parentRoute: "/admin/users",
    title: "PCC · Live Player Pulse",
    category: "Players",
    classification: "contextual_child",
    visibility: {
      sidebar: false,
      contextual: true,
      hidden: false,
      diagnostic: false,
      redirect: false,
      authOnly: false,
    },
    founderPurpose:
      "30s polling event stream (onboarding, first attendance, support, payment semantic events) with freshness banner. Rendered inside Player Command Center under the Live tab.",
    sourceCategory: "account_truth",
    exactInputSources: [
      "getLivePlayerPulse",
      "profiles.onboarded_at",
      "session_participants",
      "payment_audit_logs",
    ],
    outputs: ["Summary strip", "Event feed", "Freshness banner"],
    actions: ["Pause / Resume polling", "Manual refresh"],
    actionTrace: "read_only",
    freshnessModel: "polling",
    emptyMeaning: "No events in window — NOT fake player movement. Polling is 30s.",
    warningMeaning:
      "legacyOnboardedUnknownAt > 0 → 'Completion time unavailable for legacy profile'.",
    failureMeaning: "getLivePlayerPulse server function timeout — banner turns Stale / Paused.",
    firstFounderAction: "Confirm freshness banner reads Fresh before trusting counts.",
    safeNextDrilldown: "/admin/users?tab=atlas",
    rollbackOrRecovery: "Revert admin-pulse.functions.ts / LivePlayerPulse.tsx.",
    privacyBoundary: "Admin-only. jsPDF Export removed 2026-06 and MUST stay removed.",
    accountEligibilityRule: "account_kind='real' predicate enforced.",
    guideStatus: "full_guide",
    evidenceStatus: "verified",
    notes: "Retired anchor '/admin#live-pulse' — runtime does not use hash routing.",
    batch: 1,
  }),
  entry({
    id: "operations-coverage",
    routePattern: "/admin/operations-coverage",
    parentRoute: "/admin",
    title: "Operations Coverage",
    category: "Diagnostics",
    classification: "diagnostic",
    visibility: {
      sidebar: false,
      contextual: false,
      hidden: false,
      diagnostic: true,
      redirect: false,
      authOnly: false,
    },
    founderPurpose:
      "Registry ↔ router ↔ sidebar ↔ quick-action coverage scanner. Surfaces amber/red gaps honestly.",
    sourceCategory: "diagnostic",
    exactInputSources: [
      "router.flatRoutes",
      "ADMIN_OPERATIONS_REGISTRY",
      "ADMIN_SIDEBAR_PATHS",
      "ADMIN_QUICK_ACTION_PATHS",
    ],
    outputs: [
      "Unresolved reachable routes",
      "Sidebar/quick-action gaps",
      "Unverified source/action rows",
      "Guide rollout backlog",
    ],
    actions: ["Read only"],
    actionTrace: "read_only",
    freshnessModel: "manual",
    emptyMeaning: "No coverage gaps in current scan.",
    warningMeaning:
      "Amber = evidenceStatus=needs_live_proof, guideStatus=not_started, sourceCategory=unverified, or actionTrace=unverified.",
    failureMeaning:
      "Red = sidebar/quick-action points to a route with no registry entry OR an unregistered runtime admin route.",
    firstFounderAction: "Resolve red rows before claiming Admin OS coverage.",
    safeNextDrilldown: "/admin",
    rollbackOrRecovery: "Read-only surface; no rollback needed.",
    privacyBoundary: "Admin-only, read-only. No user PII surfaced.",
    accountEligibilityRule: "n/a",
    guideStatus: "full_guide",
    evidenceStatus: "verified",
    batch: 1,
  }),
  // ==========================================================================
  // HOST OPERATOR SCOPE — real session tools under sessions_.$sessionId.*
  // These are NOT /admin routes. They share the same registry / resolver /
  // guide / coverage system via scope="host_operator" and are counted
  // separately by buildCoverageReport.
  //
  // All entries are registered honestly with sourceCategory="unverified",
  // actionTrace="unverified", guideStatus="compact_only",
  // evidenceStatus="needs_live_proof" until each surface is individually
  // audited against session_participants / attendance_audit_log /
  // participant_payments and the AdminSurfaceGuide is visibly wired.
  // ==========================================================================
  entry({
    id: "host-session-host",
    scope: "host_operator",
    routePattern: "/sessions/$sessionId/host",
    parentRoute: "/sessions/$sessionId",
    title: "Host Console",
    category: "Host Operations",
    classification: "primary_operational",
    hostClassification: "host_primary",
    allowedRoles: ["host", "admin"],
    founderPurpose:
      "Primary host control surface for a single session (dashboard, roster, attendance, polls).",
    exactInputSources: ["sessions", "session_participants", "attendance_audit_log"],
    actions: [
      "getHostDashboard (read)",
      "exportAttendanceCsv (read)",
      "reconcileAttendance (write, audited)",
      "getAttendanceAuditLog (read)",
      "createSessionPoll / voteSessionPoll / closePoll / exportPollSummary",
    ],
    actionTrace: "traced",
    auditDestination:
      "attendance_audit_log (reconcileAttendance); session_change_log (poll lifecycle where wired)",
    outputs: ["Host dashboard, roster, quick actions, polls"],
    firstFounderAction:
      "Run reconcileAttendance on a low-risk session and confirm attendance_audit_log rows appear.",
    safeNextDrilldown: "/sessions/$sessionId/info",
    privacyBoundary:
      "Host-only. beforeLoad selects sessions.host_id and sets hostAccessError in route context when host_id !== auth uid; component renders ErrorShell BEFORE HostSurfaceGuideSlot (guide slot on line 183 follows the early return at 175), so non-hosts never see the operating guide. Admin override is NOT wired on this route — only the session host passes the gate. No 'co-host' role exists in schema (app_role enum: user/moderator/admin/super_admin/store_manager/tournament_manager) — prior 'co-host' allowedRole was aspirational.",
    guideStatus: "compact_only",
    evidenceStatus: "source_read_only",
    batch: "host_operations",
    notes:
      "PART 1 audit: beforeLoad at src/routes/sessions_.$sessionId.host.tsx:54-70. Guide render is conditional on !hostAccessError. Ownership gate = sessions.host_id === auth.uid(). Admin override: not present at route level; admins are NOT auto-hosted here. Server fns re-check host on their own.",
  }),
  entry({
    id: "host-session-requests",
    scope: "host_operator",
    routePattern: "/sessions/$sessionId/requests",
    parentRoute: "/sessions/$sessionId/host",
    title: "Requests & Waitlist",
    category: "Host Operations",
    classification: "contextual_child",
    hostClassification: "host_primary",
    allowedRoles: ["host", "admin"],
    founderPurpose: "Approve/reject join requests and manage the waitlist. Waitlist ≠ joined.",
    exactInputSources: [
      "session_access_requests",
      "session_access_request_audit",
      "sessions.host_id (ownership join)",
      "profiles (host display_name)",
    ],
    actions: [
      "decideSessionAccessRequest (approve|reject) — createServerFn + requireSupabaseAuth → public.decide_session_access_request_with_audit(_request_id,_decision) SECURITY DEFINER RPC (migration 20260703-154534). Single transaction: FOR UPDATE lock on session_access_requests → host_id === auth.uid() re-check → pending-only transition guard → UPDATE status/decided_at/decided_by → INSERT session_access_request_audit(action='approve'|'reject', previous_status, new_status, actor_id=auth.uid(), source='host_decision'). Notification (create_notification RPC + notifyUsers with dedupeKey) is emitted AFTER the RPC returns changed=true — never before durable commit.",
      "decideAllPendingSessionAccessRequests (bulk) — createServerFn + requireSupabaseAuth → public.decide_all_pending_session_access_requests_with_audit(_session_id,_decision) SECURITY DEFINER RPC. Single transaction: host re-check → CTE locks + updates only currently-pending rows → INSERT one session_access_request_audit row per changed request (action='bulk_approve'|'bulk_reject'). Returns changed[] array; notifications loop over that array only.",
      "cancelSessionAccessRequest — requester-scoped (RLS: user_id = auth.uid() AND status='pending'); host cannot cancel via this path. Classification: Class B (state change with lightweight trail via session_access_requests.status='cancelled' + decided_at — no separate audit row emitted; product policy does not require a host-facing audit for requester self-cancellation).",
    ],
    actionTrace: "traced",
    auditDestination:
      "PART 5B: session_access_request_audit (new dedicated append-only table). One row per changed request, atomic with the session_access_requests UPDATE inside SECURITY DEFINER RPCs. Row shape: request_id, session_id, requester_id, actor_id (auth.uid()), action ('approve'|'reject'|'bulk_approve'|'bulk_reject'), previous_status, new_status, source ('host_decision'), created_at. RLS: readable only by session host (is_session_host) and admins (has_role). session_access_requests.decided_by/decided_at remains the request-side trail. Notification row in notifications + push via notifyUsers now fires post-commit only.",
    firstFounderAction:
      "Approve one real pending request; verify (a) session_access_requests row has status='approved', decided_by=host, decided_at set, (b) exactly one session_access_request_audit row with action='approve', previous_status='pending', new_status='approved', actor_id=self, (c) requester receives 'Access approved by <host>' notification. Re-invoke on the same request → no duplicate audit row, no duplicate notification (changed=false).",
    privacyBoundary:
      "Route-level host ownership gate: beforeLoad (src/routes/sessions_.$sessionId.requests.tsx:11-23) calls requireAuthClient(), reads sessions.host_id, and throws redirect({ to: '/sessions/$sessionId' }) when host_id !== auth.uid(). HostSurfaceGuideSlot and the request list never mount for non-hosts, so no host-only guide content is exposed before authorization. Mutation safety hardened in PART 5B: the two decision paths are SECURITY DEFINER RPCs (SET search_path=''; PUBLIC/anon EXECUTE revoked; authenticated EXECUTE granted; actor derived from auth.uid()) and re-check sessions.host_id inside the function. session_access_request_audit is host/admin-read-only; requester UI never surfaces audit metadata. Requester PII (phone/email) is not surfaced in guide copy.",
    guideStatus: "compact_only",
    evidenceStatus: "needs_live_proof",
    batch: "host_operations",
    notes:
      "PART 1 + Phase A + PART 2 + PART 5B. Route hard-gates on sessions.host_id === auth.uid() before HostSurfaceGuideSlot mounts. Approve/reject and bulk approve/reject are now atomic decision+audit operations: session_access_requests state change and session_access_request_audit INSERT share one transaction — if the audit insert fails, the request decision does not commit. Requester notifications are emitted only after durable commit (changed=true). Idempotent: an already-decided or cancelled request returns changed=false, produces no duplicate audit row, and emits no duplicate notification. Bulk path writes one audit row per changed request (never a single vague bulk row) and zero rows for unchanged requests. Approve/reject remains a private-visibility gate change only — it is not attendance and does not seed a session_participants row (join_session must still be called by the requester). Waitlist behaviour proven from source: join_session assigns 'waitlist' when joined_count>=capacity; promote_waitlist trigger auto-promotes oldest waitlist row on any status change/delete. No host manual-promote server fn exists — waitlist promotion is entirely trigger-driven and untouched by this change.",
  }),
  entry({
    id: "host-session-payments",
    scope: "host_operator",
    routePattern: "/sessions/$sessionId/payments",
    parentRoute: "/sessions/$sessionId/host",
    title: "Payments & Receipts",
    category: "Host Operations",
    classification: "contextual_child",
    hostClassification: "host_primary",
    allowedRoles: ["host", "admin"],
    founderPurpose:
      "Review participant payments and receipts. Payment approval is NEVER attendance truth.",
    exactInputSources: ["participant_payments", "payment_messages", "payment_audit_logs"],
    actions: [
      "listSessionPayments (read)",
      "decidePayment (approve/reject, audited)",
      "markPaymentReviewed (write, audited)",
      "moderateParticipant (write, audited)",
      "revokeParticipantQr (write, audited)",
      "confirmVenuePayment (write, audited)",
      "analyzeReceipt (AI read)",
      "listPaymentAuditLogs (read)",
      "sendPaymentMessage / listPaymentMessages",
      "createSamplePayment / clearDemoPayments (dev-only)",
    ],
    actionTrace: "traced",
    auditDestination:
      "payment_audit_logs (decidePayment, markPaymentReviewed, confirmVenuePayment); mvp_audit_log / scan_audit_log where moderateParticipant/revokeParticipantQr apply",
    firstFounderAction:
      "Review one real pending payment via decidePayment; confirm payment_audit_logs row and that attendance is unchanged.",
    privacyBoundary:
      "Route-level host ownership gate: beforeLoad (src/routes/sessions_.$sessionId.payments.tsx:52-66) calls requireAuthClient(), reads sessions.host_id, and throws redirect to /sessions/$sessionId when host_id !== auth.uid(). HostSurfaceGuideSlot and the payments console never render for non-hosts. Mutations remain safe — each server fn (decidePayment/markPaymentReviewed/confirmVenuePayment/moderateParticipant/revokeParticipantQr) uses requireSupabaseAuth and re-checks host + RLS on participant_payments/payment_audit_logs. Receipt image bytes and payment QR secrets are not rendered in guide copy.",
    guideStatus: "compact_only",
    evidenceStatus: "source_read_only",
    batch: "host_operations",
    notes:
      "PART 1 + Phase A + PART 2: route hard-gates on sessions.host_id before HostSurfaceGuideSlot mounts. Payment truth ladder proven from source (docs/db-dump/supabase/migrations/20260512193055): participant_payments.status ∈ {pending, approved, rejected}; method ∈ {upload, venue}. host_confirm_venue_payment (pay-at-venue only) transitions pending→approved AND sets session_participants.confirmed_at + last_payment_id — this is confirmed-payment truth, NOT attendance. is_session_unlocked (chat/QR unlock predicate) requires status IN ('joined','attended') AND (fee_cents=0 OR pp.status='approved') — unlock is downstream of payment, still not attendance. Waitlist truth: join_session assigns status='waitlist' when joined_count >= capacity; promote_waitlist trigger (AFTER DELETE/UPDATE OF status) promotes oldest waitlist row to 'joined' automatically on any status change/delete. No host manual-promote server fn exists. No-show cannot be truthfully labelled yet — participant_status enum contains only joined/waitlist/left/kicked/attended (verified via enum_range). createSamplePayment/clearDemoPayments remain dev-gated inside their server fns. Receipt image bytes and payment QR secrets are not rendered in guide copy.",
  }),
  entry({
    id: "host-session-scan",
    scope: "host_operator",
    routePattern: "/sessions/$sessionId/scan",
    parentRoute: "/sessions/$sessionId/host",
    title: "QR Scan (Host)",
    category: "Host Operations",
    classification: "contextual_child",
    hostClassification: "host_primary",
    allowedRoles: ["host", "admin"],
    founderPurpose:
      "Host-side scan surface. A scan attempt is operational evidence — NOT attendance truth by itself.",
    exactInputSources: ["session_qr_nonces", "session_qr_scan_attempts", "session_participants"],
    actions: ["scanAttendance (write, audited)", "lookupParticipantForScan (read)"],
    actionTrace: "traced",
    auditDestination:
      "PART 2 correction: verify_qr_scan RPC writes ONLY session_qr_scan_attempts (nonce lifecycle + success/fail reason). scanAttendance server fn (src/lib/attendance.functions.ts:361) writes ONLY scan_audit_log via writeAudit (line 29) — it does NOT insert into attendance_audit_log. Canonical attendance write is session_participants.status='attended' + attended_at (attendance.functions.ts:229) triggered by same server fn. attendance_audit_log is written ONLY by host-ops.markManyAttendedFn (src/lib/host-ops.functions.ts:528, manual host reconcile) — never by camera scan. Do not present attendance_audit_log as the scan audit trail.",
    firstFounderAction:
      "Scan one live participant and confirm (a) session_qr_scan_attempts row with success=true, (b) scan_audit_log row with reason='ok', (c) session_participants row flipped to status='attended' with attended_at set. attendance_audit_log will NOT gain a row from a camera scan.",
    privacyBoundary:
      "Route-level host ownership gate: beforeLoad (src/routes/sessions_.$sessionId.scan.tsx:28-42) calls requireAuthClient(), reads sessions.host_id, and throws redirect to /sessions/$sessionId when host_id !== auth.uid(). HostSurfaceGuideSlot and the scanner UI never mount for non-hosts. Camera-side scan RPC verify_qr_scan remains authenticated-only (20260512205733: anon EXECUTE revoked, authenticated granted) and re-validates scanner role and session ownership inside the SECURITY DEFINER function. scan_audit_log RLS ('scan_audit insert host') still requires scanner_id = auth.uid() AND is_session_host(session_id, uid) OR is_staff(uid). Raw QR nonce values are never rendered.",
    guideStatus: "compact_only",
    evidenceStatus: "source_read_only",
    batch: "host_operations",
    notes:
      "PART 1 + Phase A + PART 2: route hard-gates on sessions.host_id before HostSurfaceGuideSlot mounts. Trust chain proven from source: (1) issue_qr_nonce → session_qr_nonces (30s TTL, 6/min rate limit). (2) verify_qr_scan → marks nonce consumed + writes session_qr_scan_attempts (success/fail). NOT attendance. (3) scanAttendance server fn → runs verify_qr_scan, then updates session_participants.status='attended'+attended_at, writes scan_audit_log. This is canonical attendance. (4) xp_on_participant_change trigger awards +40 XP 'session_attended' on status flip (idempotent via xp_events ON CONFLICT DO NOTHING). No-show cannot be truthfully labelled — no 'no_show' enum value in participant_status (joined/waitlist/left/kicked/attended only) and no mutation function exists. Distinct from /admin/qr (marketing/payment QR only).",
  }),
  entry({
    id: "host-session-checkin",
    scope: "host_operator",
    routePattern: "/sessions/$sessionId/checkin",
    parentRoute: "/sessions/$sessionId",
    title: "Check-in (Participant QR landing)",
    category: "Host Operations",
    classification: "contextual_child",
    hostClassification: "participant_shared",
    allowedRoles: ["participant", "host", "admin"],
    founderPurpose:
      "Participant-facing QR-token landing page. A participant opening their own QR link is check-in truth via checkInWithQr; the host-side scan surface is /scan.",
    exactInputSources: [
      "session_participants.status/attended_at (canonical attendance)",
      "sessions.qr_token (verified inside checkin_with_qr_self RPC)",
      "attendance_audit_log (source='self_qr', action='self_check_in')",
    ],
    actions: [
      "checkInWithQr (write) — src/lib/sessions.functions.ts:501 → public.checkin_with_qr_self(_session_id,_token) SECURITY DEFINER RPC (migration 20260703-153851). Single-transaction: token match against sessions.qr_token → time-window check (start_at−30min .. COALESCE(end_at, start+6h)) → row-lock caller's session_participants → idempotency (attended → changed=false, no audit row) → enum-safe status transition (joined → attended only) → session_participants UPDATE status='attended', attended_at=now() → attendance_audit_log INSERT (source='self_qr', action='self_check_in', actor_id=auth.uid(), previous_status, new_status). Non-authoritative side-effects (venue_type_at_attended, weather_tone_at_attended, profiles.is_verified blue tick, notification) run after RPC only on changed=true and cannot alter attendance truth.",
    ],
    actionTrace: "traced",
    auditDestination:
      "PART 5A: checkInWithQr now writes exactly one row to attendance_audit_log with source='self_qr', action='self_check_in' — atomically with the attendance flip inside the checkin_with_qr_self RPC. Source label distinguishes self QR check-in from host_reconcile (markManyAttended) and does NOT touch scan_audit_log (that remains the host camera-scan trail via scanAttendance). XP trigger xp_on_participant_change fires +40 'session_attended' via award_xp → xp_events (idempotent). No dedicated table duplicates the attendance signal.",
    firstFounderAction:
      "Open a participant QR link (?token=…) after deploy and confirm: (a) session_participants row flipped to status='attended' with attended_at set, (b) exactly one attendance_audit_log row with source='self_qr', action='self_check_in', actor_id=self, previous_status='joined', new_status='attended', (c) xp_events row with reason='session_attended'. Re-opening the same link must NOT create a second audit row and must NOT re-award XP (changed=false path).",
    dangerousActions: [
      "No 'mark no-show' action exists in this route — participant_status enum has no 'no_show' value.",
      "checkin_with_qr_self RPC rejects waitlist/left/kicked with invalid_status_transition — no attendance loophole.",
    ],
    privacyBoundary:
      "Not host-only: file path is src/routes/sessions.$sessionId.checkin.tsx (no `_` on `sessions`), so this is a participant landing sibling to /sessions/$sessionId, not a `sessions_` host surface. beforeLoad = requireAuthClient() only; access is gated by ownership of a valid QR token (matched inside checkin_with_qr_self RPC) plus check-in window of start_at−30min to COALESCE(end_at, start+6h). Guide copy must not imply this is a host console. Audit rows produced here are only readable by hosts (RLS: is_session_host) and admins — participant UI never surfaces audit metadata.",
    guideStatus: "compact_only",
    evidenceStatus: "needs_live_proof",
    batch: "host_operations",
    notes:
      "PART 1 audit + PART 2 trust matrix + PART 5A atomic audit. Canonical attendance = session_participants.attended_at (also set to 'attended' status). QR token (sessions.qr_token, matched inside checkin_with_qr_self) ≠ QR nonce (session_qr_nonces via verify_qr_scan) — checkInWithQr uses the token path; scanner surface uses the nonce path. Attendance write and audit insert are inside one SECURITY DEFINER function (SET search_path=''; EXECUTE revoked from PUBLIC/anon, granted only to authenticated; actor derived from auth.uid() — caller cannot spoof participant_id, session_id, or actor). Audit insert failure rolls the attendance update back in the same transaction. Neither payment approval, chat unlock, is_session_unlocked, nor browser telemetry writes attendance. No-show cannot be truthfully labelled yet — no enum value, no mutation function, no audit action exists in source.",
  }),
  entry({
    id: "host-session-settings",
    scope: "host_operator",
    routePattern: "/sessions/$sessionId/settings",
    parentRoute: "/sessions/$sessionId/host",
    title: "Session Settings",
    category: "Host Operations",
    classification: "contextual_child",
    hostClassification: "host_primary",
    allowedRoles: ["host"],
    founderPurpose:
      "Edit real session settings that exist in the current editor (sport-specific config plus core session fields via sessions table update).",
    exactInputSources: ["sessions"],
    actions: [
      "updateSessionSportSettings (write)",
      "direct sessions update via authenticated supabase client (RLS-gated)",
    ],
    actionTrace: "traced",
    auditDestination: "session_change_log (where triggers emit on sessions UPDATE)",
    firstFounderAction:
      "Change one low-impact field and confirm participant-facing state stays consistent.",
    dangerousActions: [
      "Reducing capacity below current joined count",
      "Changing fee after payments taken",
      "Changing access rule after players joined",
    ],
    privacyBoundary:
      "Host-only, hard-gated. beforeLoad (src/routes/sessions_.$sessionId.settings.tsx:29-39) selects sessions.host_id and THROWS redirect({ to: '/sessions/$sessionId' }) when host_id !== auth uid — non-hosts never render this route and never see the guide. Admin override NOT wired at route level (admins who are not the session host are also redirected). Direct sessions UPDATE additionally gated by RLS 'host owns session' policy.",
    guideStatus: "compact_only",
    evidenceStatus: "source_read_only",
    batch: "host_operations",
    notes:
      "PART 1 audit: strongest route-level gate of the 10 host routes (throws redirect on non-host, unlike /host which renders ErrorShell). Server-fn path is the audited path. allowedRoles: only 'host' passes (admin without host_id also redirected).",
  }),
  entry({
    id: "host-session-info",
    scope: "host_operator",
    routePattern: "/sessions/$sessionId/info",
    parentRoute: "/sessions/$sessionId",
    title: "Session Info",
    category: "Host Operations",
    classification: "contextual_child",
    hostClassification: "participant_shared",
    allowedRoles: ["participant", "host", "admin"],
    founderPurpose:
      "Shared informational surface for host + participants. Also hosts participant join/leave.",
    actions: [
      "join_session RPC (participant self-join)",
      "session_participants update status=left (participant self-leave)",
    ],
    actionTrace: "traced",
    exactInputSources: ["sessions", "session_participants", "venues", "profiles"],
    auditDestination:
      "No dedicated audit on participant self-join/leave; state visible in session_participants only.",
    privacyBoundary:
      "Participant-shared. beforeLoad = requireAuthClient() only. Component derives isHost = (auth uid === session.host_id) at src/routes/sessions_.$sessionId.info.tsx:207 and conditionally renders host-only controls (line 720+). Guide copy on this route is participant-safe.",
    guideStatus: "compact_only",
    evidenceStatus: "source_read_only",
    batch: "host_operations",
    notes:
      "PART 1 audit: correctly participant_shared. Host controls are component-gated by isHost boolean, not by route redirect. Not read-only — participant-facing join/leave lives here. Host mutations do not originate on this route.",
  }),
  entry({
    id: "host-session-recap",
    scope: "host_operator",
    routePattern: "/sessions/$sessionId/recap",
    parentRoute: "/sessions/$sessionId",
    title: "Session Recap",
    category: "Host Operations",
    classification: "contextual_child",
    hostClassification: "participant_shared",
    allowedRoles: ["participant", "host", "admin"],
    founderPurpose:
      "Post-session recap. Attendance/result/award truth comes from canonical sources only — never from QR pass or XP.",
    actions: ["getSessionDetail (read)", "getSessionMvpAwards (read)"],
    actionTrace: "read_only",
    exactInputSources: [
      "sessions",
      "session_participants",
      "session_mvp_awards",
      "attendance_audit_log",
    ],
    privacyBoundary:
      "Participant-shared, read-only. beforeLoad = requireAuthClient(). No mutations originate from this route so no ownership check needed at route level. RLS on session_participants / session_mvp_awards / attendance_audit_log filters host-only rows for non-hosts.",
    guideStatus: "compact_only",
    evidenceStatus: "source_read_only",
    batch: "host_operations",
    notes:
      "PART 1 audit: read-only surface, ownership enforced entirely by RLS on underlying tables.",
  }),
  entry({
    id: "host-session-arena",
    scope: "host_operator",
    routePattern: "/sessions/$sessionId/arena",
    parentRoute: "/sessions/$sessionId",
    title: "Arena (Live Scoring)",
    category: "Host Operations",
    classification: "contextual_child",
    hostClassification: "host_contextual",
    allowedRoles: ["host", "scorekeeper", "admin", "participant"],
    founderPurpose:
      "Live scoring surface. Score/clock state is host-entered until a competition source is wired. Honours, never Kotam.",
    exactInputSources: [
      "sessions (host_id ownership + finalized_at read)",
      "session_match_state (score/clock rows; finalized_at column; FOR UPDATE lock during finalize)",
      "session_game_log (per-game score/rotation events)",
      "session_arena_finalization_audit (append-only actor history written atomically with finalize)",
    ],
    actions: [
      "getArenaState (read)",
      "startClock / pauseClock / resumeClock / resetClock (write; canControl-gated)",
      "adjustScore (write; canControl-gated)",
      "endGameAndRotate (write; canControl-gated)",
      "setArenaConfig (write; canControl-gated)",
      "getArenaMatchRecords (read)",
      "finalizeSessionArena → arena_finalize_atomic RPC (write; host-only via sessions.host_id; atomic finalized_at transition + audit row; idempotent no-op on repeat)",
    ],
    actionTrace: "traced",
    auditDestination:
      "session_arena_finalization_audit — one row per real finalized_at NULL→timestamp transition, written in the same transaction as the session_match_state update. Repeated finalize returns {noop:true} and writes NO audit row. Score/clock/rotation writes are NOT audited here — those live in session_game_log as their own operational history.",
    dangerousActions: [
      "resetClock (clears scores and restarts clock; no audit; NOT reversible from UI)",
      "endGameAndRotate (writes final result for the current game into session_game_log)",
      "finalizeSessionArena (sets sessions/match_state finalized_at; downstream MVP banking + leaderboard increments + participant notifications fire once, gated by !alreadyFinalized flag; NOT rewound by any current server fn)",
    ],
    rollbackOrRecovery:
      "No rollback surface for finalize — finalized_at is one-way. Repeat calls are safe no-ops. Score corrections after finalize require a support/DB path, not a route action. session_game_log rows are append-only and can be inspected as history.",
    privacyBoundary:
      "Route remains open to participants (participant-safe scoring mirror). Host-only Arena Operations guide is gated behind canControl === true (src/routes/sessions_.$sessionId.arena.tsx:727-749). Every write server fn (adjustScore/startClock/pauseClock/resumeClock/resetClock/endGameAndRotate/setArenaConfig/finalizeSessionArena) uses requireSupabaseAuth and re-checks host/scorekeeper ownership against sessions.host_id + public.session_scorekeepers. Host-Not-Playing (include_host=false) retains full Arena authority via sessions.host_id — no participant row required. arena_finalize_atomic is SECURITY DEFINER with search_path='', fully qualified, EXECUTE granted only to authenticated (revoked from PUBLIC/anon/service_role). session_arena_finalization_audit stores only session_id, actor_id (auth.uid()), scores, labels, game number — no PII, chat, or private metadata.",
    guideStatus: "compact_only",
    evidenceStatus: "source_read_only",
    batch: "host_operations",
    notes:
      "PART 5F closed: arena_finalize_atomic + session_arena_finalization_audit provide atomic finalized_at transition with actor history. Repeated finalize is a no-op ({noop:true}, no audit row, no duplicate MVP/leaderboard/notification side effects — gated by !alreadyFinalized in finalizeSessionArena). Arena score/clock events are NOT attendance and NOT payment and NOT QR — those remain independent truth surfaces. Arena finalization does NOT create official competition standings or Honours unless a competition source explicitly consumes it (none currently does). MVP banking (session_mvp_awards), leaderboard increments, and participant notifications fire once on the first successful finalize only. Host-Not-Playing retains Arena authority through sessions.host_id — no participant row required. No-show is NOT yet canonical truth; Arena finalize does not label absentees.",
  }),
  entry({
    id: "host-session-chat",
    scope: "host_operator",
    routePattern: "/sessions/$sessionId/chat",
    parentRoute: "/sessions/$sessionId",
    title: "Session Chat",
    category: "Host Operations",
    classification: "contextual_child",
    hostClassification: "participant_shared",
    allowedRoles: ["participant", "host", "admin"],
    founderPurpose: "Participant + host chat. Chat unlock is NEVER attendance truth.",
    exactInputSources: [
      "session_chat_messages",
      "session_chat_reactions",
      "session_chat_reads",
      "chat-media (storage)",
    ],
    actions: [
      "Insert session_chat_messages (RLS-gated by can_access_session_chat + NOT is_suspended)",
      "Insert/delete session_chat_reactions (RLS-gated)",
      "Upsert session_chat_reads (RLS-gated)",
      "Upload chat-media storage (RLS-gated)",
    ],
    actionTrace: "traced",
    auditDestination:
      "session_chat_moderation_audit (append-only). Each host moderation RPC (host_lock_chat, host_unlock_chat, host_end_chat, host_pin_message, host_delete_message) writes exactly one audit row in the same transaction as the state change. Normal messages/reactions/reads are NOT audited — they are their own operational history. Message body/media URLs are never copied into the audit row.",
    privacyBoundary:
      "Participant-shared. beforeLoad = requireAuthClient(). Component then computes canAccess = (auth uid === host_id) OR (session_participants.status IN ('joined','attended')) at src/routes/sessions_.$sessionId.chat.tsx:265-275 and sets `allowed` state. Host chat moderation authority derives from sessions.host_id (is_session_host), NOT from a participant row — Host-Not-Playing sessions (include_host=false, no host participant row) retain full moderation control. All chat writes are RLS-gated by public.can_access_session_chat. Audit reads are host-or-staff only.",
    guideStatus: "compact_only",
    evidenceStatus: "source_read_only",
    batch: "host_operations",
    notes:
      "PART 5D closed: host chat moderation RPCs write session_chat_moderation_audit atomically with the state change (search_path='', fully qualified, FOR UPDATE lock, no-op short-circuit, no message body stored). Author self-deletes are not audited. service_role EXECUTE revoked from all five chat moderation RPCs — every production caller runs through requireSupabaseAuth. PART 5E closed: host_moderate_participant and host_revoke_qr write session_participant_moderation_audit atomically (actor from auth.uid(), host authority via sessions.host_id, prev/new state captured, revoked_nonce_count only, never nonce values, no reason free-text copied). QR revoke is prospective-only: completed attendance/scan history is never rewritten. service_role EXECUTE revoked from both participant RPCs — sole production callers are moderateParticipant/revokeParticipantQr server fns in src/lib/payments-flow.functions.ts, both using requireSupabaseAuth. Block action's payment rejection does not currently write payment_audit_logs — recorded as source gap; no invented audit row.",
  }),
];

// ---------------------------------------------------------------------------
// Resolver: match a pathname (+ optional search-param state) to a registry
// entry. Supports $param dynamic segments and search-param-tagged patterns
// like `/admin/users?tab=live` or `/admin/users?sheet=overview`.
// Hash anchors are treated as legacy/retired and never matched.
// ---------------------------------------------------------------------------
function splitPattern(pattern: string): { path: string; query: string | null } {
  const noHash = pattern.split("#")[0];
  const qIdx = noHash.indexOf("?");
  if (qIdx < 0) return { path: noHash, query: null };
  return { path: noHash.slice(0, qIdx), query: noHash.slice(qIdx + 1) };
}

function patternToRegex(pattern: string): RegExp {
  const { path } = splitPattern(pattern);
  const escaped = path
    .split("/")
    .map((seg) => (seg.startsWith("$") ? "[^/]+" : seg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))
    .join("/");
  return new RegExp("^" + escaped + "/?$");
}

function parseQuery(q: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!q) return out;
  for (const pair of q.split("&")) {
    if (!pair) continue;
    const [k, v = ""] = pair.split("=");
    out[decodeURIComponent(k)] = decodeURIComponent(v);
  }
  return out;
}

const REGISTRY_INDEX = ADMIN_OPERATIONS_REGISTRY.filter((e) => !e.routePattern.includes("#")).map(
  (e) => {
    const { path, query } = splitPattern(e.routePattern);
    return {
      entry: e,
      path,
      regex: patternToRegex(e.routePattern),
      query: parseQuery(query),
      hasQuery: !!query,
    };
  },
);

export type AdminSearchState = Record<string, string | number | boolean | undefined | null>;

// -- PCC canonical validators (single source of truth for resolver + route file)
export const PCC_TAB_VALUES = ["directory", "live", "atlas", "insights"] as const;
export type PccTab = (typeof PCC_TAB_VALUES)[number];
export const PCC_SHEET_VALUES = [
  "overview",
  "activity",
  "sessions",
  "payments",
  "support",
  "errors",
  "safety",
  "roles",
  "lifecycle",
] as const;
export type PccSheet = (typeof PCC_SHEET_VALUES)[number];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isValidUuid(s: string | undefined | null): s is string {
  return !!s && UUID_RE.test(s);
}
export function isValidPccTab(s: string | undefined | null): s is PccTab {
  return !!s && (PCC_TAB_VALUES as readonly string[]).includes(s);
}
export function isValidPccSheet(s: string | undefined | null): s is PccSheet {
  return !!s && (PCC_SHEET_VALUES as readonly string[]).includes(s);
}

export function resolveAdminRoute(
  pathname: string,
  search?: AdminSearchState,
): AdminRouteEntry | null {
  // Accept an optional full URL/pathname+query string.
  const [rawPath, rawQuery] = pathname.split("?");
  const pathOnly = rawPath.split("#")[0];
  const searchMap: Record<string, string> = { ...parseQuery(rawQuery ?? null) };
  if (search) {
    for (const [k, v] of Object.entries(search)) {
      if (v !== undefined && v !== null) searchMap[k] = String(v);
    }
  }

  // --- 0. Canonical /admin/users deterministic resolver (PCC).
  //     Priority: valid userId+sheet  >  valid tab  >  parent.
  //     A `sheet` without a valid `userId` NEVER resolves to a PCC sheet entry.
  if (pathOnly === "/admin/users") {
    const userId = isValidUuid(searchMap.userId) ? searchMap.userId : undefined;
    const sheet = isValidPccSheet(searchMap.sheet) ? searchMap.sheet : undefined;
    const tab = isValidPccTab(searchMap.tab) ? searchMap.tab : undefined;

    if (userId && sheet) {
      const sheetEntry = REGISTRY_INDEX.find((r) => r.entry.id === `pcc-${sheet}`);
      if (sheetEntry) return sheetEntry.entry;
    }
    if (tab) {
      const tabEntry = REGISTRY_INDEX.find(
        (r) => r.hasQuery && r.path === "/admin/users" && r.query.tab === tab,
      );
      if (tabEntry) return tabEntry.entry;
    }
    // Fallback: parent /admin/users. Explicitly IGNORE sheet-without-userId
    // and invalid tab values — sanitized to parent, not to a false PCC entry.
    const parent = REGISTRY_INDEX.find(
      (r) => !r.hasQuery && r.entry.routePattern === "/admin/users",
    );
    return parent?.entry ?? null;
  }

  // 1. Contextual match for non-PCC paths: score by matched-key count,
  //    require all registered keys to match, then prefer more-specific.
  if (Object.keys(searchMap).length > 0) {
    const contextual = REGISTRY_INDEX.filter((r) => r.hasQuery && r.regex.test(pathOnly))
      .filter((r) => Object.entries(r.query).every(([k, v]) => searchMap[k] === v))
      .sort((a, b) => Object.keys(b.query).length - Object.keys(a.query).length);
    if (contextual[0]) return contextual[0].entry;
  }

  // 2. Exact path match on non-contextual entries.
  const exact = REGISTRY_INDEX.find((r) => !r.hasQuery && r.entry.routePattern === pathOnly);
  if (exact) return exact.entry;

  // 3. Regex match (dynamic segments) on non-contextual entries.
  const matches = REGISTRY_INDEX.filter((r) => !r.hasQuery && r.regex.test(pathOnly)).sort(
    (a, b) => b.entry.routePattern.length - a.entry.routePattern.length,
  );
  return matches[0]?.entry ?? null;
}

export function findEntryById(id: string): AdminRouteEntry | null {
  return ADMIN_OPERATIONS_REGISTRY.find((e) => e.id === id) ?? null;
}

export function canonicalRouteFor(pathname: string): string | null {
  const e = resolveAdminRoute(pathname);
  return e?.canonicalRoute ?? null;
}

export function breadcrumbTrail(pathname: string): AdminRouteEntry[] {
  const trail: AdminRouteEntry[] = [];
  let cursor = resolveAdminRoute(pathname);
  const seen = new Set<string>();
  while (cursor && !seen.has(cursor.id)) {
    trail.unshift(cursor);
    seen.add(cursor.id);
    cursor = cursor.parentRoute ? resolveAdminRoute(cursor.parentRoute) : null;
  }
  return trail;
}

// ---------------------------------------------------------------------------
// Registry integrity check — pure, no I/O. Used by the coverage scanner.
// ---------------------------------------------------------------------------
export interface CoverageReport {
  registryCount: number;
  reachableCount: number;
  sidebarPaths: string[];
  quickActionPaths: string[];
  sidebarWithoutRegistry: string[];
  sidebarUnresolvedRoute: string[];
  quickActionUnresolvedRoute: string[];
  quickActionRedirectDuplicated: string[];
  duplicateCanonical: string[];
  contextualChildrenWithoutParent: string[];
  redirectsWithoutCanonical: string[];
  unverifiedSource: string[];
  unverifiedActionTrace: string[];
  guideNotStarted: string[];
  /** Registry entries whose routePattern encodes URL search-param state (?tab=…). */
  contextualSearchParamEntries: string[];
  /** Registry entries whose routePattern still uses a hash anchor (retired / illegal). */
  retiredHashAnchors: string[];
  /** Contextual PCC sub-surfaces registered under /admin/users. */
  /** Contextual PCC sub-surfaces registered under /admin/users. */
  pccContextualEntries: string[];
  /** PCC entries resolved via ?tab=<valid tab>. */
  pccContextualByTab: string[];
  /** PCC entries resolved via userId+sheet (Player Command Sheet tabs). */
  pccContextualBySheet: string[];
  /** Registry entry id returned for `?sheet=<valid>` WITHOUT a valid userId (proves fallback). */
  sheetWithoutUserFallbackEntryId: string | null;
  /** Registry entry id returned for `?tab=<garbage>` (proves fallback). */
  invalidTabFallbackEntryId: string | null;
  guideStatusCounts: Record<GuideStatus, number>;
  byClassification: Record<Classification, string[]>;
  byBatch: Record<string, string[]>;
  /** Host-operator scope totals (separate from /admin — never mixed). */
  hostOperations: {
    registryCount: number;
    guideStatusCounts: Record<GuideStatus, number>;
    unverifiedSource: string[];
    unverifiedActionTrace: string[];
    byHostClassification: Record<HostClassification, string[]>;
    entries: Array<{
      id: string;
      routePattern: string;
      title: string;
      hostClassification: HostClassification | "unspecified";
      sourceCategory: SourceCategory;
      actionTrace: ActionTrace;
      guideStatus: GuideStatus;
      evidenceStatus: EvidenceStatus;
    }>;
  };
}

export function buildCoverageReport(reachableAdminRoutes: readonly string[]): CoverageReport {
  const registryCount = ADMIN_OPERATIONS_REGISTRY.filter((e) => e.scope === "admin").length;
  const adminEntries = ADMIN_OPERATIONS_REGISTRY.filter((e) => e.scope === "admin");
  const hostEntries = ADMIN_OPERATIONS_REGISTRY.filter((e) => e.scope === "host_operator");

  const sidebarWithoutRegistry = ADMIN_SIDEBAR_PATHS.filter((p) => !resolveAdminRoute(p));
  const sidebarUnresolvedRoute = ADMIN_SIDEBAR_PATHS.filter(
    (p) => !reachableAdminRoutes.includes(p),
  );
  const quickActionUnresolvedRoute = ADMIN_QUICK_ACTION_PATHS.filter(
    (p) => !reachableAdminRoutes.includes(p),
  );

  // Duplicate-canonical, contextual/redirect integrity, and unverified/guide
  // sweeps are scoped to admin entries so /admin totals stay unchanged.
  const seen = new Map<string, string[]>();
  adminEntries.forEach((e) => {
    const arr = seen.get(e.canonicalRoute) ?? [];
    arr.push(e.id);
    seen.set(e.canonicalRoute, arr);
  });
  const duplicateCanonical = Array.from(seen.entries())
    .filter(([, ids]) => ids.length > 1)
    .map(([canon, ids]) => `${canon} → ${ids.join(", ")}`);

  const contextualChildrenWithoutParent = adminEntries
    .filter((e) => e.classification === "contextual_child")
    .filter((e) => !e.parentRoute || !resolveAdminRoute(e.parentRoute))
    .map((e) => e.id);

  const redirectsWithoutCanonical = adminEntries
    .filter((e) => e.classification === "redirect")
    .filter((e) => e.canonicalRoute === e.routePattern || !resolveAdminRoute(e.canonicalRoute))
    .map((e) => e.id);

  const quickActionRedirectDuplicated = ADMIN_QUICK_ACTION_PATHS.filter((p) => {
    const e = resolveAdminRoute(p);
    return e?.classification === "redirect";
  });

  const unverifiedSource = adminEntries
    .filter((e) => e.sourceCategory === "unverified")
    .map((e) => e.id);
  const unverifiedActionTrace = adminEntries
    .filter((e) => e.actionTrace === "unverified")
    .map((e) => e.id);
  const guideNotStarted = adminEntries
    .filter((e) => e.guideStatus === "not_started")
    .map((e) => e.id);

  const byClassification = {} as Record<Classification, string[]>;
  adminEntries.forEach((e) => {
    (byClassification[e.classification] ||= []).push(e.id);
  });

  const byBatch: Record<string, string[]> = {};
  adminEntries.forEach((e) => {
    const k = String(e.batch);
    (byBatch[k] ||= []).push(e.id);
  });

  const contextualSearchParamEntries = adminEntries
    .filter((e) => e.routePattern.includes("?"))
    .map((e) => e.id);
  const retiredHashAnchors = adminEntries
    .filter((e) => e.routePattern.includes("#"))
    .map((e) => e.id);
  const pccContextualEntries = adminEntries
    .filter((e) => e.parentRoute === "/admin/users" && e.classification === "contextual_child")
    .map((e) => e.id);
  const pccContextualByTab = adminEntries
    .filter((e) => e.routePattern.startsWith("/admin/users?tab="))
    .map((e) => e.id);
  const pccContextualBySheet = adminEntries.filter((e) => e.id.startsWith("pcc-")).map((e) => e.id);
  // Prove invalid-state fallback behavior.
  const sheetWithoutUserFallbackEntryId =
    resolveAdminRoute("/admin/users", { sheet: "overview" })?.id ?? null;
  const invalidTabFallbackEntryId =
    resolveAdminRoute("/admin/users", { tab: "not-a-tab" })?.id ?? null;

  const guideStatusCounts: Record<GuideStatus, number> = {
    not_started: 0,
    compact_only: 0,
    full_guide: 0,
    intentionally_excluded: 0,
  };
  adminEntries.forEach((e) => {
    guideStatusCounts[e.guideStatus]++;
  });

  // -------- Host-operator scope (separate totals; never mixed with admin). --
  const hostGuideStatusCounts: Record<GuideStatus, number> = {
    not_started: 0,
    compact_only: 0,
    full_guide: 0,
    intentionally_excluded: 0,
  };
  const byHostClassification = {} as Record<HostClassification, string[]>;
  hostEntries.forEach((e) => {
    hostGuideStatusCounts[e.guideStatus]++;
    if (e.hostClassification) {
      (byHostClassification[e.hostClassification] ||= []).push(e.id);
    }
  });
  const hostOperations: CoverageReport["hostOperations"] = {
    registryCount: hostEntries.length,
    guideStatusCounts: hostGuideStatusCounts,
    unverifiedSource: hostEntries.filter((e) => e.sourceCategory === "unverified").map((e) => e.id),
    unverifiedActionTrace: hostEntries
      .filter((e) => e.actionTrace === "unverified")
      .map((e) => e.id),
    byHostClassification,
    entries: hostEntries.map((e) => ({
      id: e.id,
      routePattern: e.routePattern,
      title: e.title,
      hostClassification: e.hostClassification ?? "unspecified",
      sourceCategory: e.sourceCategory,
      actionTrace: e.actionTrace,
      guideStatus: e.guideStatus,
      evidenceStatus: e.evidenceStatus,
    })),
  };

  return {
    registryCount,
    reachableCount: reachableAdminRoutes.length,
    sidebarPaths: [...ADMIN_SIDEBAR_PATHS],
    quickActionPaths: [...ADMIN_QUICK_ACTION_PATHS],
    sidebarWithoutRegistry,
    sidebarUnresolvedRoute,
    quickActionUnresolvedRoute,
    quickActionRedirectDuplicated,
    duplicateCanonical,
    contextualChildrenWithoutParent,
    redirectsWithoutCanonical,
    unverifiedSource,
    unverifiedActionTrace,
    guideNotStarted,
    contextualSearchParamEntries,
    retiredHashAnchors,
    pccContextualEntries,
    pccContextualByTab,
    pccContextualBySheet,
    sheetWithoutUserFallbackEntryId,
    invalidTabFallbackEntryId,
    guideStatusCounts,
    byClassification,
    byBatch,
    hostOperations,
  };
}

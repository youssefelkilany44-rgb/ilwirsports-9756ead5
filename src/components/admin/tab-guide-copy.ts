/**
 * Plain-language copy for the dismissible info banner shown at the top of each
 * major admin tab. Edit text here — components stay untouched.
 *
 * Keep summaries to 2-3 short sentences. Highlight the most common action.
 */

export type TabGuideKey =
  | "dashboard"
  | "analytics"
  | "users"
  | "players"
  | "live-pulse"
  | "growth-atlas"
  | "city-panel"
  | "showcase-globe"
  | "showcase-mode"
  | "roles"
  | "store"
  | "orders"
  | "payments"
  | "notifications"
  | "campaigns"
  | "venues"
  | "support"
  | "reports"
  | "errors"
  | "audit-log"
  | "diagnostics";

export interface TabGuideCopy {
  title: string;
  summary: string;
  bullets?: string[];
}

export const TAB_GUIDES: Record<TabGuideKey, TabGuideCopy> = {
  dashboard: {
    title: "Dashboard",
    summary:
      "A calm, at-a-glance view of platform health: active users, sessions, revenue and recent activity. Use it as your daily starting point before drilling into a specific tab.",
    bullets: ["Most common action: scan recent activity, then jump to the relevant tab."],
  },
  analytics: {
    title: "Analytics",
    summary:
      "Track onboarding funnel health, sport selection, and conversion events. Use the backfill controls only when you need to recompute historical events after a schema change.",
    bullets: [
      "Numbers refresh in real-time as users interact.",
      "Enable the debug overlay to see analytics events fire in the app.",
    ],
  },
  users: {
    title: "Users",
    summary:
      "Authoritative directory of every authenticated user. Filters narrow by name, city, signup window, or active suspension.",
    bullets: [
      "Row actions write to user_suspensions / user_roles and emit admin_audit_log entries.",
      "Open the drawer for sessions, clubs, orders, reports, and notification opt-in status.",
      "Role mutations reuse the same server functions as /admin/roles.",
    ],
  },
  roles: {
    title: "Roles & invites",
    summary:
      "Grant or revoke staff roles (admin, moderator, store_manager, tournament_manager) and create invite links for new staff. Roles control access to every protected admin tab.",
    bullets: [
      "Granting a role takes effect on the user's next page load.",
      "Use invites for users who don't have an account yet — the link signs them up with the role attached.",
    ],
  },
  store: {
    title: "Store",
    summary:
      "Manage the entire commerce surface: products, collections, homepage, deployments, and analytics. Changes are staged first and published via the Store Versions tab.",
    bullets: [
      "Use Store Preview to QA the customer experience without affecting live shoppers.",
      "Every change is captured in Store Audit for rollback.",
    ],
  },
  orders: {
    title: "Orders",
    summary:
      "Every store and session order across the platform with status, fulfillment, and payment links. Use filters at the top to focus on pending, paid, refunded, or cancelled orders.",
    bullets: ["Click an order to inspect line items, shipping, and the payment trail."],
  },
  payments: {
    title: "Manual payments review",
    summary:
      "Approve or reject DuitNow / manual transfer receipts uploaded by players. Approval unlocks their session join; rejection notifies the player with a reason.",
    bullets: ["Always cross-check the receipt amount against the order total before approving."],
  },
  notifications: {
    title: "Push notifications",
    summary:
      "Send transactional and broadcast push notifications via FCM. Use the Campaign Center for scheduled or segmented sends, and Delivery Monitoring to debug undelivered messages.",
    bullets: [
      "Test on a single device before broadcasting platform-wide.",
      "Deep links require the Deep-Link Tester to validate routing.",
    ],
  },
  venues: {
    title: "Venues",
    summary:
      "The venue catalog used by Sessions and Discover. Approve community submissions, feature top venues and edit details that appear in the picker.",
    bullets: ["Most common action: approve a pending venue or toggle Featured."],
  },
  support: {
    title: "Support inbox",
    summary:
      "Conversations from members who tapped Help. Reply, escalate or close threads — replies are delivered as DMs and email.",
    bullets: ["Most common action: respond to the oldest open thread."],
  },
  reports: {
    title: "Moderation workflow",
    summary:
      "Open → Reviewing → Resolved/Dismissed. Severity is auto-derived from the report's reason text; treat Critical as same-day.",
    bullets: [
      "Click a row to expand the reported content and the reporter's note.",
      "Use type and status filters to focus a queue; pagination is 20/page.",
      "Bulk resolve/dismiss writes one row at a time via the same server function as single actions.",
    ],
  },
  players: {
    title: "Player Command Center",
    summary:
      "Know every player, support them in context, protect the community, and grow ILWIR with real data. Directory, Live, Growth Atlas and Insights all share one source of truth — profiles + user_presence + user_roles + user_suspensions.",
    bullets: [
      "Online now = presence heartbeat in the last 5 minutes. Active (7d) is a separate metric.",
      "Row click opens the in-admin Player Command Sheet — public profile is an overflow action, not the default.",
      "Suspend / lift, role changes and outreach reuse existing server functions with audit rows.",
    ],
  },
  errors: {
    title: "Client Errors",
    summary:
      "Grouped occurrences from client_errors, RLS-gated to admin readers. Deep-linkable via ?userId= for per-player forensics from the Command Sheet.",
    bullets: [
      "Filter by route, user, session or free-text message; date range defaults to last 7 days.",
      "Rows never expose secrets or raw payload data — only safe surface fields.",
    ],
  },
  campaigns: {
    title: "Campaign Center",
    summary:
      "Broadcast and segmented FCM/email campaigns. Reuse for per-player outreach via the tokens audience — never a second marketing tool.",
    bullets: [
      "Always preview audience count before dispatching.",
      "Respect notification preferences, quiet hours and category caps.",
    ],
  },
  "audit-log": {
    title: "Audit Log",
    summary:
      "Immutable record of every privileged staff action written by server functions. Use it to trace who did what and when for suspensions, role changes and lifecycle events.",
    bullets: [
      "Rows are append-only. Any missing entry means the action bypassed the audited path.",
    ],
  },
  diagnostics: {
    title: "Diagnostics",
    summary:
      "Read-only inspection surfaces for debugging platform health. Data may be sampled, cached, provider-reported or manually maintained — see each panel's badge for exact source and freshness.",
    bullets: ["Never treat an empty diagnostics panel as a healthy result."],
  },
  "live-pulse": {
    title: "Live Player Pulse",
    summary:
      "Real player movement, presence and operational attention. Composed live from immutable source rows: profiles + profiles.onboarded_at + session_participants + support_messages (player-authored) + payment_audit_logs + user_suspensions (+ reports for admin/moderator). No synthetic events, no repeat firings from unchanged state.",
    bullets: [
      "Freshness: polling every 30 seconds. Realtime is not falsely labelled Live.",
      "Online now = user_presence.last_seen_at within the last 5 minutes (green dot exclusive to this). Active 7d = presence in the last 7 days.",
      "Onboarding completed uses profiles.onboarded_at, written once on incomplete→complete transition. A later profile edit cannot re-emit the event. Legacy completed profiles show 'Completion time unavailable for legacy profile' and do not fire recent events.",
      "First session joined / First attendance = earliest ever per player. Ongoing later activity is labelled 'Joined a session' / 'Checked in to a session' — never a second 'first'.",
      "Player requested support requires a player-authored support_messages row. Staff-created empty threads and staff replies are excluded.",
      "Payment attention uses payment_audit_logs transitions with stable ids. A pending row that never changes cannot repeat as a fresh event every poll. Pending aggregate is a separate metric.",
      "Scope defaults to eligible real players. Internal, Test, Needs classification and orphaned accounts are excluded unless you toggle Include internal/test.",
      "Empty means no eligible real-player events in the window — not a health issue.",
      "Audited: opening a player from a pulse row records the same admin_audit_log breadcrumb as directory access.",
    ],
  },
  "growth-atlas": {
    title: "Growth Atlas — Operations Map",
    summary:
      "City-level aggregate of ILWIR reach. Real-player-only source data — no fake markers, no fake arcs, no invented cities, no IP inference.",
    bullets: [
      "Source: profiles.city (user-entered) + user_presence + account_classifications. Rows with NULL/empty city are bucketed as 'Location not available' and never mapped to an inferred city.",
      "Operations privacy threshold: cities with fewer than 3 eligible real players are hidden by name (staff aggregate view only).",
      "Never exposes exact home coordinates or individual-player markers.",
      "Empty = no city aggregates cleared the privacy threshold yet, not a fault.",
      "Click a city to open the City Operations Panel, then jump into Directory filtered by that city.",
    ],
  },
  "city-panel": {
    title: "City Operations Panel",
    summary:
      "Aggregate operational metrics for a single city. Real players only by default, no names, no exact locations.",
    bullets: [
      "Source: same aggregate query as the Atlas — profiles.city + user_presence + support_threads.",
      "Online now uses the same 5-minute presence heartbeat rule as everywhere else.",
      "Support and safety counters are gated to admin/moderator roles.",
      "Directory jump preserves the Player Command Center URL state (?tab=directory&city=…).",
    ],
  },
  "showcase-globe": {
    title: "Showcase Globe",
    summary:
      "Secondary visual mode of Growth Atlas. Uses only truthful eligible aggregate data. If real data is insufficient, an honest empty state is shown — no fake activity.",
    bullets: [
      "Reduced-motion safe. No auto-looping arcs or fake growth animation.",
      "Screenshot-safe framing: no names, no exact timestamps, no cities below the Showcase threshold.",
    ],
  },
  "showcase-mode": {
    title: "Showcase Mode",
    summary:
      "Screenshot / social-safe view of ILWIR reach. Identities, exact timestamps, support / error / payment / safety detail, and internal/test/orphaned accounts are hidden. Cities below the Showcase privacy threshold are bucketed into aggregate totals only.",
    bullets: [
      "Data source remains identical to the Operations Map — only the presentation is redacted.",
      "Showcase privacy threshold = 5 eligible real players per city. Lower-count cities are never named or singled out.",
      "This is an ILWIR privacy design rule, not a legal certification.",
      "Never claim Live, Verified, Global or Active unless the underlying source proves it.",
      "Numbers reflect eligible real players only.",
    ],
  },
};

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
};

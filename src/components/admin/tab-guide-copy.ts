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
  | "roles"
  | "store"
  | "orders"
  | "payments"
  | "notifications"
  | "venues"
  | "support"
  | "reports";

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
      "Trends across signups, sessions, orders and engagement over time. Filter by date range and export CSVs for deeper reporting.",
    bullets: ["Most common action: pick a date range and export a CSV."],
  },
  users: {
    title: "Users",
    summary:
      "Find any member, view their profile, sessions, orders and reports. Suspend abusive accounts or grant/revoke roles from the detail drawer.",
    bullets: ["Most common action: search a user, open the drawer, take action."],
  },
  roles: {
    title: "Roles",
    summary:
      "Grant or revoke staff-level roles (admin, moderator, support). Changes are written to the user_roles table and audit-logged.",
    bullets: ["Most common action: grant a role to a verified teammate."],
  },
  store: {
    title: "Store",
    summary:
      "Manage products, collections, the storefront homepage and store-level analytics. Use the sub-tabs to edit catalog content; new orders appear under Orders.",
    bullets: ["Most common action: publish a new product or update a featured collection."],
  },
  orders: {
    title: "Orders",
    summary:
      "Every customer order with payment, fulfilment and shipping status. Open an order to refund, mark as shipped or contact the buyer.",
    bullets: ["Most common action: mark paid orders as shipped."],
  },
  payments: {
    title: "Payments",
    summary:
      "Inbound payments across the platform — orders, session deposits and refunds. Use it to reconcile transactions and investigate failed charges.",
    bullets: ["Most common action: open a payment to verify or refund."],
  },
  notifications: {
    title: "Notifications",
    summary:
      "Push, in-app and email notifications. Send a one-off broadcast, manage campaigns and verify Firebase delivery status from one place.",
    bullets: ["Most common action: send a targeted broadcast or campaign."],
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
    title: "Reports",
    summary:
      "User-submitted reports about sessions, profiles, comments and DMs. Triage by severity, expand the reported content and resolve or dismiss with a note.",
    bullets: ["Most common action: resolve open reports with moderator notes."],
  },
};

/**
 * Notification Event Registry — the single source of truth for every
 * transactional event the app can fire through `notifyUsers`.
 *
 * The admin "Notification Events" doc table on
 * /admin/notifications/monitoring renders directly from this list. As you
 * wire each call site in follow-up prompts, add a row here so the registry
 * stays the authoritative coverage matrix.
 *
 * Pure data — no imports, no side effects — so it is safe to read from both
 * client (admin UI) and server (notify pipeline).
 */
import type { NotifyCategory } from "./notify.server";

export type NotificationEvent = {
  /** Stable machine name. Use as the `event` param to notifyUsers. */
  event: string;
  /** Human-readable label for the admin doc table. */
  label: string;
  /** Per-channel preference column on profiles_private. */
  category: NotifyCategory;
  /** Trigger source — file path or module that fires the event. */
  source: string;
  /** Recipient role description (host / participant / member / buyer …). */
  recipient: string;
  /** Push delivery enabled? */
  push: boolean;
  /** Template name to use when the user has zero active fcm_tokens.
   *  null = no email fallback (push-only). */
  emailTemplate: string | null;
  /** Conventional prefix for `dedupe_key`, e.g. "session_request_decided".
   *  notifyUsers builds the full key as `${dedupePrefix}:<entity>[:<state>]`.
   *  Used by the admin doc to compute last-fired via
   *  `dedupe_key LIKE '<prefix>:%'`. */
  dedupePrefix: string;
  /** Pattern for the deep-link URL the notification opens. */
  urlPattern: string;
  /** Wiring status — flip to "wired" when the call site is in place. */
  status: "wired" | "pending";
};

export const NOTIFICATION_EVENTS: NotificationEvent[] = [
  // -------- Sessions --------
  {
    event: "session_join_request_received",
    label: "Join request received",
    category: "sessions",
    source: "src/lib/sessions.functions.ts → requestSessionAccess",
    recipient: "Host",
    push: true,
    emailTemplate: null,
    dedupePrefix: "session_join_request",
    urlPattern: "/sessions/:sessionId/requests",
    status: "pending",
  },
  {
    event: "session_join_request_decided",
    label: "Join request approved / declined",
    category: "sessions",
    source: "src/lib/sessions.functions.ts → decideSessionAccess",
    recipient: "Requester",
    push: true,
    emailTemplate: null,
    dedupePrefix: "session_request_decided",
    urlPattern: "/sessions/:sessionId",
    status: "pending",
  },
  {
    event: "session_reminder_t3h",
    label: "Session reminder (T-3h)",
    category: "sessions",
    source: "src/routes/api.public.session-reminders.ts",
    recipient: "Participants",
    push: true,
    emailTemplate: null,
    dedupePrefix: "session_reminder_t3h",
    urlPattern: "/sessions/:sessionId",
    status: "pending",
  },
  {
    event: "session_cancelled",
    label: "Session cancelled",
    category: "sessions",
    source: "src/lib/sessions.functions.ts → cancelSession",
    recipient: "Participants",
    push: true,
    emailTemplate: null,
    dedupePrefix: "session_cancelled",
    urlPattern: "/sessions/:sessionId",
    status: "pending",
  },
  {
    event: "session_mvp_awarded",
    label: "MVP awarded",
    category: "achievements",
    source: "src/lib/mvp.functions.ts → finalizeMvp",
    recipient: "Winner",
    push: true,
    emailTemplate: null,
    dedupePrefix: "mvp_awarded",
    urlPattern: "/sessions/:sessionId",
    status: "pending",
  },

  // -------- Payments --------
  {
    event: "payment_receipt_decided",
    label: "Receipt approved / rejected",
    category: "general",
    source: "src/lib/payments-flow.functions.ts → reviewReceipt",
    recipient: "Payer",
    push: true,
    emailTemplate: null,
    dedupePrefix: "payment_receipt",
    urlPattern: "/sessions/:sessionId",
    status: "pending",
  },
  {
    event: "payment_received",
    label: "Payment received",
    category: "general",
    source: "src/lib/payments-flow.functions.ts → confirmPayment",
    recipient: "Host",
    push: true,
    emailTemplate: null,
    dedupePrefix: "payment_received",
    urlPattern: "/sessions/:sessionId",
    status: "pending",
  },

  // -------- Clubs --------
  {
    event: "club_announcement",
    label: "New club announcement",
    category: "clubs",
    source: "src/lib/clubs.functions.ts → postAnnouncement",
    recipient: "Members",
    push: true,
    emailTemplate: null,
    dedupePrefix: "club_announcement",
    urlPattern: "/clubs/:clubId",
    status: "pending",
  },
  {
    event: "club_member_joined",
    label: "New member joined",
    category: "clubs",
    source: "src/lib/clubs.functions.ts → joinClub",
    recipient: "Owner / admins",
    push: true,
    emailTemplate: null,
    dedupePrefix: "club_member_joined",
    urlPattern: "/clubs/:clubId/members",
    status: "pending",
  },

  // -------- Store --------
  {
    event: "order_paid",
    label: "Order paid",
    category: "general",
    source: "src/routes/api.public.webhooks.hitpay.ts",
    recipient: "Buyer",
    push: true,
    emailTemplate: null,
    dedupePrefix: "order_paid",
    urlPattern: "/orders/:orderId",
    status: "pending",
  },
  {
    event: "order_shipped",
    label: "Order shipped",
    category: "general",
    source: "src/lib/orders.functions.ts → updateOrderStatus",
    recipient: "Buyer",
    push: true,
    emailTemplate: null,
    dedupePrefix: "order_shipped",
    urlPattern: "/orders/:orderId",
    status: "pending",
  },
];

export function getEventByName(name: string): NotificationEvent | undefined {
  return NOTIFICATION_EVENTS.find((e) => e.event === name);
}

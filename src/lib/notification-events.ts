/**
 * Notification Event Registry — single source of truth for every
 * transactional event the app can fire through `notifyUsers`.
 *
 * Pure data — no imports, no side effects — safe to read from both client
 * (admin UI) and server (notify pipeline).
 *
 * `dedupePrefix` MUST match what the call site passes as the prefix of
 * `dedupeKey`; the admin doc derives last-fired via
 * `notification_history.dedupe_key LIKE '<prefix>:%'`.
 */
import type { NotifyCategory } from "./notify.server";

export type NotificationEvent = {
  event: string;
  label: string;
  category: NotifyCategory;
  source: string;
  recipient: string;
  push: boolean;
  emailTemplate: string | null;
  dedupePrefix: string;
  urlPattern: string;
  status: "wired" | "pending";
};

const FALLBACK = "event-notification";

export const NOTIFICATION_EVENTS: NotificationEvent[] = [
  // -------- Sessions --------
  {
    event: "session_join_request_received",
    label: "Join request received",
    category: "sessions",
    source: "src/lib/sessions.functions.ts → requestSessionAccess",
    recipient: "Host",
    push: true,
    emailTemplate: FALLBACK,
    dedupePrefix: "session_access_request",
    urlPattern: "/sessions/:sessionId/requests",
    status: "wired",
  },
  {
    event: "session_joined",
    label: "Player joined session",
    category: "sessions",
    source: "src/lib/sessions.functions.ts → joinSession",
    recipient: "Host",
    push: true,
    emailTemplate: FALLBACK,
    dedupePrefix: "session_joined",
    urlPattern: "/sessions/:sessionId",
    status: "wired",
  },
  {
    event: "session_waitlisted",
    label: "Player joined waitlist",
    category: "sessions",
    source: "src/lib/sessions.functions.ts → joinSession",
    recipient: "Host",
    push: true,
    emailTemplate: FALLBACK,
    dedupePrefix: "session_waitlisted",
    urlPattern: "/sessions/:sessionId",
    status: "wired",
  },
  {
    event: "session_join_request_decided",
    label: "Join request approved / declined",
    category: "sessions",
    source: "src/lib/sessions.functions.ts → decideSessionAccessRequest",
    recipient: "Requester",
    push: true,
    emailTemplate: FALLBACK,
    dedupePrefix: "session_access_decision",
    urlPattern: "/sessions/:sessionId",
    status: "wired",
  },
  {
    event: "session_reminder_t3h",
    label: "Session reminder (T-3h)",
    category: "sessions",
    source: "src/routes/api/public/hooks/session-reminders.ts (pg_cron every 5 min)",
    recipient: "Participants",
    push: true,
    emailTemplate: FALLBACK,
    dedupePrefix: "reminder",
    urlPattern: "/sessions/:sessionId",
    status: "wired",
  },
  {
    event: "session_cancelled",
    label: "Session cancelled",
    category: "sessions",
    source: "src/lib/sessions.functions.ts → cancelSession",
    recipient: "Participants",
    push: true,
    emailTemplate: FALLBACK,
    dedupePrefix: "session_cancelled",
    urlPattern: "/sessions/:sessionId",
    status: "wired",
  },
  {
    event: "session_mvp_awarded",
    label: "MVP awarded",
    category: "achievements",
    source: "src/lib/mvp.functions.ts → awardSessionMvp",
    recipient: "Winner",
    push: true,
    emailTemplate: FALLBACK,
    dedupePrefix: "mvp_award",
    urlPattern: "/sessions/:sessionId",
    status: "wired",
  },

  // -------- Payments --------
  {
    event: "payment_receipt_decided",
    label: "Receipt approved / rejected",
    category: "general",
    source: "src/lib/payments-flow.functions.ts → decidePayment",
    recipient: "Payer",
    push: true,
    emailTemplate: FALLBACK,
    dedupePrefix: "participant_payment",
    urlPattern: "/sessions/:sessionId",
    status: "wired",
  },
  {
    event: "payment_received",
    label: "Payment receipt submitted",
    category: "general",
    source: "src/lib/payments-flow.functions.ts → submitReceipt",
    recipient: "Host",
    push: true,
    emailTemplate: FALLBACK,
    dedupePrefix: "payment_received",
    urlPattern: "/sessions/:sessionId",
    status: "wired",
  },

  // -------- Clubs --------
  {
    event: "club_announcement",
    label: "New club announcement",
    category: "clubs",
    source: "src/lib/clubs.functions.ts → postAnnouncement",
    recipient: "Members",
    push: true,
    emailTemplate: FALLBACK,
    dedupePrefix: "club_announcement",
    urlPattern: "/clubs/:clubId",
    status: "wired",
  },
  {
    event: "club_member_joined",
    label: "New member joined",
    category: "clubs",
    source: "src/lib/clubs.functions.ts → joinClub",
    recipient: "Owner / admins",
    push: true,
    emailTemplate: FALLBACK,
    dedupePrefix: "club_member_joined",
    urlPattern: "/clubs/:clubId",
    status: "wired",
  },
  {
    event: "club_competition_published",
    label: "Club organized a new competition",
    category: "clubs",
    source:
      "src/lib/tournaments.functions.ts → createTournament / src/lib/leagues.functions.ts → createLeague (when club_id present)",
    recipient: "Members",
    push: true,
    emailTemplate: FALLBACK,
    dedupePrefix: "club_competition_published",
    urlPattern: "/clubs/:clubId",
    status: "pending",
  },

  // -------- Store --------
  {
    event: "order_paid",
    label: "Order paid",
    category: "general",
    source:
      "src/routes/api.public.webhooks.hitpay.ts + src/lib/admin.functions.ts → updateOrderStatus",
    recipient: "Buyer",
    push: true,
    emailTemplate: FALLBACK,
    dedupePrefix: "order_paid",
    urlPattern: "/orders/:orderId",
    status: "wired",
  },
  {
    event: "order_shipped",
    label: "Order shipped",
    category: "general",
    source: "src/lib/admin.functions.ts → updateOrderStatus",
    recipient: "Buyer",
    push: true,
    emailTemplate: FALLBACK,
    dedupePrefix: "order_shipped",
    urlPattern: "/orders/:orderId",
    status: "wired",
  },
  // -------- Flex Leagues --------
  {
    event: "flex_match_proposed",
    label: "Flex match proposed",
    category: "sessions",
    source: "src/lib/flex-leagues.functions.ts → proposeFlexMatch",
    recipient: "Opponent",
    push: true,
    emailTemplate: FALLBACK,
    dedupePrefix: "flex_match_proposed",
    urlPattern: "/leagues/:leagueId",
    status: "wired",
  },
  {
    event: "flex_match_accepted",
    label: "Flex match accepted",
    category: "sessions",
    source: "src/lib/flex-leagues.functions.ts → respondFlexMatch",
    recipient: "Proposer",
    push: true,
    emailTemplate: FALLBACK,
    dedupePrefix: "flex_match_accepted",
    urlPattern: "/leagues/:leagueId",
    status: "wired",
  },
  {
    event: "flex_match_declined",
    label: "Flex match declined",
    category: "sessions",
    source: "src/lib/flex-leagues.functions.ts → respondFlexMatch",
    recipient: "Proposer",
    push: true,
    emailTemplate: FALLBACK,
    dedupePrefix: "flex_match_declined",
    urlPattern: "/leagues/:leagueId",
    status: "wired",
  },
  {
    event: "flex_match_reported",
    label: "Flex match result reported",
    category: "sessions",
    source: "src/lib/flex-leagues.functions.ts → reportFlexResult",
    recipient: "Opponent",
    push: true,
    emailTemplate: FALLBACK,
    dedupePrefix: "flex_match_reported",
    urlPattern: "/leagues/:leagueId",
    status: "wired",
  },
  {
    event: "flex_match_confirmed",
    label: "Flex match confirmed",
    category: "sessions",
    source: "src/lib/flex-leagues.functions.ts → confirmFlexResult / resolveDispute",
    recipient: "Both players",
    push: true,
    emailTemplate: FALLBACK,
    dedupePrefix: "flex_match_confirmed",
    urlPattern: "/leagues/:leagueId",
    status: "wired",
  },
  {
    event: "flex_match_disputed",
    label: "Flex match disputed",
    category: "general",
    source: "src/lib/flex-leagues.functions.ts → disputeFlexResult",
    recipient: "Organizer",
    push: true,
    emailTemplate: FALLBACK,
    dedupePrefix: "flex_match_disputed",
    urlPattern: "/leagues/:leagueId/console",
    status: "wired",
  },
];

export function getEventByName(name: string): NotificationEvent | undefined {
  return NOTIFICATION_EVENTS.find((e) => e.event === name);
}

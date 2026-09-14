/**
 * Session notification matrix — maps a session-related notification `type`
 * (the string stored on `notification_history.type` / used by callers of
 * `notifyUsers`) to the `NotifyCategory` that gates its delivery through
 * `profiles_private.notif_<category>`.
 *
 * Keeping this in one place ensures every session flow (RSVP, reminders,
 * cancellations, MVP, host ops, invites) respects the correct preference
 * column and doesn't accidentally bypass a user's mute.
 */
import type { NotifyCategory } from "./notify.server";

/** All known session-related notification type strings and their category. */
export const SESSION_NOTIFICATION_MATRIX: Record<string, NotifyCategory> = {
  // Core lifecycle → notif_sessions
  session_created: "sessions",
  session_updated: "sessions",
  session_cancelled: "sessions",
  session_reminder_24h: "sessions",
  session_reminder_1h: "sessions",
  session_starting: "sessions",
  session_full: "sessions",
  session_spot_opened: "sessions",
  session_joined: "sessions",
  session_waitlisted: "sessions",
  session_left: "sessions",
  session_invite_accepted: "sessions",
  session_request_approved: "sessions",
  session_request_declined: "sessions",

  // Host-facing operational updates → notif_host_updates
  host_new_join: "host_updates",
  host_new_leave: "host_updates",
  host_payment_received: "host_updates",
  host_scan_completed: "host_updates",
  host_low_attendance: "host_updates",
  host_session_ready: "host_updates",

  // Chat / mentions inside a session
  session_chat_message: "messages",
  session_chat_mention: "mentions",

  // Post-match rewards
  session_mvp_awarded: "achievements",
  session_xp_awarded: "achievements",

  // Nearby session recommendations
  session_nearby_recommendation: "nearby",

  // Deen prompts tied to sessions (prayer overlap warnings, etc.)
  session_prayer_conflict: "deen",
} as const;

export function categoryForSessionType(type: string): NotifyCategory {
  return SESSION_NOTIFICATION_MATRIX[type] ?? "sessions";
}

/**
 * PII payload guard. Notification titles/bodies must never contain raw
 * emails, phone numbers, or auth tokens. This is enforced pre-send by
 * `notifyUsers` callers via `assertNoPii`.
 */
const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
const PHONE_RE = /(?:\+?\d[\s\-.]?){8,}\d/;
const TOKEN_RE =
  /\b(?:sk_|pk_|Bearer\s+[A-Za-z0-9\-._~+/=]{20,}|eyJ[A-Za-z0-9_\-]{20,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,})\b/;

export type PiiCheck = { ok: true } | { ok: false; reason: string; field: string };

export function checkNoPii(payload: {
  title?: string | null;
  body?: string | null;
  url?: string | null;
}): PiiCheck {
  const fields: Array<[string, string | null | undefined]> = [
    ["title", payload.title],
    ["body", payload.body],
    ["url", payload.url],
  ];
  for (const [field, value] of fields) {
    if (!value) continue;
    if (EMAIL_RE.test(value)) return { ok: false, field, reason: "contains_email" };
    if (PHONE_RE.test(value)) return { ok: false, field, reason: "contains_phone" };
    if (TOKEN_RE.test(value)) return { ok: false, field, reason: "contains_token" };
  }
  return { ok: true };
}

export function assertNoPii(payload: {
  title?: string | null;
  body?: string | null;
  url?: string | null;
}) {
  const r = checkNoPii(payload);
  if (!r.ok) throw new Error(`PII check failed (${r.reason} in ${r.field})`);
}

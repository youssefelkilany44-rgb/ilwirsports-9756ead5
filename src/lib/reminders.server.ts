/**
 * Spec 028 T094 — Central reminder idempotency keys + quiet-hours enforcement.
 *
 * Unifies deterministic idempotency keys and recipient-aware quiet-hours
 * evaluation across session reminders, session-review reminders, and
 * membership renewal reminders.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { isInQuietHours, QUIET_HOURS_TZ } from "@/lib/quiet-hours";

export {
  REVIEW_REMINDER_KEY_PREFIX,
  reviewReminderDedupeKey,
} from "@/lib/session-review/reminders";
export {
  runSessionReviewReminders,
  type ReviewReminderRunResult,
} from "@/lib/session-review/reminders.server";

export const DEFAULT_REMINDER_QUIET_START = "22:00:00";
export const DEFAULT_REMINDER_QUIET_END = "08:00:00";

export function reminderIdempotencyKey(
  domain: "session" | "session-email" | "membership" | "review",
  entityId: string,
  windowOrTier: string,
  userId: string,
): string {
  return `reminder:${domain}:${entityId}:${windowOrTier}:${userId}`;
}

export function membershipReminderIdempotencyKey(
  userId: string,
  tier: string,
  periodEndIso: string,
): string {
  return `mem-reminder:${userId}:${tier}:${periodEndIso}`;
}

export function safeReminderTimeZone(tz: string | null | undefined): string {
  if (!tz) return QUIET_HOURS_TZ;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: tz });
    return tz;
  } catch {
    return QUIET_HOURS_TZ;
  }
}

export function evaluateReminderQuietHours(
  pref: {
    notif_quiet_start?: string | null;
    notif_quiet_end?: string | null;
    reminder_timezone?: string | null;
  } | null | undefined,
  now: Date = new Date(),
): boolean {
  const start = pref?.notif_quiet_start || DEFAULT_REMINDER_QUIET_START;
  const end = pref?.notif_quiet_end || DEFAULT_REMINDER_QUIET_END;
  const tz = safeReminderTimeZone(pref?.reminder_timezone);
  return isInQuietHours(start, end, now, tz);
}

export async function isRecipientInReminderQuietHours(
  userId: string,
  now: Date = new Date(),
): Promise<boolean> {
  try {
    const { data, error } = await supabaseAdmin
      .from("profiles_private")
      .select("notif_quiet_start, notif_quiet_end, reminder_timezone")
      .eq("id", userId)
      .maybeSingle();
    if (error) return evaluateReminderQuietHours(null, now);
    return evaluateReminderQuietHours(data, now);
  } catch {
    return evaluateReminderQuietHours(null, now);
  }
}

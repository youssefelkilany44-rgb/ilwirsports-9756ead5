import { isInQuietHours, QUIET_HOURS_TZ } from "@/lib/quiet-hours";

export type PushCampaignPreferences = {
  notif_promos?: boolean | null;
  notif_drops?: boolean | null;
  notif_minimal_mode?: boolean | null;
  notif_quiet_start?: string | null;
  notif_quiet_end?: string | null;
  reminder_timezone?: string | null;
  [key: string]: unknown;
};

export type PushCampaignRecipientDecision =
  | { allowed: true; reason: "allowed" }
  | {
      allowed: false;
      reason: "preference_disabled" | "minimal_mode" | "quiet_hours" | "invalid_timezone" | "invalid_quiet_hours";
    };

const MINIMAL_MODE_CRITICAL_CATEGORIES = new Set(["messages", "mentions", "sessions"]);
const STORE_PROMO_CATEGORIES = new Set(["store", "drops"]);
const PROMO_CATEGORIES = new Set(["promo", "promos", ...STORE_PROMO_CATEGORIES]);
const LOCAL_TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?$/;

export function isPromotionalPushCategory(category: string | null | undefined): boolean {
  return category != null && PROMO_CATEGORIES.has(category);
}

/**
 * Keep campaign delivery aligned with the user's notification preferences.
 * Promotional campaigns require an explicit opt-in; missing or unreadable
 * preference rows must not turn into permission. Other categories retain the
 * app's existing missing-row behavior.
 */
export function evaluatePushCampaignRecipient(
  preferences: PushCampaignPreferences | null | undefined,
  category: string | null,
  now: Date = new Date(),
): PushCampaignRecipientDecision {
  if (isPromotionalPushCategory(category) && preferences?.notif_promos !== true) {
    return { allowed: false, reason: "preference_disabled" };
  }

  if (category && STORE_PROMO_CATEGORIES.has(category) && preferences?.notif_drops !== true) {
    return { allowed: false, reason: "preference_disabled" };
  }

  if (!preferences) return { allowed: true, reason: "allowed" };

  if (category && preferences[`notif_${category}`] === false) {
    return { allowed: false, reason: "preference_disabled" };
  }

  if (
    preferences.notif_minimal_mode === true &&
    category &&
    !MINIMAL_MODE_CRITICAL_CATEGORIES.has(category)
  ) {
    return { allowed: false, reason: "minimal_mode" };
  }

  const start = preferences.notif_quiet_start;
  const end = preferences.notif_quiet_end;
  if (!start || !end) return { allowed: true, reason: "allowed" };
  if (!LOCAL_TIME_PATTERN.test(start) || !LOCAL_TIME_PATTERN.test(end)) {
    return { allowed: false, reason: "invalid_quiet_hours" };
  }

  try {
    if (isInQuietHours(start, end, now, preferences.reminder_timezone ?? QUIET_HOURS_TZ)) {
      return { allowed: false, reason: "quiet_hours" };
    }
  } catch {
    // A malformed saved IANA zone must not make a direct FCM campaign bypass
    // the user's quiet-hours preference.
    return { allowed: false, reason: "invalid_timezone" };
  }

  return { allowed: true, reason: "allowed" };
}

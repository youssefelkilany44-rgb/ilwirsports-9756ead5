/** Spec036 R197: host composer != privileged event notification.
 * Pure and client-safe: hosts may request ordinary notices, but cancellation,
 * venue changes, schedule changes and weather emergencies are sent ONLY from
 * trusted server-side handlers after the actual event has been verified.
 */
export const HOST_COMPOSER_TEMPLATES = [
  "session-prep",
  "session-arrival",
  "check-in-open",
  "session-thank-you",
  "host-announcement",
  "ramadan-adjustment",
] as const;

export const SYSTEM_EVENT_TEMPLATES = [
  "session-cancelled",
  "session-rescheduled",
  "venue-update",
  "weather-alert",
] as const;

const HOST = new Set<string>(HOST_COMPOSER_TEMPLATES);
export function hostComposerMaySend(templateName: string): boolean {
  return HOST.has(templateName);
}

/** A retry cannot escalate permissions, resend delivered mail, or bypass
 * recipient suppression. "sent" only means queued: a later explicitly failed
 * provider receipt must exist for that case to be retryable.
 */
export function hostRetryMaySend(
  templateName: string,
  dispatchStatus: string,
  lastProviderStatus?: string | null,
): boolean {
  if (!hostComposerMaySend(templateName)) return false;
  if (dispatchStatus === "failed") return true;
  return dispatchStatus === "sent" &&
    (lastProviderStatus === "failed" || lastProviderStatus === "dlq");
}

export function sameCanonicalRecipient(input: string, recorded: string | null | undefined): boolean {
  const normalize = (v: string) => v.trim().toLowerCase();
  return !!recorded && normalize(input) === normalize(recorded);
}

/**
 * Notifications list filter helpers.
 * Extracted from src/routes/notifications.tsx so the classification
 * rules are unit-testable without rendering the route.
 */
export type FilterTab = "all" | "clubs" | "sessions" | "other";

export const CLUB_NOTIFICATION_KINDS = new Set<string>([
  "club_join_pending",
  "club_join_approved",
  "club_join_rejected",
  "club_renewal_due",
  "club_renewal_paid",
  "club_owner_transferred",
]);

export function isClubNotification(type: string | null | undefined): boolean {
  if (!type) return false;
  return CLUB_NOTIFICATION_KINDS.has(type) || type.startsWith("club_");
}

export function isSessionNotification(type: string | null | undefined): boolean {
  return !!type && type.startsWith("session_");
}

export function matchesFilter(
  type: string | null | undefined,
  filter: FilterTab,
): boolean {
  switch (filter) {
    case "all":
      return true;
    case "clubs":
      return isClubNotification(type);
    case "sessions":
      return isSessionNotification(type);
    case "other":
      return !isClubNotification(type) && !isSessionNotification(type);
  }
}

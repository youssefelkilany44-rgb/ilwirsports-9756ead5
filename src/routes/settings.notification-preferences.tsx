/**
 * Legacy /settings/notification-preferences route.
 *
 * The canonical notifications screen is /settings/notifications. We keep this
 * file so deep links from older builds (toasts, push notifications, emails)
 * still resolve, but it now just redirects.
 */
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/settings/notification-preferences")({
  beforeLoad: () => {
    throw redirect({ to: "/settings/notifications" });
  },
  head: () => ({
    meta: [
      { title: "Notification preferences · ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: () => null,
});

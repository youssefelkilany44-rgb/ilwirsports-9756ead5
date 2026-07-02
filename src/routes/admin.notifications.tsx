import { createFileRoute, redirect } from "@tanstack/react-router";

/**
 * Retired: the original page bypassed the audit-logged campaign center and
 * read from an orphaned `push_subscriptions` table. All traffic now lands on
 * the real Campaign Center (which uses fcm_tokens + writes admin_audit_log).
 */
export const Route = createFileRoute("/admin/notifications")({
  head: () => ({ meta: [{ title: "Push Notifications · ILWIR Admin" }] }),
  beforeLoad: () => {
    throw redirect({ to: "/admin/notifications/campaigns" as any });
  },
  component: () => null,
});

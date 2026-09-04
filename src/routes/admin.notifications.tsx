import { createFileRoute, redirect, Outlet } from "@tanstack/react-router";

/**
 * Retired INDEX page that is also the LAYOUT parent of every
 * `/admin/notifications/*` child (TanStack nests dot-files: the children
 * render inside this route's <Outlet/>).
 *
 * History of this exact bug (009 T035 re-probe, 2026-09-04): the redirect
 * below used to fire UNCONDITIONALLY, so opening /monitoring, /audit,
 * /sw-failures, /deep-link-tester or /campaigns/$id always landed on
 * /campaigns (and the null component gave children nowhere to render).
 * The redirect now fires ONLY for the exact index path; children pass
 * through to the <Outlet/>. The original page stays retired: it bypassed
 * the audit-logged campaign center and read an orphaned table.
 */
export const NOTIFICATIONS_INDEX_PATH = "/admin/notifications";
export const NOTIFICATIONS_HOME = "/admin/notifications/campaigns";

/** Null when the path is a nested child that must render; otherwise the redirect target. */
export function notificationsIndexRedirect(pathname: string): string | null {
  return pathname === NOTIFICATIONS_INDEX_PATH ? NOTIFICATIONS_HOME : null;
}

export const Route = createFileRoute("/admin/notifications")({
  head: () => ({ meta: [{ title: "Push Notifications · ILWIR Admin" }] }),
  beforeLoad: ({ location }) => {
    const target = notificationsIndexRedirect(location.pathname);
    if (target) throw redirect({ to: target as never });
  },
  component: () => <Outlet />,
});

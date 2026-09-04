import { describe, expect, it } from "vitest";
import {
  notificationsIndexRedirect,
  NOTIFICATIONS_HOME,
} from "@/routes/admin.notifications";

/**
 * 009 T035 — the notification-children hijack.
 *
 * Root cause (proven by routeTree.gen.ts `getParentRoute` + live trace):
 * `admin.notifications.tsx` is the LAYOUT parent of every
 * `/admin/notifications/*` child, and its beforeLoad redirected
 * UNCONDITIONALLY to /campaigns — so /monitoring, /audit, /sw-failures,
 * /deep-link-tester and /campaigns/$id could never render. The live trace
 * showed /monitoring → /campaigns → /monitoring → /campaigns settling with
 * stale login DOM at the campaigns URL.
 *
 * The redirect below is the extracted gate: exact index path redirects,
 * every child passes through. Behavioral proof the hijack cannot return —
 * if the unconditional redirect is restored, the child rows fail.
 */
describe("T035: notification parent redirects the index only, never its children", () => {
  it("the exact retired index still lands on the Campaign Center", () => {
    expect(notificationsIndexRedirect("/admin/notifications")).toBe(NOTIFICATIONS_HOME);
  });

  it("every nested child passes through (no hijack)", () => {
    for (const child of [
      "/admin/notifications/campaigns",
      "/admin/notifications/campaigns/status",
      "/admin/notifications/campaigns/73782ed7-dbcc-4cc5-90b6-86033675a55f",
      "/admin/notifications/monitoring",
      "/admin/notifications/audit",
      "/admin/notifications/sw-failures",
      "/admin/notifications/deep-link-tester",
    ]) {
      expect(notificationsIndexRedirect(child)).toBeNull();
    }
  });

  it("control: a trailing-slash variant does not accidentally match the index", () => {
    // Documents the boundary: only the exact index redirects. A slash
    // variant falls to the router's own normalization, never to this gate.
    expect(notificationsIndexRedirect("/admin/notifications/")).toBeNull();
  });

  it("the parent route renders an Outlet so children have somewhere to paint", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/routes/admin.notifications.tsx", "utf8");
    expect(src).toContain("<Outlet />");
  });
});

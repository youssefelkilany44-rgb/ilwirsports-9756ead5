/**
 * /admin/audit — LEGACY REDIRECT.
 *
 * Canonical Audit Log lives at /admin/audit-log. This route exists only as
 * a hard redirect so any lingering bookmarks or external links resolve to
 * the canonical page. Registered in ADMIN_OPERATIONS_REGISTRY as
 * classification: "redirect".
 */
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/admin/audit")({
  beforeLoad: () => {
    throw redirect({ to: "/admin/audit-log", replace: true });
  },
  head: () => ({
    meta: [
      { title: "Admin Audit · ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
});

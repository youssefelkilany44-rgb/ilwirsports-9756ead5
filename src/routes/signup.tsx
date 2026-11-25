/**
 * /signup — ALIAS REDIRECT.
 *
 * Canonical sign-up lives on /login?tab=signup (single auth surface, one
 * Turnstile widget, one audit trail). This route exists only as a hard
 * redirect so bookmarks, QR codes, and external links to /signup resolve to
 * the canonical tab instead of 404. Same pattern as /admin/audit.
 */
import { createFileRoute, redirect } from "@tanstack/react-router";
import { isSafeInternalPath } from "@/lib/redirect-allowlist";

export const Route = createFileRoute("/signup")({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } =>
    isSafeInternalPath(search.redirect) ? { redirect: search.redirect } : {},
  beforeLoad: ({ search }) => {
    throw redirect({
      to: "/login",
      search: { tab: "signup", ...search },
      replace: true,
    });
  },
  head: () => ({
    meta: [{ title: "Sign up — ILWIR Sports" }, { name: "robots", content: "noindex,nofollow" }],
  }),
});

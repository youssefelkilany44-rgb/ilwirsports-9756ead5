/**
 * /host — premium short-link to the host hub. Redirects to the canonical
 * "create session" flow for now; will graduate to a hosting dashboard.
 */
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { APP_BRAND, shareUrl } from "@/lib/routes";

export const Route = createFileRoute("/host")({
  head: () => ({
    meta: [
      { title: `Host — ${APP_BRAND}` },
      { name: "description", content: "Host a premium, prayer-aware ILWIR session." },
      { property: "og:title", content: `Host on ${APP_BRAND}` },
      { property: "og:description", content: "Premium hosting tools for serious players." },
      { property: "og:url", content: shareUrl.host() },
      // A redirect stub must not be indexed. It sends people to
      // /sessions/new, which requires an account, so an indexed /host is a
      // search result that ends at a sign-in wall.
      { name: "robots", content: "noindex,follow" },
    ],
    links: [{ rel: "canonical", href: shareUrl.host() }],
  }),
  component: () => <Navigate to="/sessions/new" />,
});

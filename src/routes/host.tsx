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
    ],
    links: [{ rel: "canonical", href: shareUrl.host() }],
  }),
  component: () => <Navigate to="/sessions/new" />,
});

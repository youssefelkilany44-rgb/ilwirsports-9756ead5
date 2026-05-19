/**
 * /discover — premium short-link to the discovery surface (sessions map).
 */
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { APP_BRAND, shareUrl } from "@/lib/routes";

export const Route = createFileRoute("/discover")({
  head: () => ({
    meta: [
      { title: `Discover — ${APP_BRAND}` },
      { name: "description", content: "Discover premium, prayer-aware sessions near you on ILWIR." },
      { property: "og:title", content: `Discover on ${APP_BRAND}` },
      { property: "og:description", content: "Find your next session. No Ego. Just ILWIR." },
      { property: "og:url", content: shareUrl.discover() },
    ],
    links: [{ rel: "canonical", href: shareUrl.discover() }],
  }),
  component: () => <Navigate to="/sessions/map" />,
});

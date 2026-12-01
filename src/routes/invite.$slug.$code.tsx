/**
 * R164 — Clean short invite route `/invite/$slug/$code`.
 *
 * Preserves the exact case of `$code` and forwards directly to `/invite/$code`
 * so both `/invite/<session-slug>/<shortCode>` and legacy `/invite/<token>`
 * resolve cleanly with zero 404s.
 */
import { createFileRoute, redirect } from "@tanstack/react-router";
import { APP_BRAND, APP_ORIGIN } from "@/lib/routes";

export const Route = createFileRoute("/invite/$slug/$code")({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: "/invite/$code",
      params: { code: params.code },
    });
  },
  head: ({ params }) => {
    const ogImage = `${APP_ORIGIN}/og-default.jpg?v=3`;
    const titleSlug = params.slug.replace(/-/g, " ").trim();
    return {
      meta: [
        { title: `${titleSlug ? `${titleSlug} · ` : ""}Invite — ${APP_BRAND}` },
        { name: "description", content: "A curated ILWIR Sports session invite. No Ego. Just ILWIR." },
        { property: "og:title", content: `You're invited — ${APP_BRAND}` },
        { property: "og:image", content: ogImage },
        { name: "robots", content: "noindex, nofollow" },
      ],
    };
  },
  component: () => null,
});

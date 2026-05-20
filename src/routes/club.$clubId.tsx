/**
 * /club/<id-or-slug> — singular canonical alias for /clubs/<id>.
 *
 * shareUrl.club + og:url emit `/club/<slug>` (cleaner, premium tone).
 * In-app navigation still resolves at /clubs/$clubId, so we transparently
 * forward here. Pre-redirect we emit a brief head() so crawlers that
 * touch this URL see correct canonical metadata.
 */
import { createFileRoute, redirect } from "@tanstack/react-router";
import { APP_BRAND, shareUrl } from "@/lib/routes";

export const Route = createFileRoute("/club/$clubId")({
  head: ({ params }) => ({
    meta: [
      { title: `Club — ${APP_BRAND}` },
      { name: "description", content: "Join this ILWIR club. Brotherhood through sport." },
      { property: "og:title", content: `Club on ${APP_BRAND}` },
      { property: "og:description", content: "Brotherhood through sport. No ego. Just ILWIR." },
      { property: "og:url", content: shareUrl.club(params.clubId) },
    ],
    links: [{ rel: "canonical", href: shareUrl.club(params.clubId) }],
  }),
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/clubs/$clubId", params: { clubId: params.clubId } });
  },
  component: () => null,
});

/**
 * /join/<slug> — premium "you're invited" landing for a session.
 *
 * Same resolution as /session/<slug>, but stages the join intent in the
 * URL so deferred deep linking and analytics can attribute the join
 * source as `join_landing`. Redirects to the canonical session screen
 * with a `?source=join` flag for downstream tracking.
 */
import { createFileRoute, redirect, Link, notFound } from "@tanstack/react-router";
import { Compass } from "lucide-react";
import { resolveSessionSlug } from "@/lib/slug.functions";
import { APP_BRAND, shareUrl } from "@/lib/routes";

export const Route = createFileRoute("/join/$slug")({
  loader: async ({ params }) => {
    const res = await resolveSessionSlug({ data: { slug: params.slug } });
    if (!res.id) throw notFound();
    throw redirect({
      to: "/sessions/$sessionId",
      params: { sessionId: res.id },
      search: { source: "join", join: params.slug } as never,
    });
  },
  head: ({ params }) => {
    const ogImage = `https://ilwirsports.app/api/public/og/join/${params.slug}`;
    return {
      meta: [
        { title: `Join on ${APP_BRAND}` },
        { name: "description", content: "You've been invited to an ILWIR session." },
        { property: "og:title", content: `You're invited — ${APP_BRAND}` },
        { property: "og:description", content: "A premium, prayer-aware sports community is waiting." },
        { property: "og:url", content: shareUrl.join(params.slug) },
        { property: "og:image", content: ogImage },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: `You're invited — ${APP_BRAND}` },
        { name: "twitter:description", content: "A premium, prayer-aware sports community is waiting." },
        { name: "twitter:image", content: ogImage },
      ],
      links: [{ rel: "canonical", href: shareUrl.join(params.slug) }],
    };
  },
  notFoundComponent: () => (
    <div className="grid min-h-dvh place-items-center bg-background px-6 text-center">
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">{APP_BRAND}</p>
        <h1 className="mt-3 font-display text-3xl font-bold text-pearl">This invite has expired</h1>
        <p className="mt-2 text-sm text-mist">Ask your host for a fresh link, or discover other sessions nearby.</p>
        <Link
          to="/sessions/map"
          className="mt-6 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow px-6 py-3 font-display text-xs font-bold uppercase tracking-[0.2em] text-background"
        >
          <Compass className="h-4 w-4" />
          Discover sessions
        </Link>
      </div>
    </div>
  ),
  component: () => null,
});

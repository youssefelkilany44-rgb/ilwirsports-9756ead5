/**
 * /session/<slug> — premium vanity URL for a session.
 *
 * Server-side resolves the slug to the canonical session id and redirects
 * to `/sessions/<id>` where the full UI lives. If the slug doesn't exist,
 * renders a cinematic 404 with a CTA back to discovery.
 */
import { createFileRoute, redirect, Link, notFound } from "@tanstack/react-router";
import { Compass } from "lucide-react";
import { resolveSessionSlug } from "@/lib/slug.functions";
import { APP_BRAND, shareUrl } from "@/lib/routes";

export const Route = createFileRoute("/session/$slug")({
  loader: async ({ params }) => {
    const res = await resolveSessionSlug({ data: { slug: params.slug } });
    if (!res.id) throw notFound();
    throw redirect({ to: "/sessions/$sessionId", params: { sessionId: res.id } });
  },
  head: ({ params }) => {
    const ogImage = `https://ilwirsports.app/api/public/og/session-slug/${params.slug}`;
    return {
      meta: [
        { title: `Session — ${APP_BRAND}` },
        { name: "description", content: "Join this ILWIR session. Premium, prayer-aware, no ego." },
        { property: "og:title", content: `Session on ${APP_BRAND}` },
        { property: "og:description", content: "Join this ILWIR session. No Ego. Just ILWIR." },
        { property: "og:url", content: shareUrl.session(params.slug) },
        { property: "og:image", content: ogImage },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: `Session on ${APP_BRAND}` },
        { name: "twitter:description", content: "Join this ILWIR session." },
        { name: "twitter:image", content: ogImage },
      ],
      links: [{ rel: "canonical", href: shareUrl.session(params.slug) }],
    };
  },
  notFoundComponent: () => <SlugNotFound kind="session" />,
  errorComponent: () => <SlugNotFound kind="session" />,
  component: () => null,
});

function SlugNotFound({ kind }: { kind: string }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-background px-6 text-center">
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">{APP_BRAND}</p>
        <h1 className="mt-3 font-display text-3xl font-bold text-pearl">This {kind} no longer exists</h1>
        <p className="mt-2 text-sm text-mist">The link may have been retired or the {kind} cancelled.</p>
        <Link
          to="/sessions/map"
          className="mt-6 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow px-6 py-3 font-display text-xs font-bold uppercase tracking-[0.2em] text-background"
        >
          <Compass className="h-4 w-4" />
          Discover sessions
        </Link>
      </div>
    </div>
  );
}

/**
 * /join/<slug> — premium "you're invited" landing for a session.
 *
 * Unauthenticated visitors see a cinematic public preview with a "Sign in
 * to join" CTA that preserves the deep link via ?redirect=. Authenticated
 * visitors are routed to the canonical session screen with a `?source=join`
 * attribution flag for downstream analytics.
 */
import { createFileRoute, Navigate, Link } from "@tanstack/react-router";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Compass } from "lucide-react";
import { previewSessionBySlug } from "@/lib/slug.functions";
import { APP_BRAND, APP_ORIGIN, shareUrl } from "@/lib/routes";
import { useAuth } from "@/lib/auth";
import { PublicSessionPreview } from "@/components/sessions/PublicSessionPreview";
import { stashDeepLink } from "@/lib/deferred-deeplink";
import { track } from "@/lib/analytics";

export const Route = createFileRoute("/join/$slug")({
  head: ({ params }) => {
    // WhatsApp/iMessage/Facebook link previews require PNG or JPEG; SVG
    // (what our dynamic /api/public/og endpoints return) is silently
    // dropped. Point share crawlers at the static branded JPG so the
    // preview always renders an image.
    const ogImage = `${APP_ORIGIN}/og-default.jpg?v=3`;
    return {
      meta: [
        { title: `Join on ${APP_BRAND}` },
        { name: "description", content: "You've been invited to an ILWIR session." },
        { property: "og:title", content: `You're invited — ${APP_BRAND}` },
        {
          property: "og:description",
          content: "A premium, prayer-aware sports community is waiting.",
        },
        { property: "og:url", content: shareUrl.join(params.slug) },
        { property: "og:image", content: ogImage },
        { property: "og:image:secure_url", content: ogImage },
        { property: "og:image:type", content: "image/jpeg" },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { property: "og:image:alt", content: `You're invited — ${APP_BRAND}` },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: `You're invited — ${APP_BRAND}` },
        {
          name: "twitter:description",
          content: "A premium, prayer-aware sports community is waiting.",
        },
        { name: "twitter:image", content: ogImage },
      ],
      links: [{ rel: "canonical", href: shareUrl.join(params.slug) }],
    };
  },
  component: JoinSlugPage,
});

function JoinSlugPage() {
  const { slug } = Route.useParams();
  const { user, loading: authLoading } = useAuth();
  const preview = useServerFn(previewSessionBySlug);

  useEffect(() => {
    track("deeplink.entry", { surface: "join-slug", slug });
  }, [slug]);

  const q = useQuery({
    queryKey: ["join-slug-preview", slug],
    queryFn: () => preview({ data: { slug } }),
    staleTime: 60_000,
    retry: 1,
  });

  if (!authLoading && user && q.data?.found && q.data.id) {
    track("deeplink.resolved", { surface: "join-slug", slug, sessionId: q.data.id });
    return (
      <Navigate
        to="/sessions/$sessionId"
        params={{ sessionId: q.data.id }}
        search={{ source: "join", join: slug } as never}
      />
    );
  }

  if (!authLoading && !user && q.data?.found) {
    stashDeepLink({ kind: "join", slug, href: `/join/${slug}` });
  }

  if (!q.isLoading && q.data && !q.data.found) {
    return (
      <div className="grid min-h-dvh place-items-center bg-background px-6 text-center">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
            {APP_BRAND}
          </p>
          <h1 className="mt-3 font-display text-3xl font-bold text-pearl">
            This invite has expired
          </h1>
          <p className="mt-2 text-sm text-mist">
            Ask your host for a fresh link, or discover other sessions nearby.
          </p>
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

  return (
    <PublicSessionPreview
      data={q.data?.found ? q.data : null}
      loading={q.isLoading || authLoading}
      redirectPath={`/join/${slug}`}
      kind="join"
    />
  );
}

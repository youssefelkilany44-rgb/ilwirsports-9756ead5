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
import { withDeadline, SSR_LOADER_DEADLINE_MS } from "@/lib/ssr-deadline";
import { APP_BRAND, APP_ORIGIN, shareUrl } from "@/lib/routes";
import { useAuth } from "@/lib/auth";
import { PublicSessionPreview } from "@/components/sessions/PublicSessionPreview";
import { stashDeepLink } from "@/lib/deferred-deeplink";
import { track } from "@/lib/analytics";

/**
 * Spec 016 FR-016-21: the invite link is what hosts actually share, so its
 * preview card must reflect the session AS IT IS NOW (title, time, venue)
 * after any host edit. The slug never changes on edit, so old links keep
 * working; the head is rebuilt from a fresh read on every crawl.
 */
export function buildJoinShareText(p: {
  title?: string | null;
  startAt?: string | null;
  venueName?: string | null;
  sportName?: string | null;
} | null): { title: string; description: string } {
  if (!p) {
    return {
      title: `You're invited — ${APP_BRAND}`,
      description: "A premium, prayer-aware sports community is waiting.",
    };
  }
  let when = "";
  if (p.startAt) {
    try {
      when = new Date(p.startAt).toLocaleString("en-GB", {
        timeZone: "Asia/Kuala_Lumpur",
        weekday: "short",
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      });
    } catch {
      when = "";
    }
  }
  const name = (p.title || p.sportName || "ILWIR session").trim();
  return {
    title: `${name} — ${APP_BRAND}`.slice(0, 70),
    description: [when, p.venueName].filter(Boolean).join(" · ") ||
      "You've been invited to an ILWIR session.",
  };
}

export const Route = createFileRoute("/join/$slug")({
  loader: async ({ params }) => {
    try {
      const res = await withDeadline(
        previewSessionBySlug({ data: { slug: params.slug } }),
        SSR_LOADER_DEADLINE_MS,
        null,
        "join.$slug preview",
      );
      if (!res?.found) return { preview: null };
      return {
        preview: {
          title: res.title ?? null,
          startAt: res.startAt ?? null,
          venueName: res.venueName ?? null,
          sportName: res.sportName ?? null,
          canonicalSlug: res.slug ?? params.slug,
        },
      };
    } catch {
      return { preview: null };
    }
  },
  head: ({ params, loaderData }) => {
    const share = buildJoinShareText(loaderData?.preview ?? null);
    // WhatsApp/iMessage/Facebook link previews require PNG or JPEG; SVG
    // (what our dynamic /api/public/og endpoints return) is silently
    // dropped. Point share crawlers at the static branded JPG so the
    // preview always renders an image.
    const ogImage = `${APP_ORIGIN}/og-default.jpg?v=3`;
    const canonicalUrl = shareUrl.join(loaderData?.preview?.canonicalSlug ?? params.slug);
    return {
      meta: [
        { title: share.title },
        { name: "description", content: share.description },
        { property: "og:title", content: share.title },
        { property: "og:description", content: share.description },
        { property: "og:url", content: canonicalUrl },
        { property: "og:image", content: ogImage },
        { property: "og:image:secure_url", content: ogImage },
        { property: "og:image:type", content: "image/jpeg" },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { property: "og:image:alt", content: share.title },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: share.title },
        { name: "twitter:description", content: share.description },
        { name: "twitter:image", content: ogImage },
      ],
      links: [{ rel: "canonical", href: canonicalUrl }],
    };
  },
  component: JoinSlugPage,
});

function JoinSlugPage() {
  const { slug } = Route.useParams();
  const { preview: initialPreview } = Route.useLoaderData();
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
      initialPreview={initialPreview}
      data={q.data?.found ? q.data : null}
      loading={q.isLoading || authLoading}
      redirectPath={`/join/${slug}`}
      kind="join"
    />
  );
}

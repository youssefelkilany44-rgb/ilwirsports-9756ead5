/**
 * /session/<slug> — premium vanity URL for a session.
 *
 * Unauthenticated visitors see a cinematic public preview with a single
 * "Sign in to open" CTA that preserves the deep link via ?redirect=.
 * Authenticated visitors are redirected to the canonical /sessions/<id>.
 */
import { createFileRoute, Navigate, Link, notFound } from "@tanstack/react-router";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Compass } from "lucide-react";
import { previewSessionBySlug } from "@/lib/slug.functions";
import { withDeadline, SSR_SESSION_DEADLINE_MS } from "@/lib/ssr-deadline";
import { APP_BRAND, APP_ORIGIN, shareUrl } from "@/lib/routes";
import { buildSessionMetaDescription } from "@/lib/session-share-meta";
import { useAuth } from "@/lib/auth";
import { PublicSessionPreview } from "@/components/sessions/PublicSessionPreview";
import { stashDeepLink } from "@/lib/deferred-deeplink";
import { track } from "@/lib/analytics";

export const Route = createFileRoute("/session/$slug")({
  loader: async ({ params }) => {
    let res: Awaited<ReturnType<typeof previewSessionBySlug>> | null = null;
    try {
      // Timeout → preview null (generic head); the component's own query refetches.
      res = await withDeadline(
        previewSessionBySlug({ data: { slug: params.slug } }),
        SSR_SESSION_DEADLINE_MS,
        null,
        "session.$slug preview",
      );
    } catch {
      // A transport/SSR error degrades to the generic shell — never a 404.
      return { preview: null };
    }
    // A definitive miss is a real 404 (D-340). A degraded (null) read keeps the
    // shell so a slow database never 404s a live session.
    if (!res) return { preview: null };
    if (!res.found) throw notFound();
    return {
      preview: {
        title: res.title,
        startAt: res.startAt,
        endAt: res.endAt,
        venueName: res.venueName,
        description: res.description,
        status: res.status,
        sportName: res.sportName,
        hostName: res.hostName,
        capacity: res.capacity,
        feeCents: res.feeCents,
        currency: res.currency,
        minSkill: res.minSkill,
        canonicalSlug: res.slug ?? params.slug,
      },
    };
  },
  head: ({ params, loaderData }) => {
    // WhatsApp/iMessage/Facebook drop SVG OG images; use the static
    // branded JPG so the link preview always renders.
    const ogImage = `${APP_ORIGIN}/og-default.jpg?v=3`;
    const p = loaderData?.preview ?? null;
    const canonical = shareUrl.session(p?.canonicalSlug ?? params.slug);
    // Build content-specific title + description from loader data.
    const fmtDate = (iso?: string) => {
      if (!iso) return "";
      try {
        return new Date(iso).toLocaleDateString("en-GB", {
          day: "numeric",
          month: "short",
        });
      } catch {
        return "";
      }
    };
    const titleCore = p
      ? [p.sportName, p.venueName, fmtDate(p.startAt)].filter(Boolean).join(" · ")
      : "Session";
    const title = `${titleCore} — ${APP_BRAND}`.slice(0, 60);
    // The same RSX series can have six distinct weeks; a shared fallback
    // description obscures the real event and creates duplicate metadata.
    const descCore = buildSessionMetaDescription(p);
    // Indexing rule (T026): open + public + upcoming + not a QA fixture.
    const status = String((p as { status?: string } | null)?.status ?? "scheduled").toLowerCase();
    const isCancelled = status === "cancelled";
    const isQaFixture = /^\s*(\[qa\]|qa[-_ ]|test[-_ ])/i.test(p?.title ?? "");
    const isUpcoming = !!p?.startAt && new Date(p.startAt).getTime() > Date.now();
    const indexable = !!p && (status === "open" || status === "scheduled") && isUpcoming && !isQaFixture;
    const scripts = p
      ? [
          {
            type: "application/ld+json",
            children: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "SportsEvent",
              name: p.title,
              startDate: p.startAt,
              ...(p.endAt ? { endDate: p.endAt } : {}),
              eventStatus: isCancelled
                ? "https://schema.org/EventCancelled"
                : "https://schema.org/EventScheduled",
              eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
              ...(p.description ? { description: p.description } : {}),
              ...(p.venueName ? { location: { "@type": "Place", name: p.venueName } } : {}),
              ...(p.hostName ? { organizer: { "@type": "Person", name: p.hostName } } : {}),
              url: canonical,
              image: ogImage,
            }),
          },
        ]
      : undefined;
    return {
      meta: [
        { title },
        { name: "description", content: descCore },
        // 022 SE T026 (FR-059, owner Q2): an OPEN, PUBLIC, UPCOMING session is a
        // real event page and should be found. A private, past, cancelled or QA
        // session must not be — a QA fixture in Google is both noise and an
        // unvetted page. The rule lives here, next to the data it reads.
        { name: "robots", content: indexable ? "index,follow" : "noindex,follow" },
        { property: "og:title", content: titleCore },
        { property: "og:description", content: descCore },
        { property: "og:url", content: canonical },
        { property: "og:image", content: ogImage },
        { property: "og:image:secure_url", content: ogImage },
        { property: "og:image:type", content: "image/jpeg" },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { property: "og:image:alt", content: titleCore },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: titleCore },
        { name: "twitter:description", content: descCore },
        { name: "twitter:image", content: ogImage },
      ],
      links: [{ rel: "canonical", href: canonical }],
      ...(scripts ? { scripts } : {}),
    };
  },

  component: SessionSlugPage,
});

function SessionSlugPage() {
  const { slug } = Route.useParams();
  const incomingSearch = Route.useSearch() as { invite?: unknown };
  const invite = typeof incomingSearch.invite === "string" &&
    incomingSearch.invite.length >= 8 && incomingSearch.invite.length <= 120
      ? incomingSearch.invite : undefined;
  // Carry an actual invitation through the public slug screen and OAuth
  // callback instead of silently dropping it when resolving a premium alias.
  const returnPath = `/session/${slug}${invite ? `?invite=${encodeURIComponent(invite)}` : ""}`;
  const { preview: initialPreview } = Route.useLoaderData();
  const { user, loading: authLoading } = useAuth();
  const preview = useServerFn(previewSessionBySlug);

  useEffect(() => {
    track("deeplink.entry", { surface: "session-slug", slug });
  }, [slug]);

  const q = useQuery({
    queryKey: ["session-slug-preview", slug],
    queryFn: () => preview({ data: { slug } }),
    staleTime: 60_000,
    retry: 1,
  });

  // Authenticated → jump to canonical session route.
  if (!authLoading && user && q.data?.found && q.data.id) {
    track("deeplink.resolved", { surface: "session-slug", slug, sessionId: q.data.id });
    return <Navigate to="/sessions/$sessionId" params={{ sessionId: q.data.id }}
      search={invite ? { invite } : {}} />;
  }

  // Park intent for OAuth flows that bounce off-origin.
  if (!authLoading && !user && q.data?.found) {
    stashDeepLink({ kind: "session", slug, href: returnPath });
  }

  // Resolved + not found → cinematic 404.
  if (!q.isLoading && q.data && !q.data.found) {
    return <SlugNotFound kind="session" />;
  }

  return (
    <PublicSessionPreview
      initialPreview={initialPreview}
      data={q.data?.found ? q.data : null}
      loading={q.isLoading || authLoading}
      redirectPath={returnPath}
      kind="session"
    />
  );
}

function SlugNotFound({ kind }: { kind: string }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-background px-6 text-center">
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
          {APP_BRAND}
        </p>
        <h1 className="mt-3 font-display text-3xl font-bold text-pearl">
          This {kind} no longer exists
        </h1>
        <p className="mt-2 text-sm text-mist">
          The link may have been retired or the {kind} cancelled.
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

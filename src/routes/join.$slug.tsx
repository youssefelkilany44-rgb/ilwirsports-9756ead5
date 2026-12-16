/**
 * /join/<slug> — premium "you're invited" landing for a session.
 *
 * Unauthenticated visitors see a cinematic public preview with a "Sign in
 * to join" CTA that preserves the deep link via ?redirect=. Authenticated
 * visitors are routed to the canonical session screen with a `?source=join`
 * attribution flag for downstream analytics.
 */
import { createFileRoute, Navigate, Link, notFound } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Compass } from "lucide-react";
import { previewSessionBySlug } from "@/lib/slug.functions";
import { withDeadline } from "@/lib/ssr-deadline";
import { withTimeout, TimeoutError } from "@/lib/timeout";
import { APP_BRAND, APP_ORIGIN, shareUrl } from "@/lib/routes";
import { useAuth } from "@/lib/auth";
import { PublicSessionPreview } from "@/components/sessions/PublicSessionPreview";
import { stashDeepLink } from "@/lib/deferred-deeplink";
import { track } from "@/lib/analytics";
import { formatPublicSessionWhenMYT } from "@/lib/session-preview-time";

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

export const JOIN_SSR_PREVIEW_MS = 2_500;
export const JOIN_CLIENT_PREVIEW_MS = 6_000;

export const Route = createFileRoute("/join/$slug")({
  // The invite decision lives in beforeLoad, not the loader: this route streams
  // its shell before the loader settles, so a notFound thrown in the loader was
  // only honoured in the browser - the server still answered 200 with an
  // invitation and the visitor watched it flip. beforeLoad runs before the
  // route renders, so a dead link is a real 404 in the served HTML.
  beforeLoad: async ({ params }) => {
    let res: Awaited<ReturnType<typeof previewSessionBySlug>> | null = null;
    try {
      res = await withDeadline(
        previewSessionBySlug({ data: { slug: params.slug } }),
        JOIN_SSR_PREVIEW_MS,
        null,
        "join.$slug preview",
      );
    } catch {
      // A transport/SSR failure degrades to the shell, never a 404 for a live
      // invite. The not-found decision below sits OUTSIDE this try on purpose:
      // a notFound thrown inside it was swallowed here and the page went on to
      // render a full invitation for a slug that does not exist.
      return { joinPreview: null };
    }
    // A degraded read (deadline hit) keeps the shell so a slow database never
    // 404s a live invite. A definitive miss is a real 404, decided on the
    // server, so a mistyped or dead link never flashes an invitation.
    if (!res) return { joinPreview: null };
    if (!res.found) throw notFound();
    const endedAt = res.endAt ?? null;
    const isEnded =
      res.status === "completed" ||
      (!!endedAt && Number.isFinite(Date.parse(endedAt)) && Date.parse(endedAt) < Date.now());
    return {
      joinPreview: {
        id: res.id ?? null,
        title: res.title ?? null,
        startAt: res.startAt ?? null,
        venueName: res.venueName ?? null,
        sportName: res.sportName ?? null,
        hostName: res.hostName ?? null,
        capacity: res.capacity ?? null,
        feeCents: res.feeCents ?? null,
        currency: res.currency ?? null,
        minSkill: res.minSkill ?? null,
        status: res.status ?? null,
        endAt: endedAt,
        isEnded,
        canonicalSlug: res.slug ?? params.slug,
      },
    };
  },
  loader: ({ context }) => ({ preview: context.joinPreview ?? null }),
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
  // A dead invite link is its own dead end: say the link is wrong rather than
  // borrowing the generic "page not found" copy, and keep the exit to sessions.
  notFoundComponent: JoinInviteNotFound,
});

function JoinSlugPage() {
  const { slug } = Route.useParams();
  const { preview: initialPreview } = Route.useLoaderData();
  const { user, loading: authLoading } = useAuth();
  const resolvedOnce = useRef<string | null>(null);
  const preview = useServerFn(previewSessionBySlug);

  useEffect(() => {
    track("deeplink.entry", { surface: "join-slug", slug });
  }, [slug]);

  const q = useQuery({
    queryKey: ["join-slug-preview", slug],
    queryFn: async () => {
      const started = Date.now();
      try {
        const result = await withTimeout(
          preview({ data: { slug } }), JOIN_CLIENT_PREVIEW_MS, "join link preview",
        );
        track("join.deeplink_load", {
          outcome: result?.found ? "ready" : "not_found",
          duration_ms: Math.min(30_000, Date.now() - started),
        });
        return result;
      } catch (error) {
        track("join.deeplink_load", {
          outcome: error instanceof TimeoutError ? "timeout" : "error",
          duration_ms: Math.min(30_000, Date.now() - started),
        });
        // Spec036 R232: the server already supplied a real public invitation.
        // An optional second browser request timing out must NOT propagate into
        // React Query/router global error handling and replace its sign-in CTA.
        // Also distinguish unavailable from genuinely 'not_found' when SSR
        // had no preview: a connectivity outage is NOT an expired invitation.
        // Never fabricate a found result or join; signed-in redirect still
        // requires a real public session ID from SSR or a successful response.
        return { found: false as const, unavailable: true as const };

      }
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: false, // no hidden repeated server calls when a mobile radio is weak
  });

  const previewUnavailable = q.data && "unavailable" in q.data && q.data.unavailable === true;

  // The public SSR preview already includes the public session ID. A
  // signed-in player must not wait on a second server-function round trip to
  // navigate to the real (server-authorized) participant/paid join route.
  const sessionId = (q.data?.found && q.data.id) || initialPreview?.id || null;
  const refToken =
    typeof window !== "undefined"
      ? new URLSearchParams(window.location.search).get("r")?.trim() || null
      : null;
  useEffect(() => {
    if (!authLoading && user && sessionId && resolvedOnce.current !== sessionId) {
      resolvedOnce.current = sessionId;
      track("deeplink.resolved", { surface: "join-slug", slug, sessionId });
    }
    if (!authLoading && !user && (q.data?.found || initialPreview?.id)) {
      const href = refToken ? `/join/${slug}?r=${encodeURIComponent(refToken)}` : `/join/${slug}`;
      stashDeepLink({ kind: "join", slug, href });
    }
  }, [authLoading, user, sessionId, q.data, slug, initialPreview, refToken]);

  if (!authLoading && user && sessionId) {
    return (
      <Navigate
        to="/sessions/$sessionId"
        params={{ sessionId }}
        search={{ source: "join", join: slug, ...(refToken ? { r: refToken } : {}) } as never}
      />
    );
  }

  // An ended session must never invite a stranger to sign in: the state is
  // decided from loader data, so it is true in the server-rendered HTML.
  if (initialPreview?.isEnded) {
    return <JoinEndedState title={initialPreview.title ?? null} endedAt={initialPreview.endAt ?? null} />;
  }

  if (!initialPreview?.id && !q.isLoading && q.data && !q.data.found && !previewUnavailable) {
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

  if (!initialPreview?.id && (q.isError || previewUnavailable)) {
    return (
      <div role="alert" data-testid="join-preview-recovery"
        className="grid min-h-[75vh] place-items-center bg-background px-6 text-center">
        <div className="max-w-sm space-y-4">
          <h1 className="text-xl font-semibold text-pearl">Session link is taking too long</h1>
          <p className="text-sm text-mist">
            Your invite is still safe. Please try loading it again; your place is
            not booked until you confirm joining.
          </p>
          <button type="button" onClick={() => q.refetch()}
            className="min-h-11 rounded-full border border-emerald-core px-6 text-sm font-semibold">
            Retry session preview
          </button>
          <p><Link to="/sessions" className="text-sm text-emerald-glow underline">
            Browse sessions
          </Link></p>
        </div>
      </div>
    );
  }

  return (
    <PublicSessionPreview
      initialPreview={initialPreview}
      data={q.data?.found ? q.data : null}
      loading={(q.isLoading && !initialPreview?.id) || authLoading}
      redirectPath={`/join/${slug}`}
      kind="join"
    />
  );
}


function JoinEndedState({ title, endedAt }: { title: string | null; endedAt: string | null }) {
  const when = formatPublicSessionWhenMYT(endedAt);
  return (
    <div className="grid min-h-dvh place-items-center bg-background px-6 text-center">
      <div className="max-w-md">
        <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
          {APP_BRAND}
        </p>
        <h1 className="mt-3 font-display text-3xl font-bold text-pearl">This session has ended</h1>
        <p className="mt-2 text-sm text-mist">
          {title ? `${title} finished` : "This session finished"}
          {when ? ` ${when}.` : "."} Joining is closed, so there is nothing to sign in for.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <Link
            to="/sessions"
            className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow px-6 py-3 font-display text-xs font-bold uppercase tracking-[0.2em] text-background"
          >
            <Compass className="h-4 w-4" />
            Find the next session
          </Link>
          <Link
            to="/sessions/map"
            className="inline-flex items-center gap-2 rounded-full border border-emerald-core px-6 py-3 font-display text-xs font-bold uppercase tracking-[0.2em] text-pearl"
          >
            Sessions near you
          </Link>
        </div>
      </div>
    </div>
  );
}

function JoinInviteNotFound() {
  return (
    <div className="grid min-h-dvh place-items-center bg-background px-6 text-center">
      <div className="max-w-md">
        <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
          {APP_BRAND}
        </p>
        <h1 className="mt-3 font-display text-3xl font-bold text-pearl">
          This invite link is not valid
        </h1>
        <p className="mt-2 text-sm text-mist">
          The link may be mistyped, or the session it pointed at was removed. Ask the host for a
          fresh link, or find a session to join.
        </p>
        <Link
          to="/sessions"
          className="mt-6 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow px-6 py-3 font-display text-xs font-bold uppercase tracking-[0.2em] text-background"
        >
          <Compass className="h-4 w-4" />
          Discover sessions
        </Link>
      </div>
    </div>
  );
}

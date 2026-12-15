import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { MapPin, Calendar, Users } from "lucide-react";
import {
  getVenueProfileBySlugFn,
  type VenueProfileResult,
  type VenueProfileSession,
} from "@/lib/venues.functions";
import { withDeadline, SSR_LOADER_DEADLINE_MS } from "@/lib/ssr-deadline";
import { venueSummaryParagraph, venueSummarySentences } from "@/lib/venue-summary";
import { VenueMeta } from "@/components/sessions/VenueMeta";
import { classifyVenueBadge } from "@/lib/venues-utils";
import { RouteErrorFallback } from "@/components/RouteErrorFallback";
import { BackButton } from "@/components/navigation/BackButton";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

/**
 * A server function can answer a transient failure with a soft-fallback
 * envelope ({ fallback: true, ... }) and HTTP 200. That resolves as data, not
 * as an error, so isError stays false. Treat it as the failed read it is:
 * never render it as "this was deleted" or "you have none". Same standard as
 * the My Sessions list (see _tabs.sessions.tsx).
 */
function isSoftFallback(value: unknown): boolean {
  return (
    !!value && typeof value === "object" && (value as { fallback?: boolean }).fallback === true
  );
}

export const Route = createFileRoute("/venues/$slug")({
  // Timeout → undefined: no initialData, so the page's useQuery fetches on the client.
  loader: ({ params }) =>
    withDeadline(
      getVenueProfileBySlugFn({ data: { slug: params.slug } }),
      SSR_LOADER_DEADLINE_MS,
      undefined,
      "venues.$slug profile",
    ),
  head: ({ params, loaderData }) => {
    const url = `https://ilwirsports.app/venues/${params.slug}`;
    // A soft fallback is a failed read, not a venue that closed.
    const result = isSoftFallback(loaderData)
      ? undefined
      : (loaderData as VenueProfileResult | undefined);
    const venue = result?.venue;
    const displayName = venue?.nickname || venue?.name || params.slug.replace(/-/g, " ");
    const location = [venue?.area_label || venue?.city, venue?.state, venue?.country?.toUpperCase()]
      .filter(Boolean)
      .join(", ");
    const image =
      venue?.photo_url || venue?.image_url || "https://ilwirsports.app/og-default.jpg?v=3";
    const title = venue
      ? `${displayName} sports sessions | ILWIR SPORTS`
      : "Venue unavailable | ILWIR SPORTS";
    const summary = venue
      ? venueSummaryParagraph({
          name: displayName,
          city: venue.city,
          area_label: venue.area_label,
          state: venue.state,
          sports: (venue as any).sports ?? ((venue as any).primary_sport ? [(venue as any).primary_sport] : []),
          address: venue.address,
          sessionCount: result?.upcoming?.length ?? 0,
        })
      : "";
    const description =
      summary ||
      (venue
        ? `Find upcoming sports sessions at ${displayName}${location ? ` in ${location}` : ""}. See trusted venue activity and join through ILWIR SPORTS.`
        : "This ILWIR SPORTS venue is unavailable or no longer public.");

    const localBusiness = venue
      ? {
          "@type": "LocalBusiness",
          "@id": `${url}#venue`,
          name: displayName,
          url,
          image,
          description,
          address: {
            "@type": "PostalAddress",
            ...(venue.address ? { streetAddress: venue.address } : {}),
            ...(venue.city ? { addressLocality: venue.city } : {}),
            ...(venue.state ? { addressRegion: venue.state } : {}),
            ...(venue.country ? { addressCountry: venue.country.toUpperCase() } : {}),
          },
          ...(typeof venue.lat === "number" && typeof venue.lng === "number"
            ? {
                geo: {
                  "@type": "GeoCoordinates",
                  latitude: venue.lat,
                  longitude: venue.lng,
                },
              }
            : {}),
        }
      : null;

    const hasUpcoming = (result?.upcoming?.length ?? 0) > 0;

    return {
      meta: [
        { title },
        { name: "description", content: description },
        { name: "robots", content: venue && hasUpcoming ? "index,follow" : "noindex,follow" },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:url", content: url },
        { property: "og:image", content: image },
        { property: "og:image:alt", content: `${displayName} on ILWIR SPORTS` },
        { property: "og:type", content: "place" },
        { property: "og:site_name", content: "ILWIR SPORTS" },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
        { name: "twitter:image", content: image },
      ],
      links: [{ rel: "canonical", href: url }],
      scripts: localBusiness
        ? [
            {
              type: "application/ld+json",
              children: JSON.stringify({
                "@context": "https://schema.org",
                "@graph": [
                  localBusiness,
                  {
                    "@type": "BreadcrumbList",
                    "@id": `${url}#breadcrumb`,
                    itemListElement: [
                      {
                        "@type": "ListItem",
                        position: 1,
                        name: "Home",
                        item: "https://ilwirsports.app/",
                      },
                      {
                        "@type": "ListItem",
                        position: 2,
                        name: "Sessions",
                        item: "https://ilwirsports.app/sessions",
                      },
                      { "@type": "ListItem", position: 3, name: displayName, item: url },
                    ],
                  },
                ],
              }),
            },
          ]
        : [],
    };
  },
  component: VenueProfilePage,
  errorComponent: ({ error, reset }) => (
    <RouteErrorFallback
      source="route:venues.$slug"
      error={error}
      reset={reset}
      title="Venue not found or unavailable"
      description="We couldn't load this venue right now."
      primary={{ kind: "link", to: "/sessions", label: "Browse all venues" }}
      secondary={{ kind: "retry", label: "Retry" }}
    />
  ),
  notFoundComponent: () => (
    <RouteErrorFallback
      source="route:venues.$slug:notfound"
      error={new Error("venue not found")}
      reset={() => {}}
      title="Venue not found or unavailable"
      primary={{ kind: "link", to: "/sessions", label: "Browse all venues" }}
    />
  ),
});

function VenueProfilePage() {
  const { slug } = Route.useParams();
  const loaderData = Route.useLoaderData();
  const fetchProfile = useServerFn(getVenueProfileBySlugFn);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["venue-profile", slug],
    queryFn: () => fetchProfile({ data: { slug } }),
    initialData: loaderData,
    staleTime: 60_000,
  });

  if (isLoading) {
    return (
      <div className="mx-auto max-w-2xl p-6">
        <div className="h-40 w-full animate-pulse rounded-3xl bg-white/5" />
      </div>
    );
  }

  if (isError || isSoftFallback(data)) {
    return (
      <div className="mx-auto max-w-xl p-6 text-pearl" data-testid="venue-profile-failed">
        <p className="text-sm">Couldn't load this venue. Check your connection and try again.</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => refetch()}
            className="inline-flex min-h-11 items-center rounded-full border border-gold/40 bg-gold/10 px-4 text-xs font-semibold uppercase tracking-[0.16em] text-gold"
          >
            Try again
          </button>
          {/* A client on an older build retries into a function id the server
              no longer serves. Reloading is the only action that works then. */}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex min-h-11 items-center rounded-full border border-border px-4 text-xs font-semibold uppercase tracking-[0.16em] text-pearl"
          >
            Reload page
          </button>
        </div>
      </div>
    );
  }

  if (!data?.venue) {
    return (
      <div className="mx-auto max-w-xl p-6 text-pearl" data-testid="venue-profile-empty">
        <p className="text-sm">Venue not found.</p>
        <div className="mt-3">
          <BackButton fallbackTo="/sessions" label="Browse sessions" />
        </div>
      </div>
    );
  }

  const { venue, signals, upcoming, past_count } = data;
  const summarySentences = venueSummarySentences({
    name: venue.nickname || venue.name,
    city: venue.city,
    area_label: venue.area_label,
    state: venue.state,
    sports: (venue as any).sports ?? ((venue as any).primary_sport ? [(venue as any).primary_sport] : []),
    address: venue.address,
    sessionCount: upcoming.length,
  });
  const badge = classifyVenueBadge({
    popularity_score: venue.popularity_score,
    source: venue.source,
    featured: venue.featured ?? false,
    verified: venue.verified ?? false,
    session_count: signals?.session_count ?? 0,
    favorite_count: signals?.favorite_count ?? 0,
    recent_session_count: signals?.recent_session_count ?? 0,
    repeat_host_count: signals?.repeat_host_count ?? 0,
  });

  return (
    <div
      className="mx-auto max-w-2xl space-y-6 p-4 pb-24 text-pearl"
      data-testid="venue-profile-page"
    >
      <BackButton fallbackTo="/sessions" label="All sessions" />

      <header className="space-y-3 rounded-3xl border border-white/10 bg-card p-5 shadow-elegant">
        <h1 className="font-display text-2xl font-bold leading-tight">
          {venue.nickname || venue.name}
        </h1>
        <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-mist">
          <MapPin className="h-3.5 w-3.5 text-emerald-core" />
          <span>
            {[venue.area_label || venue.city, venue.state, (venue.country ?? "").toUpperCase()]
              .filter(Boolean)
              .join(", ") ||
              venue.address ||
              "Location pending"}
          </span>
        </div>
        <VenueMeta
          venue_badge={badge}
          sessionCountLabel={signals ? `${signals.session_count} total session${signals.session_count === 1 ? "" : "s"}` : undefined}
          venue_social={
            signals
              ? {
                  session_count: signals.session_count,
                  favorite_count: signals.favorite_count,
                  recent_session_count: signals.recent_session_count,
                }
              : null
          }
          venueId={venue.id}
          bucket="venue-profile"
          size="md"
          fallback="placeholder"
        />
        {past_count > 0 && (
          <p className="text-[12px] text-mist" data-testid="venue-profile-trust-line">
            <DiamondIcon className="mr-1 inline h-3 w-3 text-amber-300/80" />
            {past_count} session{past_count === 1 ? "" : "s"} hosted here
          </p>
        )}
      </header>

      {/*
        Measured on the deployed site, 2026-09-07: these pages render ~489
        characters of visible text — a header, an empty-state line and the
        footer — and 5 of the 6 sampled were `index,follow`. 80 of them are
        submitted in sitemap-venues.xml. That is a quarter of the site Google
        was asked to review, made of templates with nothing in them.

        The content to fix it already existed and was never rendered:
        venueSummaryParagraph builds a factual summary from name, place, sports,
        address and the real session count, and it was being used for the meta
        description only. Every clause traces to a database column and a missing
        value drops its sentence, so nothing here is invented — which is the
        whole point. A padded page is worse than a thin one.
      */}
      {(summarySentences.length > 0 || venue.address) && (
        <section
          className="space-y-3 rounded-3xl border border-white/10 bg-card/60 p-5"
          data-testid="venue-profile-summary"
        >
          <h2 className="font-display text-sm font-bold uppercase tracking-[0.18em] text-mist">
            About this venue
          </h2>
          {summarySentences.map((sentence) => (
            <p key={sentence} className="text-[13px] leading-relaxed text-pearl/90">
              {sentence}
            </p>
          ))}
          {venue.address && (
            <p className="flex items-start gap-1.5 text-[12px] leading-relaxed text-mist">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-core" aria-hidden />
              <span data-testid="venue-profile-address">{venue.address}</span>
            </p>
          )}
        </section>
      )}

      <section
        className="space-y-3 rounded-3xl border border-white/10 bg-card/60 p-5"
        data-testid="venue-profile-upcoming"
      >
        <h2 className="font-display text-sm font-bold uppercase tracking-[0.18em] text-mist">
          Upcoming sessions
        </h2>
        {upcoming.length === 0 ? (
          <div className="space-y-2" data-testid="venue-profile-upcoming-empty">
            <p className="text-[12px] text-mist">
              No upcoming sessions here yet. Be the first to host.
            </p>
            <Link
              to="/sessions/new"
              className="inline-flex rounded-full bg-emerald-glow px-4 py-2 text-xs font-semibold text-[#06090a]"
            >
              Host a session here
            </Link>
          </div>
        ) : (
          <ul className="space-y-2">
            {upcoming.map((s: VenueProfileSession) => (
              <li key={s.id}>
                <Link
                  to="/sessions/$sessionId"
                  params={{ sessionId: s.id }}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-white/5 bg-white/[0.02] px-3 py-2.5 hover:border-emerald-core/40"
                  data-testid="venue-profile-session-row"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-pearl">{s.title}</div>
                    <div className="flex items-center gap-2 text-[11px] text-mist">
                      <Calendar className="h-3 w-3 text-emerald-core" />
                      {new Date(s.start_at).toLocaleString(undefined, {
                        weekday: "short",
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                      <Users className="ml-1 h-3 w-3 text-emerald-core" />
                      {s.joined_count}
                      {s.capacity ? `/${s.capacity}` : ""}
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold text-emerald-glow">Open →</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

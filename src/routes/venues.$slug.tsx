import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, MapPin, Calendar, Users, Sparkles } from "lucide-react";
import { getVenueProfileBySlugFn } from "@/lib/venues.functions";
import { VenueMeta } from "@/components/sessions/VenueMeta";
import { classifyVenueBadge } from "@/lib/venues-utils";

export const Route = createFileRoute("/venues/$slug")({
  head: ({ params }) => ({
    meta: [
      { title: `Venue — ${params.slug} · ILWIR` },
      {
        name: "description",
        content: `See upcoming sessions, badges, and player activity for ${params.slug}.`,
      },
      { property: "og:title", content: `Venue — ${params.slug} · ILWIR` },
      { property: "og:description", content: "Trusted venues on ILWIR Sports." },
    ],
  }),
  component: VenueProfilePage,
  errorComponent: ({ error, reset }) => {
    const router = useRouter();
    return (
      <div className="mx-auto max-w-xl p-6 text-pearl">
        <p className="text-sm text-mist">Could not load venue.</p>
        <p className="mt-1 text-xs text-mist/70">{(error as Error)?.message}</p>
        <button
          onClick={() => {
            reset();
            router.invalidate();
          }}
          className="mt-3 rounded-full bg-emerald-core/15 px-3 py-1.5 text-xs font-semibold text-emerald-core"
        >
          Retry
        </button>
      </div>
    );
  },
  notFoundComponent: () => (
    <div className="mx-auto max-w-xl p-6 text-pearl">
      <p className="text-sm">Venue not found.</p>
      <Link to="/sessions" className="text-xs text-emerald-core">
        Browse sessions
      </Link>
    </div>
  ),
});

function VenueProfilePage() {
  const { slug } = Route.useParams();
  const fetchProfile = useServerFn(getVenueProfileBySlugFn);
  const { data, isLoading } = useQuery({
    queryKey: ["venue-profile", slug],
    queryFn: () => fetchProfile({ data: { slug } }),
    staleTime: 60_000,
  });

  if (isLoading) {
    return (
      <div className="mx-auto max-w-2xl p-6">
        <div className="h-40 w-full animate-pulse rounded-3xl bg-white/5" />
      </div>
    );
  }

  if (!data?.venue) {
    return (
      <div
        className="mx-auto max-w-xl p-6 text-pearl"
        data-testid="venue-profile-empty"
      >
        <p className="text-sm">Venue not found.</p>
        <Link to="/sessions" className="mt-3 inline-flex items-center gap-1 text-xs text-emerald-core">
          <ArrowLeft className="h-3 w-3" /> Browse sessions
        </Link>
      </div>
    );
  }

  const { venue, signals, upcoming, past_count } = data;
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
      <Link
        to="/sessions"
        className="inline-flex items-center gap-1 text-[12px] text-mist hover:text-pearl"
      >
        <ArrowLeft className="h-3 w-3" /> All sessions
      </Link>

      <header className="space-y-3 rounded-3xl border border-white/10 bg-card p-5 shadow-elegant">
        <h1 className="font-display text-2xl font-bold leading-tight">
          {venue.nickname || venue.name}
        </h1>
        <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-mist">
          <MapPin className="h-3.5 w-3.5 text-emerald-core" />
          <span>
            {[venue.area_label || venue.city, venue.state, (venue.country ?? "").toUpperCase()]
              .filter(Boolean)
              .join(", ") || venue.address || "Location pending"}
          </span>
        </div>
        <VenueMeta
          venue_badge={badge}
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
          <p
            className="text-[12px] text-mist"
            data-testid="venue-profile-trust-line"
          >
            <Sparkles className="mr-1 inline h-3 w-3 text-amber-300/80" />
            {past_count} session{past_count === 1 ? "" : "s"} hosted here
          </p>
        )}
      </header>

      <section
        className="space-y-3 rounded-3xl border border-white/10 bg-card/60 p-5"
        data-testid="venue-profile-upcoming"
      >
        <h2 className="font-display text-sm font-bold uppercase tracking-[0.18em] text-mist">
          Upcoming sessions
        </h2>
        {upcoming.length === 0 ? (
          <p className="text-[12px] text-mist/70" data-testid="venue-profile-upcoming-empty">
            No upcoming sessions here yet. Be the first to host.
          </p>
        ) : (
          <ul className="space-y-2">
            {upcoming.map((s) => (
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

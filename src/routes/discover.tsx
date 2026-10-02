/**
 * /discover — public Discover surface.
 *
 * Renders the full set of discovery rails (Trending Sports, Popular
 * Cities/Countries, Latest Sessions/Clubs/Articles, Related Sports,
 * Around The World) from real indexed data via getDiscoveryRails.
 * Map view remains accessible via the top CTA.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { Map as MapIcon } from "lucide-react";
import { buildFallbackPayload, getDiscoveryRails } from "@/lib/discovery-rails.functions";
import { withDeadline, SSR_LOADER_DEADLINE_MS } from "@/lib/ssr-deadline";
import { DiscoveryRails } from "@/components/seo/DiscoveryRails";
import { APP_BRAND, shareUrl } from "@/lib/routes";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { Compass } from "lucide-react";

export const Route = createFileRoute("/discover")({
  head: () => ({
    meta: [
      { title: `Discover — ${APP_BRAND}` },
      {
        name: "description",
        content:
          "Discover trending sports, popular cities and countries, the latest sessions, clubs and articles across ILWIR.",
      },
      { property: "og:title", content: `Discover on ${APP_BRAND}` },
      {
        property: "og:description",
        content:
          "Trending sports, popular cities, latest sessions and clubs — all real, all indexed.",
      },
      { property: "og:url", content: shareUrl.discover() },
    ],
    links: [{ rel: "canonical", href: shareUrl.discover() }],
  }),
  // Timeout → static taxonomy rails (same payload the server fn serves when the DB is slow).
  loader: () =>
    withDeadline(
      getDiscoveryRails({ data: {} }),
      SSR_LOADER_DEADLINE_MS,
      buildFallbackPayload({}),
      "discover rails",
    ),
  errorComponent: () => (
    <main className="mx-auto max-w-3xl px-5 pt-10">
      <ErrorState
        title="Discover is temporarily unavailable"
        description="We couldn't load the latest sports, cities, and clubs. Please try again in a moment."
      />
    </main>
  ),
  notFoundComponent: () => (
    <main className="mx-auto max-w-3xl px-5 pt-10">
      <EmptyState
        icon={Compass}
        title="Nothing to discover yet"
        description="New sessions, clubs, and articles will show up here as the community grows."
      />
    </main>
  ),
  component: DiscoverPage,
});

function DiscoverPage() {
  const rails = Route.useLoaderData();
  return (
    <main className="mx-auto max-w-5xl px-5 pb-24 pt-6">
      <header className="mb-6 flex items-end justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.4em] text-gold">
            DISCOVER ILWIR
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold text-pearl md:text-4xl">
            Real sports, real people, real places.
          </h1>
        </div>
        <Link
          to="/sessions/map"
          className="inline-flex items-center gap-1.5 rounded-full border border-emerald-core/40 bg-emerald-core/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-emerald-glow hover:bg-emerald-core/20"
        >
          <MapIcon className="h-3.5 w-3.5" /> Map
        </Link>
      </header>

      <DiscoveryRails rails={rails} heading="DISCOVER MORE" />
    </main>
  );
}

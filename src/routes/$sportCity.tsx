/**
 * Parameterized public city page — /[sport]-[city].
 *
 * Matches slugs like /futsal-kuala-lumpur, /badminton-petaling-jaya,
 * /padel-mont-kiara, /pickleball-shah-alam — scaling to 50+ combos
 * without hand-coded route files.
 *
 * Static city pages (e.g. futsal-kuala-lumpur.tsx) take precedence, and
 * unknown slugs throw notFound() so we don't pollute search with empty shells.
 *
 * ⚠️ In practice this route is currently SHADOWED. `/$locale` is also a single
 * dynamic segment at the root and wins the match, so a slug without a static
 * file (e.g. /padel-kuala-lumpur) never reaches this loader. The canonical
 * hub URLs that are actually generated and listed in sitemap-sports.xml are
 * the nested `/sports/<sport>/<city>` form, so nothing is missing from search
 * — but do not add a sport-city combo here and expect it to serve. Add a
 * static route file, or use the /sports/ hub.
 */
import { createFileRoute, notFound } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { PublicCityPage } from "@/components/seo/PublicCityPage";
import { buildCitySeoHead } from "@/lib/seo-public-meta";
import {
  getCitySeoData,
  parseSportCitySlug,
  slugToCityName,
  slugToSportName,
} from "@/lib/seo-public.functions";
import { withDeadline, SSR_LOADER_DEADLINE_MS } from "@/lib/ssr-deadline";
import { buildCitySeoFaqs, hasCitySeoContent, noindexEmptyCityPage } from "@/lib/city-seo-content";

export const Route = createFileRoute("/$sportCity")({
  loader: async ({ params }) => {
    const parsed = parseSportCitySlug(params.sportCity);
    if (!parsed) throw notFound();
    // Same empty shell the server fn returns on a DB failure.
    const degraded = {
      sport: slugToSportName(parsed.sportSlug),
      city: slugToCityName(parsed.citySlug),
      ...parsed,
      clubs: [],
      sessions: [],
      summary: { count: 0, priceRanges: [] },
      tournaments: [],
      profiles: [],
      trendingSports: [],
    };
    return withDeadline(
      getCitySeoData({ data: parsed }),
      SSR_LOADER_DEADLINE_MS,
      degraded,
      "$sportCity city-seo",
    );
  },
  head: ({ params, loaderData }) => {
    const parsed = parseSportCitySlug(params.sportCity);
    if (!parsed) return { meta: [{ title: "Not found" }] };
    const sport = loaderData?.sport ?? slugToSportName(parsed.sportSlug);
    const city = loaderData?.city ?? slugToCityName(parsed.citySlug);
    const summary = loaderData?.summary ?? { count: 0, priceRanges: [] };
    const head = buildCitySeoHead({
      sport,
      city,
      path: `/${params.sportCity}`,
      faqs: buildCitySeoFaqs(sport, city, summary),
    });
    return noindexEmptyCityPage(head, hasCitySeoContent(loaderData));
  },
  notFoundComponent: () => (
    <div className="grid min-h-dvh place-items-center bg-background px-6 text-center">
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold">ILWIR SPORTS</p>
        <h1 className="mt-3 font-display text-3xl font-bold text-pearl">Page not found</h1>
        <p className="mt-2 text-sm text-mist">This city or sport isn't on ILWIR yet.</p>
        <a
          href="/sports-malaysia"
          className="mt-6 inline-block rounded-full bg-gold px-6 py-3 text-xs font-bold uppercase tracking-[0.2em] text-background"
        >
          Explore Malaysia
        </a>
      </div>
    </div>
  ),
  component: CityRoute,
});

function CityRoute() {
  const data = Route.useLoaderData();
  const params = Route.useParams();
  const parsed = parseSportCitySlug(params.sportCity)!;

  // Optional client-side refetch via useServerFn keeps imports clean & matches lint patterns
  const fetcher = useServerFn(getCitySeoData);
  const { data: live } = useQuery({
    queryKey: ["city-seo", params.sportCity],
    queryFn: () => fetcher({ data: parsed }),
    initialData: data,
    staleTime: 5 * 60 * 1000,
  });

  const d = live ?? data;
  return (
    <PublicCityPage
      sport={d.sport}
      city={d.city}
      sportSlug={d.sportSlug}
      citySlug={d.citySlug}
      clubs={d.clubs}
      sessions={d.sessions}
      tournaments={d.tournaments}
      profiles={d.profiles}
      trendingSports={d.trendingSports}
      summary={d.summary}
      faqs={buildCitySeoFaqs(d.sport, d.city, d.summary)}
    />
  );
}

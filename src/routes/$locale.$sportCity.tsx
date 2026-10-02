/**
 * Locale-aware city × sport page — `/{lang}-{country}/{sport}-{city}`.
 *
 * Reuses the existing PublicCityPage shell with localized head metadata,
 * hreflang alternates, and JSON-LD `inLanguage` per locale.
 */
import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { PublicCityPage } from "@/components/seo/PublicCityPage";
import {
  getCitySeoData,
  parseSportCitySlug,
  slugToCityName,
  slugToSportName,
} from "@/lib/seo-public.functions";
import { withDeadline, SSR_LOADER_DEADLINE_MS } from "@/lib/ssr-deadline";
import { parseLocale, localesForCountry, DEFAULT_LOCALE, type Locale } from "@/lib/locales";
import {
  t,
  localizedSportName,
  localizedCityName,
  countryDisplayName,
  localizedPath,
} from "@/lib/seo-i18n";
import { APP_ORIGIN, APP_BRAND } from "@/lib/routes";

function buildLocalizedFaqs(locale: Locale, sport: string, city: string, country: string) {
  return [
    {
      q: t(locale.lang, "faqWhere", { sport, city, country, currency: locale.currency }),
      a: t(locale.lang, "faqWhereA", { sport, city, country, currency: locale.currency }),
    },
    {
      q: t(locale.lang, "faqCost", { sport, city, country, currency: locale.currency }),
      a: t(locale.lang, "faqCostA", { sport, city, country, currency: locale.currency }),
    },
    {
      q: t(locale.lang, "faqHost", { sport, city, country, currency: locale.currency }),
      a: t(locale.lang, "faqHostA", { sport, city, country, currency: locale.currency }),
    },
  ];
}

function buildLocalizedHead(opts: {
  locale: Locale;
  sport: string;
  city: string;
  sportSlug: string;
  citySlug: string;
}) {
  const { locale, sport, city, sportSlug, citySlug } = opts;
  const country = countryDisplayName(locale.country, locale.lang);
  const path = localizedPath.sportCity(locale, sportSlug, citySlug);
  const url = `${APP_ORIGIN}${path}`;
  const title = t(locale.lang, "cityTitle", { sport, city, country, currency: locale.currency });
  const description = t(locale.lang, "cityDescription", {
    sport,
    city,
    country,
    currency: locale.currency,
  });

  // hreflang alternates — every locale supported in this country plus x-default
  const alternates = localesForCountry(locale.country).map((alt) => ({
    rel: "alternate" as const,
    hrefLang: alt.code,
    href: `${APP_ORIGIN}${localizedPath.sportCity(alt, sportSlug, citySlug)}`,
  }));
  alternates.push({
    rel: "alternate",
    hrefLang: "x-default",
    href: `${APP_ORIGIN}${localizedPath.sportCity(DEFAULT_LOCALE, sportSlug, citySlug)}`,
  });

  const faqs = buildLocalizedFaqs(locale, sport, city, country);

  return {
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:url", content: url },
      { property: "og:locale", content: locale.ogLocale },
      { property: "og:type", content: "website" },
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: description },
      { name: "twitter:card", content: "summary_large_image" },
      {
        name: "keywords",
        content: `${sport.toLowerCase()} ${city.toLowerCase()}, ${sport.toLowerCase()} ${country.toLowerCase()}, sports ${country.toLowerCase()}`,
      },
    ],
    links: [
      { rel: "canonical", href: url },
      ...alternates.map((a) => ({ rel: a.rel, hrefLang: a.hrefLang, href: a.href })),
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "WebPage",
              name: title,
              url,
              inLanguage: locale.code,
              isPartOf: { "@type": "WebSite", name: APP_BRAND, url: APP_ORIGIN },
              about: { "@type": "SportsActivityLocation", name: `${sport} in ${city}` },
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                {
                  "@type": "ListItem",
                  position: 1,
                  name: country,
                  item: `${APP_ORIGIN}${localizedPath.marketHome(locale)}`,
                },
                { "@type": "ListItem", position: 2, name: sport, item: url },
                { "@type": "ListItem", position: 3, name: city, item: url },
              ],
            },
            {
              "@type": "FAQPage",
              inLanguage: locale.code,
              mainEntity: faqs.map((f) => ({
                "@type": "Question",
                name: f.q,
                acceptedAnswer: { "@type": "Answer", text: f.a },
              })),
            },
          ],
        }),
      },
    ],
  };
}

export const Route = createFileRoute("/$locale/$sportCity")({
  loader: async ({ params }) => {
    const locale = parseLocale(params.locale);
    if (!locale)
      throw redirect({
        to: "/$locale/$sportCity",
        params: { locale: DEFAULT_LOCALE.code.toLowerCase(), sportCity: params.sportCity },
      });
    const parsed = parseSportCitySlug(params.sportCity);
    if (!parsed) throw notFound();
    // Same empty shell the server fn returns on a DB failure.
    const degraded = {
      sport: slugToSportName(parsed.sportSlug),
      city: slugToCityName(parsed.citySlug),
      ...parsed,
      clubs: [],
      sessions: [],
      tournaments: [],
      profiles: [],
      trendingSports: [],
    };
    const data = await withDeadline(
      getCitySeoData({ data: parsed }),
      SSR_LOADER_DEADLINE_MS,
      degraded,
      "$locale.$sportCity city-seo",
    );
    return { ...data, locale };
  },
  head: ({ params, loaderData }) => {
    const locale = loaderData?.locale ?? parseLocale(params.locale) ?? DEFAULT_LOCALE;
    const parsed = parseSportCitySlug(params.sportCity);
    if (!parsed) return { meta: [{ title: "Not found" }] };
    const sport = loaderData?.sport
      ? localizedSportName(parsed.sportSlug, locale.lang)
      : localizedSportName(parsed.sportSlug, locale.lang);
    const city =
      localizedCityName(parsed.citySlug, locale.lang) ||
      loaderData?.city ||
      slugToCityName(parsed.citySlug);
    const head = buildLocalizedHead({
      locale,
      sport,
      city: city || slugToCityName(parsed.citySlug),
      sportSlug: parsed.sportSlug,
      citySlug: parsed.citySlug,
    });
    const hasRealLocalContent = Boolean(
      loaderData &&
      [loaderData.sessions, loaderData.clubs, loaderData.tournaments, loaderData.profiles].some(
        (items) => Array.isArray(items) && items.length > 0,
      ),
    );
    if (!hasRealLocalContent) {
      head.meta.push({ name: "robots", content: "noindex, follow" });
    }
    return head;
  },
  notFoundComponent: () => (
    <div className="grid min-h-dvh place-items-center bg-background px-6 text-center">
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold">ILWIR SPORTS</p>
        <h1 className="mt-3 font-display text-3xl font-bold text-pearl">Page not found</h1>
        <p className="mt-2 text-sm text-mist">This city or sport isn't on ILWIR yet.</p>
        <a
          href="/"
          className="mt-6 inline-flex min-h-[44px] items-center rounded-full bg-gold px-6 py-3 text-xs font-bold uppercase tracking-[0.2em] text-background"
        >
          Back home
        </a>
      </div>
    </div>
  ),
  component: LocaleCityRoute,
});

function LocaleCityRoute() {
  const data = Route.useLoaderData();
  const params = Route.useParams();
  const parsed = parseSportCitySlug(params.sportCity)!;
  const fetcher = useServerFn(getCitySeoData);
  const { data: live } = useQuery({
    queryKey: ["city-seo", params.locale, params.sportCity],
    queryFn: () => fetcher({ data: parsed }),
    initialData: data,
    staleTime: 5 * 60 * 1000,
  });
  const d = live ?? data;
  const locale = data.locale;
  const sportLocalized = localizedSportName(parsed.sportSlug, locale.lang);
  const cityLocalized = localizedCityName(parsed.citySlug, locale.lang) || d.city;
  const country = countryDisplayName(locale.country, locale.lang);
  const faqs = buildLocalizedFaqs(locale, sportLocalized, cityLocalized, country);
  return (
    <PublicCityPage
      sport={sportLocalized}
      city={cityLocalized}
      sportSlug={d.sportSlug}
      citySlug={d.citySlug}
      clubs={d.clubs}
      sessions={d.sessions}
      tournaments={d.tournaments}
      profiles={d.profiles}
      trendingSports={d.trendingSports}
      faqs={faqs}
    />
  );
}

void slugToSportName;

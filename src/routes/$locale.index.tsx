/**
 * Locale market home — `/{lang}-{country}`.
 *
 * Light shell pointing at the sports & cities supported in that
 * market. Acts as the localized landing page for international SEO.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { parseLocale, countryProfile, DEFAULT_LOCALE, type Locale } from "@/lib/locales";
import {
  t,
  countryDisplayName,
  localizedSportName,
  localizedCityName,
  localizedPath,
} from "@/lib/seo-i18n";
import { APP_ORIGIN, APP_BRAND } from "@/lib/routes";

export const Route = createFileRoute("/$locale/")({
  head: ({ params }) => {
    const locale: Locale = parseLocale(params.locale) ?? DEFAULT_LOCALE;
    const country = countryDisplayName(locale.country, locale.lang);
    const path = localizedPath.marketHome(locale);
    const url = `${APP_ORIGIN}${path}`;
    const title = t(locale.lang, "marketHomeTitle", { country, currency: locale.currency });
    const description = t(locale.lang, "marketHomeDescription", {
      country,
      currency: locale.currency,
    });
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:url", content: url },
        { property: "og:locale", content: locale.ogLocale },
        { property: "og:type", content: "website" },
      ],
      links: [{ rel: "canonical", href: url }],
      scripts: [
        {
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "WebPage",
            inLanguage: locale.code,
            name: title,
            url,
            isPartOf: { "@type": "WebSite", name: APP_BRAND, url: APP_ORIGIN },
          }),
        },
      ],
    };
  },
  component: MarketHome,
});

function MarketHome() {
  const params = Route.useParams();
  const locale = parseLocale(params.locale) ?? DEFAULT_LOCALE;
  const profile = countryProfile(locale.country)!;
  const country = countryDisplayName(locale.country, locale.lang);

  return (
    <main className="mx-auto max-w-5xl px-6 py-16">
      <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold">
        {locale.flag} {locale.code}
      </p>
      <h1 className="mt-3 font-display text-4xl font-bold text-pearl md:text-5xl">
        {t(locale.lang, "marketHomeTitle", { country, currency: locale.currency })
          .split("|")[0]
          .trim()}
      </h1>
      <p className="mt-4 max-w-2xl text-mist">
        {t(locale.lang, "marketHomeDescription", { country, currency: locale.currency })}
      </p>

      <section className="mt-12">
        <h2 className="text-[11px] font-bold uppercase tracking-[0.3em] text-gold">
          Sports × Cities
        </h2>
        <div className="mt-5 grid gap-3 sm:grid-cols-2 md:grid-cols-3">
          {profile.sports.flatMap((sport) =>
            profile.cities.slice(0, 4).map((city) => (
              <Link
                key={`${sport}-${city}`}
                to="/$locale/$sportCity"
                params={{ locale: locale.code.toLowerCase(), sportCity: `${sport}-${city}` }}
                className="rounded-2xl border border-gold/20 bg-card/40 p-4 backdrop-blur-md transition hover:border-gold/40"
              >
                <p className="text-[10px] uppercase tracking-[0.3em] text-mist">
                  {localizedSportName(sport, locale.lang)}
                </p>
                <p className="mt-1 font-display text-lg text-pearl">
                  {localizedCityName(city, locale.lang)}
                </p>
              </Link>
            )),
          )}
        </div>
      </section>
    </main>
  );
}

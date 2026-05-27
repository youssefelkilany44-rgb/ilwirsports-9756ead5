/**
 * Global markets discovery hub — `/markets`.
 *
 * Lightweight, SSR-friendly index that crawlers (Google, Bing) and AI
 * search engines (ChatGPT, Perplexity, Gemini, Google AI Overview)
 * use to discover every country × language × sport × city in the
 * ILWIR network. Pure links + headings, no client JS required.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { COUNTRIES, localesForCountry } from "@/lib/locales";
import { localizedPath, localizedSportName, localizedCityName } from "@/lib/seo-i18n";
import { APP_ORIGIN, APP_BRAND } from "@/lib/routes";

const TITLE = "Global Markets — ILWIR Sports worldwide";
const DESCRIPTION =
  "ILWIR Sports across the world — explore sports, clubs, sessions and tournaments in 16+ countries from Kuala Lumpur to London, Dubai, Istanbul, Jakarta, Cairo, New York and Tokyo.";

export const Route = createFileRoute("/markets")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:url", content: `${APP_ORIGIN}/markets` },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "canonical", href: `${APP_ORIGIN}/markets` },
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: TITLE,
          description: DESCRIPTION,
          url: `${APP_ORIGIN}/markets`,
          isPartOf: { "@type": "WebSite", name: APP_BRAND, url: APP_ORIGIN },
          hasPart: COUNTRIES.map((c) => ({
            "@type": "Place",
            name: c.name,
            address: { "@type": "PostalAddress", addressCountry: c.country },
          })),
        }),
      },
    ],
  }),
  component: MarketsPage,
});

function MarketsPage() {
  return (
    <main className="mx-auto max-w-6xl px-6 py-12 text-pearl">
      <header className="mb-12">
        <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold">
          ILWIR SPORTS · GLOBAL
        </p>
        <h1 className="mt-3 font-display text-4xl font-bold sm:text-5xl">
          Sports communities worldwide
        </h1>
        <p className="mt-4 max-w-2xl text-base text-mist">
          Explore ILWIR across {COUNTRIES.length} countries — discover clubs,
          sessions, tournaments and athletes in every supported city.
        </p>
      </header>

      <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-3">
        {COUNTRIES.map((country) => {
          const locales = localesForCountry(country.country);
          const primary = locales[0];
          return (
            <section key={country.country} className="rounded-2xl border border-mist/10 bg-card/30 p-6">
              <header className="mb-4 flex items-center gap-3">
                <span className="text-2xl" aria-hidden>{country.flag}</span>
                <div>
                  <h2 className="font-display text-xl font-bold">{country.name}</h2>
                  <p className="text-[10px] uppercase tracking-[0.2em] text-mist">
                    {locales.map((l) => l.code).join(" · ")}
                  </p>
                </div>
              </header>

              <div className="mb-4">
                <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.2em] text-gold/70">Sports</p>
                <ul className="flex flex-wrap gap-2">
                  {country.sports.slice(0, 6).map((sport) => (
                    <li key={sport}>
                      <Link
                        to={primary ? localizedPath.sportCity(primary, sport, country.cities[0]) : "/"}
                        className="rounded-full bg-mist/5 px-3 py-1 text-xs text-pearl hover:bg-gold/20"
                      >
                        {primary ? localizedSportName(sport, primary.lang) : sport}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.2em] text-gold/70">Cities</p>
                <ul className="space-y-1 text-sm">
                  {country.cities.slice(0, 5).map((city) => {
                    const sport = country.sports[0];
                    return (
                      <li key={city}>
                        <Link
                          to={primary ? localizedPath.sportCity(primary, sport, city) : "/"}
                          className="text-mist hover:text-gold"
                        >
                          {primary ? localizedCityName(city, primary.lang) : city}
                          <span className="ml-2 text-xs text-mist/60">
                            · {primary ? localizedSportName(sport, primary.lang) : sport}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>

              {locales.length > 1 ? (
                <div className="mt-4 border-t border-mist/10 pt-3">
                  <p className="text-[10px] uppercase tracking-[0.2em] text-mist/60">Languages</p>
                  <div className="mt-1 flex flex-wrap gap-2 text-xs">
                    {locales.map((l) => (
                      <Link key={l.code} to={localizedPath.marketHome(l)} className="text-mist hover:text-gold">
                        {l.lang.toUpperCase()}
                      </Link>
                    ))}
                  </div>
                </div>
              ) : null}
            </section>
          );
        })}
      </div>

      <footer className="mt-16 border-t border-mist/10 pt-6 text-sm text-mist">
        Don't see your city?{" "}
        <Link to="/" className="text-gold hover:underline">
          Tell us where ILWIR should land next
        </Link>
        .
      </footer>
    </main>
  );
}

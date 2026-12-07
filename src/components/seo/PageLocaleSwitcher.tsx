/**
 * PageLocaleSwitcher — crawlable language/country switcher that
 * preserves the current page slug across every supported locale.
 *
 * Renders plain <a> tags grouped by country so both crawlers and
 * users can pivot a page (city, club, tournament, session, athlete)
 * into any market without losing context. The component derives the
 * "active" locale from window.location.pathname at mount; SSR output
 * shows the entire list (every alternate is crawlable).
 */
import { useEffect, useState } from "react";
import {
  COUNTRIES,
  ALL_LOCALES,
  localesForCountry,
  localePathPrefix,
  type Locale,
} from "@/lib/locales";
import { countryForLegacyCitySlug, localizedPath } from "@/lib/seo-i18n";

type Kind =
  // hasContent=false means every locale twin of this page is noindex
  // (thin city shell), so no locale link may be rendered at all.
  | { kind: "sportCity"; sportSlug: string; citySlug: string; hasContent?: boolean }
  | { kind: "club"; slug: string }
  | { kind: "tournament"; id: string }
  | { kind: "session"; slug: string }
  | { kind: "athlete"; handle: string };

function buildHref(locale: Locale, target: Kind): string {
  switch (target.kind) {
    case "sportCity":
      return localizedPath.sportCity(locale, target.sportSlug, target.citySlug);
    case "club":
      return localizedPath.club(locale, target.slug);
    case "tournament":
      return localizedPath.tournament(locale, target.id);
    case "session":
      return localizedPath.session(locale, target.slug);
    case "athlete":
      return `${localePathPrefix(locale)}/u/${target.handle}`;
  }
}

export function PageLocaleSwitcher(props: Kind & { compact?: boolean }) {
  const [activeCode, setActiveCode] = useState<string | null>(null);
  const countries =
    props.kind === "sportCity"
      ? COUNTRIES.filter((c) => c.country === countryForLegacyCitySlug(props.citySlug))
      : COUNTRIES;
  // A locale twin of a noindex shell is itself noindex; when the city page
  // has content, only that market's own locales resolve to a real page.
  const localesFor = (countryCode: (typeof COUNTRIES)[number]["country"]) =>
    props.kind === "sportCity"
      ? localesForCountry(countryCode)
      : ALL_LOCALES.filter((l) => l.country === countryCode);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const m = window.location.pathname.match(/^\/([a-z]{2}-[a-z]{2})(?:\/|$)/i);
    setActiveCode(m ? m[1].toLowerCase() : null);
  }, []);

  // City pages are not interchangeable across countries, and a thin city
  // page has only noindex twins: link nothing rather than dead or noindexed
  // URLs (GSC 2026-12-07 crawl-budget finding). Runs after the hooks so the
  // hook order never changes between renders.
  if (props.kind === "sportCity" && props.hasContent === false) return null;

  return (
    <section className="mt-14 rounded-3xl border border-gold/20 bg-card/40 p-6 backdrop-blur-md">
      <h2 className="font-display text-lg font-bold text-pearl">Worldwide on ILWIR</h2>
      <p className="mt-1 text-[12px] text-mist">Open this page in another language or market.</p>
      <ul className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {countries.map((c) => {
          const locales = localesFor(c.country);
          return (
            <li key={c.country}>
              <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold">
                <span className="mr-1">{c.flag}</span>
                {c.name}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {locales.map((l) => {
                  const active = activeCode === l.code.toLowerCase();
                  return (
                    <a
                      key={l.code}
                      href={buildHref(l, props)}
                      hrefLang={l.code}
                      aria-current={active ? "page" : undefined}
                      className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] uppercase tracking-wider transition ${
                        active
                          ? "border-gold bg-gold text-background"
                          : "border-gold/20 bg-background/40 text-pearl hover:border-gold/40"
                      }`}
                    >
                      {l.lang}
                    </a>
                  );
                })}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

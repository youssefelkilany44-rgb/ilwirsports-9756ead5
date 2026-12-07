/**
 * Global markets discovery hub — `/markets`.
 *
 * Lightweight, SSR-friendly index that crawlers (Google, Bing) and AI
 * search engines (ChatGPT, Perplexity, Gemini, Google AI Overview)
 * use to discover every country × language × sport × city in the
 * ILWIR network.
 *
 * Interactivity (added):
 *  - free-text search across countries / cities / sports
 *  - sport + city dropdown filters (URL-synced via search params)
 *  - in-page locale switcher that preserves the active sport + city
 *    selection so a user who picked "Padel in Dubai (EN)" can jump
 *    straight to the AR-AE version of that landing page.
 *
 * The default render (no search params) emits the full crawlable
 * grid — filters only narrow what the visitor sees, never what the
 * crawler indexes.
 */
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  getIndexableSportCityLinks,
  isIndexableSportCityLink,
  type IndexableSportCityLink,
} from "@/lib/seo-indexable-links";
import { withDeadline, SSR_LOADER_DEADLINE_MS } from "@/lib/ssr-deadline";
import { zodValidator, fallback } from "@tanstack/zod-adapter";
import { z } from "zod";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  COUNTRIES,
  ALL_LOCALES,
  DEFAULT_LOCALE,
  localesForCountry,
  type Locale,
} from "@/lib/locales";
import { localizedPath, localizedSportName, localizedCityName } from "@/lib/seo-i18n";
import { APP_ORIGIN, APP_BRAND } from "@/lib/routes";
import { useDebounce } from "@/hooks/use-debounce";
import { track } from "@/lib/analytics";

const TITLE = "Global Markets — ILWIR Sports worldwide";
const DESCRIPTION =
  "ILWIR Sports across the world — explore sports, clubs, sessions and tournaments in 16+ countries from Kuala Lumpur to London, Dubai, Istanbul, Jakarta, Cairo, New York and Tokyo.";

// OPTIONAL, not defaulted. `.default("")` made validateSearch return
// {q:"",sport:"",city:""} for a bare /markets, which differs from the empty
// search TanStack was given, so the router rewrote the URL — measured on the
// deployed site 2026-09-07: GET /markets -> 307 -> /markets?q=&sport=&city=.
// sitemap-pages.xml submits /markets, and the filtered page's canonical points
// back at /markets, so Google was handed a URL that redirects to a page that
// points back at the redirect. Defaults belong at the point of use.
const searchSchema = z.object({
  q: fallback(z.string(), "").optional(),
  sport: fallback(z.string(), "").optional(),
  city: fallback(z.string(), "").optional(),
});

export const Route = createFileRoute("/markets")({
  validateSearch: zodValidator(searchSchema),
  // Surface the "any filter active?" flag to head() so we can emit
  // noindex on filtered variants. Canonical always points at the
  // unfiltered hub, so crawlers consolidate signals there.
  loaderDeps: ({ search }) => ({
    hasFilters: Boolean(search.q || search.sport || search.city),
  }),
  loader: async ({ deps }) => {
    // City links are gated to pages that would render 200 with real public
    // content (hasCitySeoContent parity). Degrades to an empty set on any
    // failure: the hub then shows market homes only, never a dead link.
    const indexableLinks = await withDeadline(
      getIndexableSportCityLinks(),
      SSR_LOADER_DEADLINE_MS,
      [] as IndexableSportCityLink[],
      "markets indexable-links",
    );
    return { hasFilters: deps.hasFilters, indexableLinks };
  },
  head: ({ loaderData }) => {
    const hasFilters = Boolean(loaderData?.hasFilters);
    const meta: Array<Record<string, string>> = [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      // og:url always reflects the canonical, unfiltered hub.
      { property: "og:url", content: `${APP_ORIGIN}/markets` },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ];
    if (hasFilters) {
      // Filtered views are personalization, not separate documents —
      // crawlers should ignore q/sport/city permutations and only
      // index the canonical hub.
      meta.push({ name: "robots", content: "noindex,follow" });
    }
    return {
      meta,
      // Canonical is always the unfiltered URL — never includes
      // search params — so PageRank consolidates on /markets.
      links: [{ rel: "canonical", href: `${APP_ORIGIN}/markets` }],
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
    };
  },
  component: MarketsPage,
});

/** Distinct, sorted sport slugs across every country. */
const ALL_SPORTS = Array.from(new Set(COUNTRIES.flatMap((c) => c.sports))).sort();
/** Distinct, sorted city slugs across every country. */
const ALL_CITIES = Array.from(new Set(COUNTRIES.flatMap((c) => c.cities))).sort();

function MarketsPage() {
  const { q = "", sport = "", city = "" } = Route.useSearch();
  const { indexableLinks } = Route.useLoaderData();
  const navigate = useNavigate({ from: "/markets" });
  const [draft, setDraft] = useState(q);
  // Debounce the free-text input so we sync the URL ~300ms after the
  // user stops typing — no submit button required and we don't push a
  // history entry on every keystroke.
  const debouncedDraft = useDebounce(draft.trim(), 300);
  const lastSyncedQ = useRef(q);

  // Keep the local draft in sync if the URL changes externally (back
  // button, locale switcher, deep link).
  useEffect(() => {
    if (q !== lastSyncedQ.current) {
      setDraft(q);
      lastSyncedQ.current = q;
    }
  }, [q]);

  // Push the debounced search term into the URL + analytics.
  useEffect(() => {
    if (debouncedDraft === q) return;
    lastSyncedQ.current = debouncedDraft;
    navigate({
      search: (prev: { q?: string; sport?: string; city?: string }) => ({
        q: debouncedDraft,
        sport: prev.sport ?? "",
        city: prev.city ?? "",
      }),
      replace: true,
    });
    if (debouncedDraft.length > 0) {
      track("markets_filter_applied", { field: "q", value: debouncedDraft });
    } else {
      track("markets_filter_cleared", { field: "q" });
    }
  }, [debouncedDraft, q, navigate]);

  // Localized labels for the sport/city dropdowns. Slugs remain the
  // URL-synced source of truth — only the option text is translated.
  const sportOptions = useMemo(
    () =>
      ALL_SPORTS.map((slug) => ({
        slug,
        label: localizedSportName(slug, DEFAULT_LOCALE.lang),
      })).sort((a, b) => a.label.localeCompare(b.label)),
    [],
  );
  const cityOptions = useMemo(
    () =>
      ALL_CITIES.map((slug) => ({
        slug,
        label: localizedCityName(slug, DEFAULT_LOCALE.lang),
      })).sort((a, b) => a.label.localeCompare(b.label)),
    [],
  );

  // Filter the country list down based on the live URL state.
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return COUNTRIES.map((c) => {
      const sports = c.sports.filter((s) => (sport ? s === sport : true));
      const cities = c.cities.filter((ci) => (city ? ci === city : true));
      if (sport && sports.length === 0) return null;
      if (city && cities.length === 0) return null;
      if (needle) {
        const hay = `${c.name} ${c.country} ${sports.join(" ")} ${cities.join(" ")}`.toLowerCase();
        if (!hay.includes(needle)) return null;
      }
      return { ...c, sports, cities };
    }).filter(Boolean) as Array<(typeof COUNTRIES)[number]>;
  }, [q, sport, city]);

  function setFilter(field: "sport" | "city", value: string) {
    navigate({
      search: (prev: { q?: string; sport?: string; city?: string }) => ({
        q: prev.q ?? "",
        sport: prev.sport ?? "",
        city: prev.city ?? "",
        [field]: value,
      }),
      replace: true,
    });
    if (value) {
      track("markets_filter_applied", { field, value });
    } else {
      track("markets_filter_cleared", { field });
    }
  }

  function resetFilters() {
    setDraft("");
    lastSyncedQ.current = "";
    navigate({ search: () => ({ q: "", sport: "", city: "" }) });
    track("markets_filter_reset", {
      had_q: Boolean(q),
      had_sport: Boolean(sport),
      had_city: Boolean(city),
    });
  }

  // Build a locale-aware destination URL for the switcher that
  // preserves the user's sport + city selection when possible.
  function localeHref(l: Locale): string {
    if (sport && city) return localizedPath.sportCity(l, sport, city);
    return localizedPath.marketHome(l);
  }

  return (
    <main className="mx-auto max-w-6xl px-6 py-12 text-pearl">
      <header className="mb-10">
        <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold">
          ILWIR SPORTS · GLOBAL
        </p>
        <h1 className="mt-3 font-display text-4xl font-bold sm:text-5xl">
          Sports communities worldwide
        </h1>
        <p className="mt-4 max-w-2xl text-base text-mist">
          Explore ILWIR across {COUNTRIES.length} countries — discover clubs, sessions, tournaments
          and athletes in every supported city.
        </p>
      </header>

      {/* ---------- Search + filter controls ---------- */}
      <section
        aria-label="Search markets"
        className="mb-8 rounded-2xl border border-mist/10 bg-card/30 p-4"
      >
        <div role="search" className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <label className="sm:col-span-2">
            <span className="mb-1 block text-[10px] font-bold uppercase tracking-[0.2em] text-gold/80">
              Search
            </span>
            <input
              type="search"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Country, sport or city…"
              aria-label="Search markets"
              className="w-full rounded-lg border border-mist/20 bg-background/50 px-3 py-2 text-sm text-pearl placeholder:text-mist focus:border-gold focus:outline-none"
            />
          </label>
          <label>
            <span className="mb-1 block text-[10px] font-bold uppercase tracking-[0.2em] text-gold/80">
              Sport
            </span>
            <select
              value={sport}
              onChange={(e) => setFilter("sport", e.target.value)}
              className="w-full rounded-lg border border-mist/20 bg-background/50 px-3 py-2 text-sm text-pearl focus:border-gold focus:outline-none"
            >
              <option value="">All sports</option>
              {sportOptions.map((s) => (
                <option key={s.slug} value={s.slug}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="mb-1 block text-[10px] font-bold uppercase tracking-[0.2em] text-gold/80">
              City
            </span>
            <select
              value={city}
              onChange={(e) => setFilter("city", e.target.value)}
              className="w-full rounded-lg border border-mist/20 bg-background/50 px-3 py-2 text-sm text-pearl focus:border-gold focus:outline-none"
            >
              <option value="">All cities</option>
              {cityOptions.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {(q || sport || city) && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-mist">
            <span>
              Showing {filtered.length} of {COUNTRIES.length} markets
            </span>
            <button
              type="button"
              onClick={resetFilters}
              className="rounded-full border border-gold/30 px-3 py-1 text-gold hover:bg-gold/10"
            >
              Reset filters
            </button>
          </div>
        )}
      </section>

      {/* ---------- Locale switcher (preserves selection) ---------- */}
      <section
        aria-label="Switch language or country"
        className="mb-10 rounded-2xl border border-gold/20 bg-card/30 p-4"
      >
        <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold">
          {sport && city
            ? `Open ${sport} in ${city} in another language`
            : "Open ILWIR in another market"}
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {ALL_LOCALES.map((l) => (
            <a
              key={l.code}
              href={localeHref(l)}
              hrefLang={l.code}
              className="inline-flex items-center rounded-full border border-gold/20 bg-background/40 px-2.5 py-1 text-[11px] uppercase tracking-wider text-pearl transition hover:border-gold/40 hover:bg-gold/10"
            >
              <span className="mr-1">{l.flag}</span>
              {l.code}
            </a>
          ))}
        </div>
      </section>

      {/* ---------- Markets grid ---------- */}
      <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((country) => {
          const locales = localesForCountry(country.country);
          const primary = locales[0];
          // Content-backed sport and city links for this market only; a
          // market with no real public content shows no city links at all.
          const sportLinks = country.sports
            .map((sp) => ({
              sport: sp,
              city: country.cities.find((ci) =>
                isIndexableSportCityLink(indexableLinks, sp, ci, country.country),
              ),
            }))
            .filter((x): x is { sport: string; city: string } => Boolean(x.city))
            .slice(0, 6);
          const cityLinks = country.cities
            .map((ci) => ({
              city: ci,
              sport: country.sports.find((sp) =>
                isIndexableSportCityLink(indexableLinks, sp, ci, country.country),
              ),
            }))
            .filter((x): x is { city: string; sport: string } => Boolean(x.sport))
            .slice(0, 5);
          return (
            <section
              key={country.country}
              className="rounded-2xl border border-mist/10 bg-card/30 p-6"
            >
              <header className="mb-4 flex items-center gap-3">
                <span className="text-2xl" aria-hidden>
                  {country.flag}
                </span>
                <div>
                  <h2 className="font-display text-xl font-bold">{country.name}</h2>
                  <p className="text-[10px] uppercase tracking-[0.2em] text-mist">
                    {locales.map((l) => l.code).join(" · ")}
                  </p>
                </div>
              </header>

              {sportLinks.length > 0 ? (
                <div className="mb-4">
                  <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.2em] text-gold/70">
                    Sports
                  </p>
                  <ul className="flex flex-wrap gap-2">
                    {sportLinks.map(({ sport: s, city: linkedCity }) => (
                      <li key={s}>
                        <Link
                          to={primary ? localizedPath.sportCity(primary, s, linkedCity) : "/"}
                          search={true}
                          params={true}
                          className="rounded-full bg-mist/5 px-3 py-1 text-xs text-pearl hover:bg-gold/20"
                        >
                          {primary ? localizedSportName(s, primary.lang) : s}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {cityLinks.length > 0 ? (
                <div>
                  <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.2em] text-gold/70">
                    Cities
                  </p>
                  <ul className="space-y-1 text-sm">
                    {cityLinks.map(({ city: ci, sport: s }) => (
                      <li key={ci}>
                        <Link
                          to={primary ? localizedPath.sportCity(primary, s, ci) : "/"}
                          search={true}
                          params={true}
                          className="text-mist hover:text-gold"
                        >
                          {primary ? localizedCityName(ci, primary.lang) : ci}
                          <span className="ml-2 text-xs text-mist">
                            · {primary ? localizedSportName(s, primary.lang) : s}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {locales.length > 1 ? (
                <div className="mt-4 border-t border-mist/10 pt-3">
                  <p className="text-[10px] uppercase tracking-[0.2em] text-mist">Languages</p>
                  <div className="mt-1 flex flex-wrap gap-2 text-xs">
                    {locales.map((l) => (
                      <Link
                        key={l.code}
                        to={localizedPath.marketHome(l)}
                        search={true}
                        params={true}
                        className="text-mist hover:text-gold"
                      >
                        {l.lang.toUpperCase()}
                      </Link>
                    ))}
                  </div>
                </div>
              ) : null}
            </section>
          );
        })}

        {filtered.length === 0 && (
          <p className="col-span-full rounded-2xl border border-mist/10 bg-card/20 p-8 text-center text-sm text-mist">
            No markets match your filters yet. Try clearing them or{" "}
            <Link to="/" className="text-gold hover:underline">
              tell us where ILWIR should land next
            </Link>
            .
          </p>
        )}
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

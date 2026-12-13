/**
 * Reusable public landing-page shell for sport+region SEO pages.
 *
 * Lives outside auth (no `_tabs` prefix) so it is fully crawlable and
 * shareable. Each instance targets a single Malaysia-focused keyword
 * cluster (e.g. "futsal malaysia", "padel malaysia") with rich,
 * indexable content and a clean conversion path into the app.
 */

import type { ReactNode } from "react";
import { APP_BRAND } from "@/lib/routes";
import type { PublicSessionLite } from "@/lib/seo-public.functions";
import { staticGuidesForSport } from "@/lib/static-guides";
import { isServedPath } from "@/lib/served-sport-city";
import type { CityEditorialLink } from "@/lib/city-editorial-links";
import type { CitySessionSummary } from "@/lib/city-seo-content";
import { SportSessionSummary } from "@/components/seo/SportSessionSummary";
import {
  InternalLinkGraph,
  buildGraphHubs,
  type GraphItem,
} from "@/components/seo/InternalLinkGraph";

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

export interface SportLandingProps {
  sport: string;
  region: string;
  hero: {
    eyebrow: string;
    title: string;
    subtitle: string;
  };
  introParagraph?: ReactNode;
  highlights: { title: string; body: string }[];
  faqs: { q: string; a: string }[];
  cities: string[];
  cityData?: { summary: CitySessionSummary; sessions: PublicSessionLite[] };
  editorialGuides?: CityEditorialLink[];
  /** Sanitised HTML from renderMd; rendered below the live sections, above the FAQ. */
  editorialBodyHtml?: string;
  primaryCta?: { label: string; to: string };
  secondaryCta?: { label: string; to: string };
}

function mergeGuides(
  first: CityEditorialLink[],
  second: CityEditorialLink[],
  max = 6,
): CityEditorialLink[] {
  const seen = new Set<string>();
  return [...first, ...second]
    .filter((g) => (seen.has(g.slug) ? false : (seen.add(g.slug), true)))
    .slice(0, max);
}

export function SportLanding(props: SportLandingProps) {
  const {
    sport,
    region,
    hero,
    introParagraph,
    highlights,
    faqs,
    cities,
    cityData,
    editorialGuides: dbGuides = [],
    editorialBodyHtml,
    primaryCta = { label: "Find a session", to: "/discover" },
    secondaryCta = { label: "Host one", to: "/host" },
  } = props;
  // DB guides first, then the hand-written guides for this sport, deduped by slug.
  const editorialGuides = mergeGuides(dbGuides, staticGuidesForSport(sport));

  return (
    <div className="relative min-h-dvh overflow-hidden bg-background text-pearl">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(60% 50% at 50% 10%, oklch(0.78 0.15 92 / 0.16), transparent 70%)," +
            "radial-gradient(60% 50% at 50% 90%, oklch(0.42 0.12 160 / 0.20), transparent 70%)",
        }}
      />
      <main className="relative z-10 mx-auto max-w-2xl px-6 pb-24 pt-16">
        <p className="text-[10px] font-bold uppercase tracking-[0.4em] text-gold">{hero.eyebrow}</p>
        <h1 className="mt-3 font-display text-4xl font-bold leading-tight md:text-5xl">
          {hero.title}
        </h1>
        <p className="mt-4 max-w-xl text-sm text-mist md:text-base">{hero.subtitle}</p>
        {introParagraph && (
          <p className="mt-4 max-w-xl text-sm text-mist md:text-base">{introParagraph}</p>
        )}

        <div className="mt-8 flex flex-wrap gap-3">
          <a
            href={primaryCta.to}
            className="inline-flex items-center justify-center rounded-2xl bg-gold px-5 py-3 text-sm font-semibold text-background transition hover:bg-gold/90"
          >
            {primaryCta.label}
          </a>
          <a
            href={secondaryCta.to}
            className="inline-flex items-center justify-center rounded-2xl border border-gold/30 bg-card/40 px-5 py-3 text-sm font-semibold text-pearl backdrop-blur-md transition hover:bg-card/60"
          >
            {secondaryCta.label}
          </a>
        </div>

        {cityData && (
          <SportSessionSummary
            city={region}
            sport={sport}
            summary={cityData.summary}
            sessions={cityData.sessions}
          />
        )}

        {editorialGuides.length > 0 && (
          <section aria-label="Related public sports guides" className="mt-12">
            <h2 className="font-display text-2xl font-bold">
              Practical {sport.toLowerCase()} guides
            </h2>
            <p className="mt-2 text-sm text-mist">
              Published ILWIR Editorial reading for players and organizers.
            </p>
            <ul className="mt-4 grid gap-3">
              {editorialGuides.map((guide) => (
                <li key={guide.slug}>
                  <a
                    href={`/blog/${guide.slug}`}
                    className="block rounded-2xl border border-gold/20 bg-card/40 px-5 py-4 text-sm font-semibold text-pearl transition hover:border-gold/40 hover:text-gold"
                  >
                    {guide.title}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}

        {highlights.length > 0 && (
          <section className="mt-14">
            <h2 className="font-display text-2xl font-bold">
              {sport} in {region}, made simple
            </h2>
            <div className="mt-5 grid gap-3 md:grid-cols-2">
              {highlights.map((h) => (
                <div
                  key={h.title}
                  className="rounded-2xl border border-gold/20 bg-card/40 p-5 backdrop-blur-md"
                >
                  <h3 className="text-sm font-semibold text-pearl">{h.title}</h3>
                  <p className="mt-2 text-[13px] leading-relaxed text-mist">{h.body}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {cities.length > 0 && (
          <section className="mt-14">
            <h2 className="font-display text-2xl font-bold">
              Play {sport.toLowerCase()} across {region}
            </h2>
            <p className="mt-2 text-sm text-mist">
              Explore these areas for {sport.toLowerCase()} sessions. Listings depend on hosts and
              may not be available in every city or on every date:
            </p>
            <ul className="mt-4 flex flex-wrap gap-2">
              {cities.map((c) => (
                <li
                  key={c}
                  className="rounded-full border border-gold/20 bg-card/40 px-3 py-1.5 text-[12px] text-pearl backdrop-blur-md"
                >
                  {c}
                </li>
              ))}
            </ul>
          </section>
        )}

        {editorialBodyHtml && (
          <section
            data-city-editorial-body
            className="ilwir-reading-content mt-14"
            dangerouslySetInnerHTML={{ __html: editorialBodyHtml }}
          />
        )}

        {faqs.length > 0 && (
          <section className="mt-14">
            <h2 className="font-display text-2xl font-bold">Questions</h2>
            <div className="mt-5 space-y-3">
              {faqs.map((f) => (
                <details
                  key={f.q}
                  className="rounded-2xl border border-gold/20 bg-card/40 p-5 backdrop-blur-md"
                >
                  <summary className="cursor-pointer text-sm font-semibold text-pearl">
                    {f.q}
                  </summary>
                  <p className="mt-2 text-[13px] leading-relaxed text-mist">{f.a}</p>
                </details>
              ))}
            </div>
          </section>
        )}

        <InternalLinkGraph
          title={`Explore ${sport.toLowerCase()} across the network`}
          sessions={cities.slice(0, 5).map(
            (c): GraphItem => ({
              href: `/discover?city=${slugify(c)}&sport=${slugify(sport)}`,
              label: `${sport} sessions in ${c}`,
            }),
          )}
          clubs={cities
            .slice(0, 5)
            .map(
              (c): GraphItem => ({
                href: `/${slugify(sport)}-${slugify(c)}`,
                label: `${sport} clubs in ${c}`,
              }),
            )
            // Only link a city page that has a route file. /sports-malaysia
            // renders this shell with sport="Sports", which used to build
            // /sports-petaling-jaya and friends - five 404s per landing page
            // (site-checks, 14 Dec 2026).
            .filter((item) => isServedPath(item.href))}
          tournaments={[
            { href: "/tournaments", label: `All ${sport.toLowerCase()} tournaments` },
            {
              href: `/discover?sport=${slugify(sport)}`,
              label: `Open ${sport.toLowerCase()} brackets`,
            },
          ]}
          athletes={[
            { href: "/discover", label: `Hosts playing ${sport.toLowerCase()}` },
            { href: "/blog/sports-community-malaysia", label: "Community spotlights" },
          ]}
          hubs={buildGraphHubs([
            { label: `${sport} in Malaysia`, href: `/${slugify(sport)}-malaysia` },
            { label: "All sports in Malaysia", href: "/sports-malaysia" },
            { label: "Women's sports", href: "/blog/women-sports-malaysia" },
            { label: "Sports near me", href: "/blog/sports-near-me-malaysia" },
          ])}
        />

        <section className="mt-14 rounded-3xl border border-gold/30 bg-card/40 p-6 text-center backdrop-blur-md">
          <h2 className="font-display text-2xl font-bold">
            Ready to play {sport.toLowerCase()} this week?
          </h2>
          <p className="mt-2 text-sm text-mist">
            Find a {sport.toLowerCase()} session or host one with {APP_BRAND}.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <a
              href={primaryCta.to}
              className="inline-flex items-center justify-center rounded-2xl bg-gold px-5 py-3 text-sm font-semibold text-background transition hover:bg-gold/90"
            >
              {primaryCta.label}
            </a>
            <a
              href="/login"
              className="inline-flex items-center justify-center rounded-2xl border border-gold/30 bg-background/30 px-5 py-3 text-sm font-semibold text-pearl transition hover:bg-card/60"
            >
              Create free account
            </a>
          </div>
        </section>
      </main>
    </div>
  );
}

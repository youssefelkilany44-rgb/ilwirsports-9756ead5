import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { APP_ORIGIN, APP_BRAND } from "@/lib/routes";
import { brandingFromMatches, socialForRoute } from "@/lib/public-branding";
import { BackButton } from "@/components/navigation/BackButton";
import {
  getJournalOverview,
  groupJournalCounts,
  type JournalArticleSummary,
  type JournalCounts,
  type JournalOverview,
} from "@/lib/journal.functions";
import { withDeadline, SSR_LOADER_DEADLINE_MS } from "@/lib/ssr-deadline";
import { getSport } from "@/lib/seo-taxonomy";
import {
  parseJournalSport, inferStaticJournalSport, filterJournalBySport,
} from "@/lib/journal-sport-filter";

const POSTS = [
  {
    slug: "best-futsal-courts-kuala-lumpur",
    title: "KL Futsal Courts: How to Pick a Good One (2026)",
    excerpt:
      "How to judge a KL futsal court before you book: surface, drainage, lighting, honest price ranges, and peak-hour tactics.",
    date: "2026-05-20",
  },
  {
    slug: "padel-malaysia-2026-guide",
    title: "Padel Malaysia 2026 Guide — Clubs, Costs & How to Start",
    excerpt:
      "A practical guide to finding a padel court in Malaysia, checking costs, and finding your first four players.",
    date: "2026-05-22",
  },
  {
    slug: "how-to-host-your-first-sports-session",
    title: "How to Host Your First Sports Session (Without the Drama)",
    excerpt:
      "Booking the court is the easy part. Plan pricing, RSVPs and no-shows with a clear host checklist.",
    date: "2026-05-24",
  },
  {
    slug: "badminton-petaling-jaya-courts",
    title: "Badminton Courts in PJ: How to Pick a Good Hall (2026)",
    excerpt:
      "Airflow, flooring, lighting and honest court rates — how to read a Petaling Jaya badminton hall before you pay.",
    date: "2026-05-26",
  },
  {
    slug: "padel-subang-where-to-play",
    title: "Padel in Subang: Where to Play, Costs & How to Start (2026)",
    excerpt:
      "How to judge a Subang padel court, what a session typically costs, and how to find your first four players.",
    date: "2026-05-26",
  },
  {
    slug: "sports-community-malaysia",
    title: "How to Build a Sports Community in Malaysia (2026 Playbook)",
    excerpt:
      "Practical tactics for growing a futsal, badminton or padel community from 5 regulars upward without burning out the core.",
    date: "2026-05-26",
  },
  {
    slug: "women-sports-malaysia",
    title: "Women's Sports in Malaysia — Where to Play in 2026",
    excerpt:
      "How to find women-only and women-friendly futsal, badminton, padel and netball sessions across KL, PJ and Subang.",
    date: "2026-05-26",
  },
  {
    slug: "sports-near-me-malaysia",
    title: "Sports Near Me — How to Find Games in Malaysia Tonight",
    excerpt:
      "Stop scrolling dead WhatsApp groups. Here's how to find open futsal, badminton, padel and pickleball sessions near you tonight.",
    date: "2026-05-26",
  },
  {
    slug: "subang-futsal-playbook",
    title: "Subang Jaya Futsal Playbook: Courts, Costs & Peak Hours (2026)",
    excerpt:
      "A player's guide to booking futsal in Subang Jaya and USJ: what to look for in a court, honest price ranges, peak-hour tactics, and how to fill your team.",
    date: "2026-08-24",
  },
  {
    slug: "kl-padel-court-guide",
    title: "Where to Play Padel in Kuala Lumpur: 2026 Guide",
    excerpt:
      "A 2026 guide to padel in Kuala Lumpur: how to judge a court, what a session really costs, indoor vs outdoor, and how a solo player finds a competitive four.",
    date: "2026-08-24",
  },
  {
    slug: "pj-badminton-hall-reviews",
    title: "Petaling Jaya Badminton Halls: Airflow & Flooring Guide",
    excerpt:
      "How to pick a badminton hall in Petaling Jaya that actually plays well: drift-free airflow, proper mat flooring, lighting, ceiling height, and honest court-rate ranges.",
    date: "2026-08-24",
  },
  {
    slug: "sunway-pickleball-scene",
    title: "Pickleball in Bandar Sunway: Courts, Communities & Gear",
    excerpt:
      "A starter guide to pickleball in Bandar Sunway: how to find a court, what gear you actually need, joining the social scene, and finding your first four players.",
    date: "2026-08-24",
  },
  {
    slug: "bangsar-running-routes",
    title: "The Best 5km & 10km Running Routes in Bangsar & Damansara",
    excerpt:
      "Runnable 5km and 10km loops around Bangsar and Damansara: honest terrain, elevation, heat and safety notes, plus how to find a group run so you actually show up.",
    date: "2026-08-24",
  },
  {
    slug: "halal-sports-nutrition-malaysia",
    title: "Halal Sports Nutrition: Pre-Match Fuel & Recovery in Malaysia",
    excerpt:
      "Practical halal sports nutrition for Malaysian amateur athletes: what to eat before a match, how to fuel around fasting and prayer, and how to recover, using everyday local food.",
    date: "2026-08-24",
  },
  {
    slug: "match-day-prayer-scheduling",
    title: "How to Balance Evening Matches with Maghrib & Isha Prayers",
    excerpt:
      "A practical guide for Muslim amateur athletes: how to schedule and play evening sport around Maghrib and Isha without rushing your prayers or missing your game.",
    date: "2026-08-24",
  },
  {
    slug: "futsal-tactics-5-a-side-guide",
    title: "5-a-Side Futsal Tactics: Diamond vs Square Formations",
    excerpt:
      "A clear tactical guide to 5-a-side futsal: how the diamond and square (box) formations work, when to use each, rotation, pressing, and fixing the all-attack chaos.",
    date: "2026-08-24",
  },
];

type JournalCatalogItem = {
  slug: string;
  title: string;
  excerpt: string;
  /** YYYY-MM-DD, or null when the entry has no publish date. Never invented. */
  date: string | null;
  sportSlug: string | null;
  city: string | null;
  kind: "session" | "store" | "guide";
};

export type JournalFilter = "all" | JournalCatalogItem["kind"];

export const JOURNAL_FILTERS: Array<{ key: JournalFilter; title: string }> = [
  { key: "all", title: "Latest & all" },
  { key: "session", title: "Session stories" },
  { key: "store", title: "Store & kits" },
  { key: "guide", title: "Guides & tips" },
];

/**
 * The guides the hub lists: live published articles first (newest first, as
 * the query orders them), then the static guides that have their own routes
 * and are not already in the live list. Static guides keep their real route
 * dates; a live article without a date is listed without one.
 */
export function buildJournalCatalog(
  overview: { articles: JournalArticleSummary[] } | null | undefined,
): JournalCatalogItem[] {
  const live: JournalCatalogItem[] = (overview?.articles ?? []).map((a) => ({
    slug: a.slug,
    title: a.title,
    excerpt: a.excerpt ?? "",
    date: a.published_at ? a.published_at.slice(0, 10) : null,
    sportSlug: a.sport_slug,
    city: a.city,
    kind: a.session_id ? "session" : a.product_id ? "store" : "guide",
  }));
  const liveSlugs = new Set(live.map((item) => item.slug));
  const staticGuides: JournalCatalogItem[] = POSTS.filter((p) => !liveSlugs.has(p.slug)).map(
    (p) => ({
      slug: p.slug,
      title: p.title,
      excerpt: p.excerpt,
      date: p.date,
      sportSlug: inferStaticJournalSport(p.slug),
      city: null,
      kind: "guide" as const,
    }),
  );
  return [...live, ...staticGuides];
}

const BLOG_TITLE = "Blog — Sports in Malaysia | ILWIR";
const BLOG_DESC =
  "Practical football, futsal, badminton, padel and pickleball guides, verified match stories, and social sports resources in Malaysia.";

export const Route = createFileRoute("/blog/")({
  validateSearch: (search: Record<string, unknown>): { sport?: string } => {
    const sport = parseJournalSport(search.sport);
    return sport ? { sport } : {};
  },
  // The live list and counts are read here, so SSR and the client render the
  // same hub. A failed read yields null: no count badge, static guides only.
  loader: async (): Promise<JournalOverview | null> => {
    try {
      return await withDeadline(
        getJournalOverview(),
        SSR_LOADER_DEADLINE_MS,
        null,
        "blog.index journal",
      );
    } catch (err) {
      console.error("[blog.index] journal overview failed", err);
      return null;
    }
  },
  head: ({ loaderData, matches }: { loaderData?: JournalOverview | null; matches?: unknown }) => {
    const catalog = buildJournalCatalog(loaderData);
    const social = socialForRoute(brandingFromMatches(matches), "global");
    return {
      meta: [
        { title: BLOG_TITLE },
        { name: "description", content: BLOG_DESC },
        // OpenGraph
        { property: "og:title", content: BLOG_TITLE },
        { property: "og:description", content: BLOG_DESC },
        { property: "og:url", content: `${APP_ORIGIN}/blog` },
        { property: "og:type", content: "website" },
        { property: "og:site_name", content: APP_BRAND },
        { property: "og:locale", content: "en_MY" },
        { property: "og:image", content: social.url },
        { property: "og:image:secure_url", content: social.url },
        { property: "og:image:type", content: social.type },
        { property: "og:image:width", content: String(social.width) },
        { property: "og:image:height", content: String(social.height) },
        { property: "og:image:alt", content: BLOG_TITLE },
        // Twitter
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: BLOG_TITLE },
        { name: "twitter:description", content: BLOG_DESC },
        { name: "twitter:image", content: social.url },
      ],
      links: [{ rel: "canonical", href: `${APP_ORIGIN}/blog` }],
      scripts: [
        {
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@graph": [
              {
                "@type": "Blog",
                "@id": `${APP_ORIGIN}/blog#blog`,
                name: `${APP_BRAND} Blog`,
                url: `${APP_ORIGIN}/blog`,
                description: BLOG_DESC,
                inLanguage: "en-MY",
                publisher: {
                  "@type": "Organization",
                  name: APP_BRAND,
                  url: APP_ORIGIN,
                  logo: {
                    "@type": "ImageObject",
                    url: social.url,
                  },
                },
                blogPost: catalog.map((p) => ({
                  "@type": "BlogPosting",
                  "@id": `${APP_ORIGIN}/blog/${p.slug}#article`,
                  headline: p.title,
                  description: p.excerpt,
                  ...(p.date ? { datePublished: p.date, dateModified: p.date } : {}),
                  image: [social.url],
                  inLanguage: "en-MY",
                  author: { "@type": "Organization", name: APP_BRAND, url: APP_ORIGIN },
                  publisher: { "@type": "Organization", name: APP_BRAND, url: APP_ORIGIN },
                  url: `${APP_ORIGIN}/blog/${p.slug}`,
                  mainEntityOfPage: `${APP_ORIGIN}/blog/${p.slug}`,
                })),
              },
              {
                // ItemList mirrors blogPost order — stays consistent if the
                // index is ever paginated (each page emits its slice plus
                // rel=prev/next links below).
                "@type": "ItemList",
                "@id": `${APP_ORIGIN}/blog#itemlist`,
                itemListOrder: "https://schema.org/ItemListOrderDescending",
                numberOfItems: catalog.length,
                itemListElement: catalog.map((p, i) => ({
                  "@type": "ListItem",
                  position: i + 1,
                  url: `${APP_ORIGIN}/blog/${p.slug}`,
                  name: p.title,
                })),
              },
              {
                "@type": "BreadcrumbList",
                itemListElement: [
                  { "@type": "ListItem", position: 1, name: "Home", item: APP_ORIGIN },
                  { "@type": "ListItem", position: 2, name: "Blog", item: `${APP_ORIGIN}/blog` },
                ],
              },
            ],
          }),
        },
      ],
    };
  },
  component: BlogIndex,
});

function BlogIndex() {
  const overview = Route.useLoaderData();
  const { sport: requestedSport } = Route.useSearch();
  const liveArticles = overview?.articles ?? [];
  const counts: JournalCounts | null = overview ? groupJournalCounts(liveArticles) : null;
  const recaps: JournalOverview["recaps"] = overview?.recaps ?? [];
  const catalogItems = buildJournalCatalog(overview);
  const [activeFilter, setActiveFilter] = useState<JournalFilter>("all");
  const sportItems = filterJournalBySport(catalogItems, requestedSport ?? null);
  const visibleArticles = activeFilter === "all"
    ? sportItems
    : sportItems.filter((item) => item.kind === activeFilter);

  return (
    <div className="relative min-h-dvh overflow-hidden bg-background text-pearl">
      {/* Readers land here straight from search, with no in-app history to go
          back through — the bar is the only route into the app. */}
      <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-gold/15 bg-background/85 px-4 py-3 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <BackButton fallbackTo="/" label="Home" />
          <p className="font-display text-base font-bold text-pearl">ILWIR Journal</p>
        </div>
        {counts && counts.total > 0 && (
          <span className="rounded-full border border-emerald-core/40 bg-emerald-core/10 px-3 py-1 font-mono text-xs text-emerald-glow">
            {catalogItems.length} {catalogItems.length === 1 ? "published guide" : "published guides"}
          </span>
        )}
      </header>

      <main className="relative z-10 mx-auto max-w-3xl px-6 pb-24 pt-10">
        <p className="text-[10px] font-bold uppercase tracking-[0.4em] text-gold">
          ILWIR · JOURNAL DIRECTORY
        </p>
        <h1 className="mt-3 font-display text-4xl font-bold leading-tight md:text-5xl">
          Sports in Malaysia, played better.
        </h1>
        <p className="mt-4 max-w-[65ch] text-base leading-relaxed text-mist">
          Original football and futsal preparation, court-selection advice, matchday hosting,
          and practical guides for badminton, padel and pickleball. Counts below reflect
          published entries in the ILWIR Journal.
        </p>
        <div className="mt-6 flex flex-wrap gap-3" aria-label="Find and join real sports sessions">
          <Link to="/sessions"
            className="inline-flex min-h-11 items-center rounded-full border border-emerald-core/50 bg-emerald-core/15 px-4 py-2 text-sm font-semibold text-emerald-glow hover:bg-emerald-core/25">
            Find upcoming games
          </Link>
          <Link to="/clubs"
            className="inline-flex min-h-11 items-center rounded-full border border-gold/40 px-4 py-2 text-sm font-semibold text-pearl hover:bg-gold/10">
            Explore sports clubs
          </Link>
        </div>
        <nav aria-label="Football and futsal discovery" className="mt-7 grid gap-3 sm:grid-cols-2">
          <Link
            to="/futsal-kuala-lumpur"
            className="rounded-xl border border-emerald-core/35 bg-card/50 p-4 transition hover:border-emerald-glow"
          >
            <span className="block text-sm font-bold text-pearl">Futsal in Kuala Lumpur</span>
            <span className="mt-1 block text-xs leading-relaxed text-mist">
              Browse available sessions and practical local discovery information.
              Check availability on the linked page.
            </span>
          </Link>
          <Link
            to="/football-kuala-lumpur"
            className="rounded-xl border border-gold/35 bg-card/50 p-4 transition hover:border-gold"
          >
            <span className="block text-sm font-bold text-pearl">Football in Kuala Lumpur</span>
            <span className="mt-1 block text-xs leading-relaxed text-mist">
              Find football opportunities when listed, or explore the current sports directory.
              No upcoming match is assumed.
            </span>
          </Link>
        </nav>
        {requestedSport && (
          <div className="mt-6 flex flex-wrap items-center gap-3 rounded-xl border border-gold/25 bg-card/40 p-4" role="status">
            <p className="text-sm text-pearl">
              Showing <strong className="capitalize">{requestedSport}</strong> journal guides.
            </p>
            <Link to="/blog" search={{}}
              className="text-sm font-semibold text-emerald-glow underline underline-offset-4 hover:text-pearl">
              View all sports
            </Link>
          </div>
        )}

        {/* T146 — Live sport & city directory counts */}
        {counts && (counts.sports.length > 0 || counts.cities.length > 0) && (
          <section
            aria-label="Journal directory by sport and city"
            className="mt-8 grid gap-4 rounded-2xl border border-border/60 bg-card/40 p-5 sm:grid-cols-2"
          >
            {counts.sports.length > 0 && (
              <div>
                <h2 className="text-[10px] font-bold uppercase tracking-[0.28em] text-emerald-glow">
                  By sport
                </h2>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {/* Only link sports that have a hub route. Article rows carry
                      free-text sport slugs (one cluster is "guide"), and
                      /sports/guide is a 404 - site-checks, 14 Dec 2026. */}
                  {counts.sports.filter((sport) => Boolean(getSport(sport.slug))).map((sport) => (
                    <li key={sport.slug}>
                      <Link
                        to="/sports/$sport"
                        params={{ sport: sport.slug }}
                        className="inline-flex items-center gap-2 rounded-full border border-emerald-core/35 bg-onyx/60 px-3 py-1 text-xs font-medium text-pearl transition hover:border-emerald-glow"
                      >
                        <span className="capitalize">{sport.slug}</span>
                        <span className="font-mono text-[11px] text-emerald-glow">
                          {sport.count}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {counts.cities.length > 0 && (
              <div>
                <h2 className="text-[10px] font-bold uppercase tracking-[0.28em] text-gold">
                  By city
                </h2>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {counts.cities.map((city) => (
                    <li key={city.name}>
                      <span className="inline-flex items-center gap-2 rounded-full border border-gold/30 bg-onyx/60 px-3 py-1 text-xs font-medium text-pearl">
                        <span>{city.name}</span>
                        <span className="font-mono text-[11px] text-gold">{city.count}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        {/* T184 — Internal links to recent qualifying session recaps */}
        {recaps.length > 0 && (
          <section
            aria-label="Recent verified session recaps"
            className="mt-8 rounded-2xl border border-emerald-core/30 bg-card/40 p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold uppercase tracking-[0.28em] text-emerald-glow">
                Verified session recaps
              </h2>
              <span className="font-mono text-xs text-mist">{recaps.length} live</span>
            </div>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {recaps.map((recap) => (
                <li key={recap.sessionId}>
                  <Link
                    to="/sessions/$sessionId/recap"
                    params={{ sessionId: recap.sessionId }}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border/60 bg-onyx/50 px-3.5 py-2.5 text-sm font-medium text-pearl transition hover:border-emerald-core/50"
                  >
                    <span className="truncate">{recap.title}</span>
                    {recap.city && (
                      <span className="shrink-0 text-xs text-mist">{recap.city}</span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-label="Browse the ILWIR Journal" className="mt-10">
          <h2 className="font-display text-2xl font-bold text-pearl">Explore the journal</h2>
          <p className="mt-2 text-sm text-mist">Find match stories, official kit guides, and practical advice for your next game.</p>
          <div role="group" aria-label="Filter journal articles" className="mt-4 flex flex-wrap gap-2">
            {JOURNAL_FILTERS.map((filter) => {
              const itemCount = filter.key === "all" ? sportItems.length
                : sportItems.filter((item) => item.kind === filter.key).length;
              return (
                <button
                  type="button"
                  key={filter.key}
                  onClick={() => setActiveFilter(filter.key)}
                  aria-pressed={activeFilter === filter.key}
                  className={`min-h-11 rounded-full border px-4 py-2 text-sm font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold ${activeFilter === filter.key ? "border-gold bg-gold/15 text-pearl" : "border-border/70 bg-card/50 text-mist hover:border-gold/50 hover:text-pearl"}`}
                >
                  {filter.title} <span className="ml-1 font-mono text-xs opacity-70">{itemCount}</span>
                </button>
              );
            })}
          </div>
          <p role="status" aria-live="polite" className="mt-3 text-xs text-mist">
            Showing {visibleArticles.length} {visibleArticles.length === 1 ? "article" : "articles"}
          </p>
        </section>
        <ul className="mt-5 space-y-4">
          {visibleArticles.map((p) => (
            <li key={p.slug}>
              <Link
                to={`/blog/${p.slug}` as never}
                preload="intent"
                className="block rounded-2xl border border-gold/20 bg-card/40 p-5 backdrop-blur-md transition hover:bg-card/60"
              >
                <div className="flex flex-wrap items-center gap-2">
                  {p.date && (
                    <time
                      dateTime={p.date}
                      className="text-[10px] uppercase tracking-[0.3em] text-gold"
                    >
                      {new Date(p.date).toLocaleDateString("en-MY", {
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                      })}
                    </time>
                  )}
                  {p.sportSlug && (
                    <span className="rounded-full border border-emerald-core/30 bg-emerald-core/10 px-2 py-0.5 text-[10px] uppercase tracking-[0.18em] text-emerald-glow">
                      {p.sportSlug}
                    </span>
                  )}
                  {p.city && (
                    <span className="rounded-full border border-border px-2 py-0.5 text-[10px] uppercase tracking-[0.18em] text-mist">
                      {p.city}
                    </span>
                  )}
                </div>
                <h2 className="mt-2 font-display text-xl font-bold text-pearl">{p.title}</h2>
                <p className="mt-2 text-sm text-mist">{p.excerpt}</p>
              </Link>
            </li>
          ))}
        </ul>
        {visibleArticles.length === 0 && (
          <div className="mt-6 rounded-2xl border border-gold/20 bg-card/50 p-6 text-center">
            <h3 className="font-display text-xl font-bold text-pearl">New stories are on the way</h3>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-mist">
              No published guides match the selected sport or article type. View all sports or find a game while the journal grows.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <Link to="/blog" search={{}}
                className="inline-flex min-h-11 items-center rounded-full border border-gold/40 px-4 py-2 text-sm font-semibold text-pearl hover:bg-gold/10">
                Explore all articles
              </Link>
              <Link to="/sessions" className="inline-flex min-h-11 items-center rounded-full border border-emerald-core/40 px-4 py-2 text-sm font-semibold text-emerald-glow hover:bg-emerald-core/10">
                Find a session
              </Link>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

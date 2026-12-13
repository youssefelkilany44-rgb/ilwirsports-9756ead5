/**
 * Sport × city hub — /sports/$sport/$city. 404 when orphan.
 */
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import {
  OG_CARD_HEIGHT,
  OG_CARD_TYPE,
  OG_CARD_WIDTH,
  ogCardUrl,
} from "@/lib/og-cards";
import { getSportCityHub } from "@/lib/sports-hub.functions";
import { getDiscoveryRails } from "@/lib/discovery-rails.functions";
import { getRecentPublishedArticles } from "@/lib/recent-articles.functions";
import { withDeadline, SSR_LOADER_DEADLINE_MS } from "@/lib/ssr-deadline";
import { DiscoveryRails } from "@/components/seo/DiscoveryRails";
import {
  buildSportsEventJsonLd,
  buildBreadcrumbJsonLd,
  buildFaqJsonLd,
  jsonLdScript,
} from "@/lib/seo-jsonld";
import { buildSportCityHubContent, ensureHubQuality } from "@/lib/sport-hub-content";
import { SportHubBody } from "@/components/seo/SportHubBody";
import { LatestGuidesRail } from "@/components/seo/LatestGuidesRail";
import { APP_ORIGIN, APP_BRAND } from "@/lib/routes";

/**
 * Hand-written meta descriptions for the city hubs that are live today.
 * Kept next to the route so a new city hub without an entry is obvious in
 * review rather than silently falling back to a generated line.
 */
const WRITTEN_CITY_DESCRIPTIONS: Record<string, string> = {
  "futsal/kuala-lumpur":
    "Futsal in Kuala Lumpur: courts and venues across the city, the clubs that play here, and guides for anyone putting a game together.",
  "football/kuala-lumpur":
    "Football in Kuala Lumpur: the clubs we list in the city, the pitches they play on, and guides to getting a game going.",
  "football/wangsa-maju":
    "Football in Wangsa Maju: the local club, the pitches in the neighbourhood, and guides for players in this part of Kuala Lumpur.",
  "basketball/kuala-lumpur":
    "Basketball in Kuala Lumpur: courts around the city, the clubs and communities that play there, and guides for finding a run.",
  "badminton/petaling-jaya":
    "Badminton in Petaling Jaya: halls and courts across PJ, the clubs that play there, and guides to getting court time.",
  "pickleball/kuala-lumpur":
    "Pickleball in Kuala Lumpur: where the courts are, who plays there, and guides for anyone picking up the sport in the city.",
  "badminton/kuala-lumpur":
    "Badminton in Kuala Lumpur: the halls we list across KL, the clubs playing here, and guides to booking a court.",
};

export const Route = createFileRoute("/sports/$sport/$city")({
  loader: async ({ params }) => {
    // Timeout → undefined → retryable error (never a hung request, and never a
    // 404 on an indexed hub just because the DB was slow). null stays notFound.
    const data = await withDeadline(
      getSportCityHub({ data: { sport: params.sport, city: params.city } }),
      SSR_LOADER_DEADLINE_MS,
      undefined,
      "sports.$sport.$city hub",
    );
    if (data === undefined) throw new Error("This page is taking too long to load. Please try again.");
    if (!data || !data.hasContent) throw notFound();
    const rails = await withDeadline(
      getDiscoveryRails({ data: { sport: params.sport, city: params.city } }),
      SSR_LOADER_DEADLINE_MS,
      null,
      "sports.$sport.$city rails",
    );
    const content = ensureHubQuality(buildSportCityHubContent(data));
    // Cross-sport rail: latest guides from other sports, same as the sport hub.
    const moreArticles = await withDeadline(
      getRecentPublishedArticles({ data: { excludeSport: params.sport, limit: 6 } }),
      SSR_LOADER_DEADLINE_MS,
      [],
      "sports.$sport.$city latest-guides",
    );
    return { ...data, rails, content, moreArticles };
  },
  head: ({ loaderData, params }) => {
    if (!loaderData) return {};
    const url = `${APP_ORIGIN}/sports/${params.sport}/${params.city}`;
    const title = `${loaderData.sport.name} in ${loaderData.city.name} | ${APP_BRAND}`;
    // Written, per page. The generated line this replaced read
    // "0 upcoming futsal sessions, 0 clubs and local guides in Kuala Lumpur" -
    // a template with counts in it, which is the first thing a reviewer reads
    // and the clearest doorway-page signal on the site. These describe what the
    // page actually carries and claim no inventory. No numbers, because numbers
    // here go stale the moment a session is cancelled.
    const description =
      WRITTEN_CITY_DESCRIPTIONS[`${params.sport}/${params.city}`] ??
      `${loaderData.sport.name} in ${loaderData.city.name}: clubs, venues and guides for players in the city.`;
    const eventScripts = loaderData.recentSessions.slice(0, 10).map((s: any) =>
      jsonLdScript(
        buildSportsEventJsonLd({
          url: s.slug ? `${APP_ORIGIN}/session/${s.slug}` : `${APP_ORIGIN}/sessions/${s.id}`,
          name: s.title,
          sport: loaderData.sport.name,
          startDate: s.start_at,
          city: s.city ?? loaderData.city.name,
          venueName: s.venue_name ?? undefined,
        }),
      ),
    );
    const shareImage = ogCardUrl(APP_ORIGIN, params.sport);
    return {
      meta: [
        { title },
        { name: "description", content: description },
        // Thin/duplicate guard: a hub backed only by city-less national
        // articles (no city-specific sessions/clubs/articles) is a near-
        // duplicate of every other city for this sport — tell crawlers not to
        // index it, but still follow its links.
        // The robots tag comes only from the loader's indexability decision.
        // This block used to carry a hardcoded football city list, which the
        // sitemap never saw - so those two cities were submitted while telling
        // Google to drop them (2026-12-14).
        ...((loaderData as any).indexable === false
          ? [{ name: "robots", content: "noindex, follow" }]
          : []),
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:url", content: url },
        { property: "og:type", content: "website" },
        { property: "og:site_name", content: APP_BRAND },
        { name: "twitter:card", content: "summary_large_image" },
        // Per-sport share card. This hub used to declare no og:image at all,
        // so every sport in every city shared the one generic house image.
        { property: "og:image", content: shareImage },
        { property: "og:image:secure_url", content: shareImage },
        { property: "og:image:alt", content: title },
        { property: "og:image:type", content: OG_CARD_TYPE },
        { property: "og:image:width", content: String(OG_CARD_WIDTH) },
        { property: "og:image:height", content: String(OG_CARD_HEIGHT) },
        { name: "twitter:image", content: shareImage },
      ],
      links: [{ rel: "canonical", href: url }],
      scripts: [
        jsonLdScript(
          buildBreadcrumbJsonLd([
            { name: "Home", url: APP_ORIGIN },
            { name: loaderData.sport.name, url: `${APP_ORIGIN}/sports/${params.sport}` },
            { name: loaderData.city.name, url },
          ]),
        ),
        ...eventScripts,
        ...((loaderData as any).content?.faqs?.length
          ? [
              jsonLdScript(
                buildFaqJsonLd(
                  (loaderData as any).content.faqs.map((f: any) => ({
                    question: f.q,
                    answer: f.a,
                  })),
                  url,
                ),
              ),
            ]
          : []),
      ],
    };
  },
  component: SportCityHub,
});

function SportCityHub() {
  const d = Route.useLoaderData();
  const { sport } = Route.useParams();
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 text-foreground">
      <nav className="text-xs text-muted-foreground">
        <Link to="/">Home</Link> /{" "}
        <Link to="/sports/$sport" params={{ sport }}>
          {d.sport.name}
        </Link>{" "}
        / {d.city.name}
      </nav>
      <h1 className="mt-4 font-display text-4xl font-bold">
        {d.sport.name} in {d.city.name}
      </h1>

      {(d as any).content?.intro && (
        <section
          aria-label="Quick answer"
          className="mt-6 max-w-3xl rounded-xl border border-border/60 bg-card/30 p-4"
        >
          <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-gold">Quick answer</h2>
          <p className="mt-2 text-base leading-relaxed text-muted-foreground">
            {(d as any).content.intro}
          </p>
        </section>
      )}

      {d.recentSessions.length > 0 && (
        <section className="mt-10">
          <h2 className="font-display text-xl font-semibold">Upcoming sessions</h2>
          <ul className="mt-4 space-y-2">
            {d.recentSessions.map((s: any) => (
              <li key={s.id} className="rounded-lg border border-border bg-card/40 p-3">
                <Link
                  to={s.slug ? ("/session/$slug" as never) : ("/sessions/$id" as never)}
                  params={s.slug ? ({ slug: s.slug } as never) : ({ id: s.id } as never)}
                  className="font-medium hover:underline"
                >
                  {s.title}
                </Link>
                <div className="text-xs text-muted-foreground">
                  {new Date(s.start_at).toLocaleString()} · {s.venue_name ?? s.city ?? ""}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {d.topClubs.length > 0 && (
        <section className="mt-10">
          <h2 className="font-display text-xl font-semibold">Clubs</h2>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {d.topClubs.map((c: any) => (
              <Link
                key={c.id}
                to="/club/$clubId"
                params={{ clubId: c.id ?? c.slug }}
                className="rounded-xl border border-border bg-card/40 p-4 hover:bg-card/70"
              >
                <div className="font-semibold">{c.name}</div>
                <div className="text-xs text-muted-foreground">
                  {c.city ?? ""} · {c.member_count ?? 0} members
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {d.articles.length > 0 && (
        <section className="mt-10">
          <h2 className="font-display text-xl font-semibold">Articles</h2>
          <ul className="mt-4 space-y-2">
            {d.articles.map((a: any) => (
              <li key={a.slug}>
                <Link
                  to="/blog/$slug"
                  params={{ slug: a.slug }}
                  className="font-medium hover:underline"
                >
                  {a.title}
                </Link>
                {a.excerpt && <p className="text-xs text-muted-foreground">{a.excerpt}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <LatestGuidesRail
        items={(d as any).moreArticles ?? []}
        eyebrow="Latest guides"
        title="Fresh reads from other sports"
      />

      {(d as any).content && <SportHubBody content={(d as any).content} showIntro={false} />}

      <DiscoveryRails rails={d.rails} />
    </div>
  );
}


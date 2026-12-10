/**
 * Sport hub — /sports/$sport. Content-gated: 404 when no sessions,
 * clubs or articles back the hub.
 */
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import {
  OG_CARD_HEIGHT,
  OG_CARD_TYPE,
  OG_CARD_WIDTH,
  ogCardUrl,
} from "@/lib/og-cards";
import { getSportHub } from "@/lib/sports-hub.functions";
import { getDiscoveryRails } from "@/lib/discovery-rails.functions";
import { getRecentPublishedArticles } from "@/lib/recent-articles.functions";
import { withDeadline, SSR_LOADER_DEADLINE_MS } from "@/lib/ssr-deadline";
import { DiscoveryRails } from "@/components/seo/DiscoveryRails";
import {
  buildSportsOrganizationJsonLd,
  buildBreadcrumbJsonLd,
  buildFaqJsonLd,
  jsonLdScript,
} from "@/lib/seo-jsonld";
import { buildSportHubContent, ensureHubQuality } from "@/lib/sport-hub-content";
import { SportHubBody } from "@/components/seo/SportHubBody";
import { LatestGuidesRail } from "@/components/seo/LatestGuidesRail";
import { APP_ORIGIN, APP_BRAND } from "@/lib/routes";

export const Route = createFileRoute("/sports/$sport")({
  loader: async ({ params }) => {
    // Timeout → undefined → retryable error (never a hung request, and never a
    // 404 on an indexed hub just because the DB was slow). null stays notFound.
    const data = await withDeadline(
      getSportHub({ data: { sport: params.sport } }),
      SSR_LOADER_DEADLINE_MS,
      undefined,
      "sports.$sport hub",
    );
    if (data === undefined) throw new Error("This page is taking too long to load. Please try again.");
    if (!data || !data.hasContent) throw notFound();
    const rails = await withDeadline(
      getDiscoveryRails({ data: { sport: params.sport } }),
      SSR_LOADER_DEADLINE_MS,
      null,
      "sports.$sport rails",
    );
    const content = ensureHubQuality(buildSportHubContent(data));
    // Cross-sport rail: the hub's own articles are linked above; surface the
    // latest guides from everywhere else so every guide has hub incoming links.
    const moreArticles = await withDeadline(
      getRecentPublishedArticles({ data: { excludeSport: params.sport, limit: 6 } }),
      SSR_LOADER_DEADLINE_MS,
      [],
      "sports.$sport latest-guides",
    );
    return { ...data, rails, content, moreArticles };
  },
  head: ({ loaderData, params, matches }) => {
    // The root head owns the sport-only canonical conditional on the active
    // leaf. This avoids a conflicting parent canonical on city subroutes.
    if (!loaderData) return {};
    const url = `${APP_ORIGIN}/sports/${params.sport}`;
    const title = `${loaderData.sport.name} Sessions, Clubs & Articles | ${APP_BRAND}`;
    const description = `Find ${loaderData.sport.name} sessions, clubs and guides on ILWIR. ${loaderData.cities.length} cities · ${loaderData.recentSessions.length} upcoming sessions.`;
    // This head belongs to the parent route, and TanStack merges parent head
    // scripts into every child. On /sports/<sport>/<city> that shipped the
    // sport-hub BreadcrumbList and FAQPage on top of the city ones, so each city
    // page served two of each (@id .../sports/futsal#faq beside the city's own).
    // Gate them on the leaf actually being the hub.
    const leafRouteId = String(
      (matches as Array<{ routeId?: string }> | undefined)?.[
        ((matches as Array<unknown> | undefined)?.length ?? 0) - 1
      ]?.routeId ?? "",
    );
    const isHubLeaf = leafRouteId === "/sports/$sport";
    const scripts: any[] = isHubLeaf ? [
      jsonLdScript(
        buildSportsOrganizationJsonLd({
          url,
          name: `${loaderData.sport.name} on ILWIR`,
          sport: loaderData.sport.name,
        }),
      ),
      jsonLdScript(
        buildBreadcrumbJsonLd([
          { name: "Home", url: APP_ORIGIN },
          { name: "Sports", url: `${APP_ORIGIN}/discover` },
          { name: loaderData.sport.name, url },
        ]),
      ),
    ] : [];
    if (isHubLeaf && loaderData.content?.faqs?.length) {
      scripts.push(
        jsonLdScript(
          buildFaqJsonLd(
            loaderData.content.faqs.map((f: any) => ({ question: f.q, answer: f.a })),
            url,
          ),
        ),
      );
    }
    const shareImage = ogCardUrl(APP_ORIGIN, params.sport);
    return {
      meta: [
        { title },
        { name: "description", content: description },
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
      scripts,
    };
  },
  component: SportHubPage,
});

function SportHubPage() {
  const d = Route.useLoaderData();
  const { sport } = Route.useParams();
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 text-foreground">
      <nav className="text-xs text-muted-foreground">
        <Link to="/">Home</Link> / <Link to="/discover">Sports</Link> / {d.sport.name}
      </nav>
      <h1 className="mt-4 font-display text-4xl font-bold">{d.sport.name}</h1>
      <p className="mt-2 max-w-2xl text-muted-foreground">
        Current listings show {d.recentSessions.length} upcoming public {d.sport.name.toLowerCase()} session{d.recentSessions.length === 1 ? "" : "s"} and {d.topClubs.length} public club{d.topClubs.length === 1 ? "" : "s"}.
      </p>
      {sport === "futsal" && (
        <p className="mt-2 max-w-2xl text-muted-foreground">
          If the rules are your first question, our <Link to="/blog/$slug" params={{ slug: "futsal-5-a-side-rules-malaysia-2026" }} className="underline">guide to 5-a-side futsal rules in Malaysia</Link> covers the laws a social game actually enforces, and <Link to="/blog/$slug" params={{ slug: "futsal-goalkeeper-basics-for-social-games" }} className="underline">futsal goalkeeper basics</Link> explains what the position asks of a new player. Booking a court for the first time? Read the <Link to="/blog/$slug" params={{ slug: "futsal-venue-questions-before-confirming" }} className="underline">questions to ask before confirming a futsal venue</Link> before you pay a deposit.
        </p>
      )}
      {sport === "football" && (
        <p className="mt-2 max-w-2xl text-muted-foreground">
          Hosting for the first time? The <Link to="/blog/$slug" params={{ slug: "11v11-social-football-host-checklist-malaysia" }} className="underline">11-a-side social football host checklist</Link> covers what a host has to arrange before kickoff, and captains who want fewer arguments in the group chat can follow our <Link to="/blog/$slug" params={{ slug: "football-captain-matchday-communication-plan" }} className="underline">matchday communication plan</Link>. On the pitch, <Link to="/blog/$slug" params={{ slug: "football-boots-artificial-grass-ag-tf-fg-malaysia" }} className="underline">football boots for artificial grass</Link> explains AG, TF and FG so you buy the right sole for a Malaysian turf pitch.
        </p>
      )}
      {sport === "badminton" && (
        <p className="mt-2 max-w-2xl text-muted-foreground">
          If this is your first session, our checklist of <Link to="/blog/$slug" params={{ slug: "badminton-first-social-match-equipment-checklist" }} className="underline">what to bring to a first social badminton match</Link> covers the kit people most often forget.
        </p>
      )}
      {sport === "pickleball" && (
        <p className="mt-2 max-w-2xl text-muted-foreground">
          Choosing between formats is the usual first question, so our comparison of <Link to="/blog/$slug" params={{ slug: "pickleball-beginner-session-format-comparison" }} className="underline">beginner pickleball session formats</Link> explains which one suits a first game.
        </p>
      )}

      {d.cities.length > 0 && (
        <section className="mt-10">
          <h2 className="font-display text-xl font-semibold">Cities</h2>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {d.cities.map((c: any) => (
              <Link
                key={c.slug}
                to="/sports/$sport/$city"
                params={{ sport, city: c.slug }}
                className="rounded-xl border border-border bg-card/40 p-4 hover:bg-card/70"
              >
                <div className="font-semibold">{c.name}</div>
                <div className="text-xs text-muted-foreground">
                  {c.sessions} sessions · {c.clubs} clubs
                </div>
              </Link>
            ))}
          </div>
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
        items={d.moreArticles ?? []}
        eyebrow="Latest guides"
        title="Fresh reads from other sports"
      />

      {d.content && <SportHubBody content={d.content} />}

      <DiscoveryRails rails={d.rails} />
    </div>
  );
}


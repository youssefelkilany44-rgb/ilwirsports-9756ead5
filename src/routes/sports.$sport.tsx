/**
 * Sport hub — /sports/$sport. Content-gated: 404 when no sessions,
 * clubs or articles back the hub.
 */
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { getSportHub } from "@/lib/sports-hub.functions";
import { getDiscoveryRails } from "@/lib/discovery-rails.functions";
import { DiscoveryRails } from "@/components/seo/DiscoveryRails";
import {
  buildSportsOrganizationJsonLd,
  buildBreadcrumbJsonLd,
  buildFaqJsonLd,
  jsonLdScript,
} from "@/lib/seo-jsonld";
import { buildSportHubContent, ensureHubQuality } from "@/lib/sport-hub-content";
import { SportHubBody } from "@/components/seo/SportHubBody";
import { APP_ORIGIN, APP_BRAND } from "@/lib/routes";

export const Route = createFileRoute("/sports/$sport")({
  loader: async ({ params }) => {
    const data = await getSportHub({ data: { sport: params.sport } });
    if (!data || !data.hasContent) throw notFound();
    const rails = await getDiscoveryRails({ data: { sport: params.sport } });
    const content = ensureHubQuality(buildSportHubContent(data));
    return { ...data, rails, content };
  },
  head: ({ loaderData, params }) => {
    if (!loaderData) return {};
    const url = `${APP_ORIGIN}/sports/${params.sport}`;
    const title = `${loaderData.sport.name} Sessions, Clubs & Articles | ${APP_BRAND}`;
    const description = `Find ${loaderData.sport.name} sessions, clubs and guides on ILWIR. ${loaderData.cities.length} cities · ${loaderData.recentSessions.length} upcoming sessions.`;
    const scripts = [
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
    ];
    if (loaderData.content?.faqs?.length) {
      scripts.push(
        jsonLdScript(
          buildFaqJsonLd(
            loaderData.content.faqs.map((f: any) => ({ question: f.q, answer: f.a })),
            url,
          ),
        ),
      );
    }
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
      ],
      links: [{ rel: "canonical", href: url }],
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
        Open {d.sport.name.toLowerCase()} sessions, verified hosts, clubs and city guides — all on
        ILWIR.
      </p>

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

      {d.content && <SportHubBody content={d.content} />}

      <DiscoveryRails rails={d.rails} />
    </div>
  );
}

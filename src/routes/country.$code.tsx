/**
 * Country hub — /country/$code. Content-gated: 404 unless real
 * articles or sessions exist. Knowledge-graph entry that links
 * Country → Sport → City → Articles.
 */
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { getCountryHub } from "@/lib/country-hub.functions";
import { getDiscoveryRails } from "@/lib/discovery-rails.functions";
import { withDeadline, SSR_LOADER_DEADLINE_MS } from "@/lib/ssr-deadline";
import { DiscoveryRails } from "@/components/seo/DiscoveryRails";
import { buildBreadcrumbJsonLd, jsonLdScript } from "@/lib/seo-jsonld";
import { APP_ORIGIN, APP_BRAND } from "@/lib/routes";

export const Route = createFileRoute("/country/$code")({
  loader: async ({ params }) => {
    // Timeout → undefined → retryable error (never a hung request, and never a
    // 404 on an indexed hub just because the DB was slow). null stays notFound.
    const data = await withDeadline(
      getCountryHub({ data: { code: params.code } }),
      SSR_LOADER_DEADLINE_MS,
      undefined,
      "country.$code hub",
    );
    if (data === undefined) throw new Error("This page is taking too long to load. Please try again.");
    if (!data || !data.hasContent) throw notFound();
    const rails = await withDeadline(
      getDiscoveryRails({ data: { country: params.code } }),
      SSR_LOADER_DEADLINE_MS,
      null,
      "country.$code rails",
    );
    return { ...data, rails };
  },
  head: ({ loaderData, params }) => {
    if (!loaderData) return {};
    const url = `${APP_ORIGIN}/country/${params.code.toLowerCase()}`;
    const title = `Sports in ${loaderData.country.name} | ${APP_BRAND}`;
    const description = `Discover ${loaderData.sports.length} sports, sessions, clubs and guides across ${loaderData.country.name}.`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:url", content: url },
        { property: "og:type", content: "website" },
        { property: "og:site_name", content: APP_BRAND },
      ],
      links: [{ rel: "canonical", href: url }],
      scripts: [
        jsonLdScript(
          buildBreadcrumbJsonLd([
            { name: "Home", url: APP_ORIGIN },
            { name: loaderData.country.name, url },
          ]),
        ),
      ],
    };
  },
    errorComponent: ({ error: rawError }) => { const error = rawError instanceof Error ? rawError : new Error(String(rawError)); return (
      <div className="p-8 text-rose-300">
        Failed to load this page — please try again.
        {/* RT-03: raw loader messages can carry backend internals; DEV only. */}
        {import.meta.env?.DEV && (
          <pre className="mt-2 max-w-full overflow-hidden text-[10px]">{error.message}</pre>
        )}
      </div>
    ); },
  notFoundComponent: () => (
    <div className="p-8 text-muted-foreground">No content for this country yet.</div>
  ),
  component: CountryHub,
});

function CountryHub() {
  const d = Route.useLoaderData() as any;
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 text-foreground">
      <nav className="text-xs text-muted-foreground">
        <Link to="/">Home</Link> / Countries
      </nav>
      <h1 className="mt-4 font-display text-4xl font-bold">Sports in {d.country.name}</h1>
      <p className="mt-2 text-muted-foreground">{d.sports.length} sports with active content.</p>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {d.sports.map((s: any) => (
          <div key={s.slug} className="rounded-xl border border-border bg-card/40 p-4">
            <div className="flex items-baseline justify-between">
              <Link
                to="/sports/$sport"
                params={{ sport: s.slug }}
                className="font-display text-lg font-semibold underline-offset-4 hover:underline"
              >
                {s.name}
              </Link>
              <span className="text-xs text-muted-foreground">
                {s.articles} article{s.articles === 1 ? "" : "s"}
              </span>
            </div>
            {s.cities.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                {s.cities.map((c: any) => (
                  <Link
                    key={c.slug}
                    to="/sports/$sport/$city"
                    params={{ sport: s.slug, city: c.slug }}
                    className="rounded-full border border-border bg-background/60 px-3 py-1 capitalize hover:border-primary"
                  >
                    {c.name}
                    {c.sessions > 0 ? ` · ${c.sessions}` : ""}
                  </Link>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {d.recentArticles.length > 0 && (
        <section className="mt-12">
          <h2 className="font-display text-xl font-semibold">Latest articles</h2>
          <ul className="mt-4 space-y-2">
            {d.recentArticles.map((a: any) => (
              <li key={a.slug}>
                <Link
                  to="/blog/$slug"
                  params={{ slug: a.slug }}
                  className="text-sm underline-offset-4 hover:underline"
                >
                  {a.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <DiscoveryRails rails={d.rails} />
    </div>
  );
}

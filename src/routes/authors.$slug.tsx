/**
 * Author profile page — currently only /authors/ilwir-editorial.
 * Renders bio, expertise, and the author's published articles. Emits
 * ProfilePage + Person + ItemList JSON-LD for E-E-A-T authority signals.
 */
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { APP_ORIGIN, APP_BRAND } from "@/lib/routes";
import {
  buildBreadcrumbJsonLd,
  buildFounderPersonNode,
  FOUNDER_NAME,
  FOUNDER_TITLE,
  jsonLdScript,
} from "@/lib/seo-jsonld";
import { getDiscoveryRails } from "@/lib/discovery-rails.functions";
import { withDeadline, SSR_LOADER_DEADLINE_MS } from "@/lib/ssr-deadline";
import { DiscoveryRails } from "@/components/seo/DiscoveryRails";

type Author = {
  slug: string;
  name: string;
  bio?: string;
  expertise?: string[];
  sports?: string[];
  avatar?: string;
  ownerReview?: boolean;
};

const AUTHORS: Record<string, Author> = {
  "ilwir-editorial": {
    slug: "ilwir-editorial",
    name: "ILWIR Editorial",
    bio:
      "ILWIR Editorial is the in-house sports desk for ILWIR Sports — covering futsal, " +
      "football, badminton, padel, pickleball, and the brotherhood that grows around them. " +
      "We write for athletes who train with purpose and play with character.",
    expertise: [
      "Sports community building",
      "Pickup & league coverage",
      "Venue guides",
      "Player development",
      "Faith-aligned athlete lifestyle",
    ],
    sports: ["Futsal", "Football", "Badminton", "Padel", "Pickleball"],
    avatar: "/og-default.jpg?v=3",
  },
  "yusuf-kilany": {
    slug: "yusuf-kilany",
    name: FOUNDER_NAME,
    // docs/content/owner-notes.md has article-experience prompts, not founder-profile facts.
    // Keep the profile visibly pending until owner-approved details are supplied.
    ownerReview: true,
  },
};

const listAuthorArticles = createServerFn({ method: "GET" })
  .inputValidator((d: { author_name: string }) => d)
  .handler(async ({ data }) => {
    try {
    const { data: rows } = await supabaseAdmin
      .from("articles")
      .select("slug, title, excerpt, published_at, hero_url")
      .eq("status", "published")
      .eq("author_name", data.author_name)
      .order("published_at", { ascending: false })
      .limit(50);
    return rows ?? [];
    } catch (err) {
      // Author pages must not 500 when the DB hiccups — the route shows an
      // empty article list instead.
      console.error("[listAuthorArticles] degraded to []", err);
      return [];
    }
  });

export const Route = createFileRoute("/authors/$slug")({
  loader: async ({ params }) => {
    const author = AUTHORS[params.slug];
    if (!author) throw notFound();
    const [articles, rails] = await Promise.all([
      withDeadline(
        listAuthorArticles({ data: { author_name: author.name } }),
        SSR_LOADER_DEADLINE_MS,
        [],
        "authors.$slug articles",
      ),
      withDeadline(getDiscoveryRails({ data: {} }), SSR_LOADER_DEADLINE_MS, null, "authors.$slug rails"),
    ]);
    return { author, articles, rails };
  },
  head: ({ loaderData, params }) => {
    if (!loaderData) return {};
    const a = loaderData.author;
    const url = `${APP_ORIGIN}/authors/${params.slug}`;
    const title = a.ownerReview
      ? `${FOUNDER_TITLE} | ${APP_BRAND}`
      : `${a.name} — Sports Writer | ${APP_BRAND}`;
    const description = a.bio?.slice(0, 155) ?? "Founder biography pending owner review.";
    const profileJsonLd = {
      "@context": "https://schema.org",
      "@type": "ProfilePage",
      "@id": `${url}#profile`,
      url,
      name: title,
      mainEntity: a.ownerReview
        ? buildFounderPersonNode()
        : {
            "@type": "Person",
            "@id": `${url}#person`,
            name: a.name,
            url,
            description: a.bio,
            image: a.avatar ? `${APP_ORIGIN}${a.avatar}` : undefined,
            knowsAbout: [...(a.expertise ?? []), ...(a.sports ?? [])],
            worksFor: { "@type": "Organization", name: APP_BRAND, url: APP_ORIGIN },
          },
    };
    const itemList = {
      "@context": "https://schema.org",
      "@type": "ItemList",
      itemListElement: loaderData.articles.map((r: any, i: number) => ({
        "@type": "ListItem",
        position: i + 1,
        url: `${APP_ORIGIN}/blog/${r.slug}`,
        name: r.title,
      })),
    };
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: a.name },
        { property: "og:description", content: description },
        { property: "og:type", content: "profile" },
        { property: "og:url", content: url },
      ],
      links: [{ rel: "canonical", href: url }],
      scripts: [
        jsonLdScript(profileJsonLd),
        jsonLdScript(
          buildBreadcrumbJsonLd([
            { name: "Home", url: APP_ORIGIN },
            { name: "Authors", url: `${APP_ORIGIN}/authors` },
            { name: a.name, url },
          ]),
        ),
        jsonLdScript(itemList),
      ],
    };
  },
  component: AuthorPage,
});

function AuthorPage() {
  const { author, articles, rails } = Route.useLoaderData();
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 text-foreground">
      <nav className="text-xs text-muted-foreground">
        <Link to="/">Home</Link> / Authors
      </nav>
      <h1 className="mt-4 font-display text-4xl font-bold">{author.name}</h1>
      {author.ownerReview ? (
        <section className="mt-4 rounded-xl border border-border bg-card/40 p-4" aria-label="Founder biography status">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">[OWNER REVIEW]</p>
          <p className="mt-2 text-lg text-muted-foreground">
            Founder biography is pending owner review. Details will be added after review.
          </p>
        </section>
      ) : (
        <>
          <p className="mt-4 text-lg text-muted-foreground">{author.bio}</p>
          {((author.expertise?.length ?? 0) > 0 || (author.sports?.length ?? 0) > 0) && (
            <section className="mt-8 grid gap-4 sm:grid-cols-2">
              {author.expertise && author.expertise.length > 0 && (
                <div className="rounded-xl border border-border bg-card/40 p-4">
                  <h2 className="text-xs uppercase text-muted-foreground">Expertise</h2>
                  <ul className="mt-2 space-y-1 text-sm">
                    {author.expertise.map((e: string) => (
                      <li key={e}>· {e}</li>
                    ))}
                  </ul>
                </div>
              )}
              {author.sports && author.sports.length > 0 && (
                <div className="rounded-xl border border-border bg-card/40 p-4">
                  <h2 className="text-xs uppercase text-muted-foreground">Sports covered</h2>
                  <ul className="mt-2 space-y-1 text-sm">
                    {author.sports.map((s: string) => (
                      <li key={s}>· {s}</li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}
        </>
      )}
      <section className="mt-10">
        <h2 className="font-display text-xl font-semibold">
          Published articles ({articles.length})
        </h2>
        {articles.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">No articles yet — check back soon.</p>
        ) : (
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {articles.map((r: any) => (
              <li key={r.slug} className="rounded-lg border border-border bg-card/40 p-3">
                <Link
                  to="/blog/$slug"
                  params={{ slug: r.slug }}
                  className="font-medium underline-offset-4 hover:underline"
                >
                  {r.title}
                </Link>
                {r.excerpt && (
                  <p className="mt-1 text-xs text-muted-foreground line-clamp-2">{r.excerpt}</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <DiscoveryRails rails={rails} />
    </main>
  );
}

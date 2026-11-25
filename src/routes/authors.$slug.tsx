/**
 * Author profile page — currently only /authors/ilwir-editorial.
 * Renders bio, expertise, and the author's published articles. Emits
 * ProfilePage + Person + ItemList JSON-LD for E-E-A-T authority signals.
 */
import { createFileRoute, Link, notFound, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { excludesNonIndexableSessionArticles } from "@/lib/session-article/visibility";
import { APP_ORIGIN, APP_BRAND, brandedUrl } from "@/lib/routes";
import {
  buildBreadcrumbJsonLd,
  buildFounderPersonNode,
  FOUNDER_EDUCATION,
  FOUNDER_JOB_TITLE,
  FOUNDER_LANGUAGES,
  FOUNDER_LEGACY_NAMES,
  FOUNDER_NAME,
  FOUNDER_PROFILE_SLUG,
  jsonLdScript,
} from "@/lib/seo-jsonld";
import { getDiscoveryRails } from "@/lib/discovery-rails.functions";
import { withDeadline, SSR_LOADER_DEADLINE_MS } from "@/lib/ssr-deadline";
import { DiscoveryRails } from "@/components/seo/DiscoveryRails";
import { loadPublicAuthorProfile } from "@/lib/article-author-profile.loader";
import { buildPublicAuthorNode } from "@/lib/article-author-public";
import type { PublicAuthorProfile } from "@/lib/article-author-profile";
import { entitySocialMeta } from "@/lib/store/entity-social-meta";

type Author = {
  profile?: PublicAuthorProfile;
  kind?: "person" | "organization";
  slug: string;
  name: string;
  /** Professional title under the name, and Person.jobTitle. */
  role?: string;
  bio?: string;
  expertise?: string[];
  sports?: string[];
  /** Owner-confirmed education, for Person.alumniOf. */
  education?: readonly string[];
  /** Owner-confirmed languages, for Person.knowsLanguage. */
  languages?: readonly string[];
  /** Owner-confirmed selected projects, one line each. */
  projects?: readonly string[];
  /** Names the articles may carry for this author, older spellings included. */
  names?: readonly string[];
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
  // Owner-confirmed facts only (AUTHOR_FACTS_YUSUF_HATEM.md, 2026-10-24). No phone, e-mail,
  // registration number, nationality, date of birth, address or photo is published here.
  [FOUNDER_PROFILE_SLUG]: {
    slug: FOUNDER_PROFILE_SLUG,
    name: FOUNDER_NAME,
    role: FOUNDER_JOB_TITLE,
    // OWNER REVIEW: the bio is the owner's suggested text, humanized. The "reviews what the site
    // publishes" line is an editorial claim the owner has to confirm before it is treated as true.
    bio:
      "Yusuf Hatem founded ILWIR SPORTS. He is a BEM-registered " +
      "Graduate Engineer in mechatronics, based in Kuala Lumpur, with an MEng in Mechatronic " +
      "Engineering from De Montfort University (UK) and a BEng (Hons) from Asia Pacific University, " +
      "Malaysia. His professional work covers industrial automation and product engineering. He built " +
      "ILWIR SPORTS to make it simple for Muslim athletes in Malaysia to find, join and host games " +
      "that honour their values.",
    expertise: [
      "Industrial automation",
      "Machine and electrical controls",
      "Product design for manufacture",
      "Sports community building",
    ],
    education: FOUNDER_EDUCATION,
    languages: FOUNDER_LANGUAGES,
    projects: [
      "IoT smart helmet for mine safety: gas, temperature and heart-rate sensing",
      "Machine-vision defect inspection with YOLOv5",
      "ABB IRB-120 robot path programming",
    ],
    names: [FOUNDER_NAME, ...FOUNDER_LEGACY_NAMES],
    // Owner-provided optimized portrait: only for this verified Person.
    avatar: "/authors/yusuf-hatem-avatar.jpg",
  },
};

/** Old profile slugs that now 301 to their canonical author page. */
const LEGACY_AUTHOR_SLUGS: Record<string, string> = {
  "yusuf-kilany": FOUNDER_PROFILE_SLUG,
};

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
}

const listAuthorArticles = createServerFn({ method: "GET" })
  .inputValidator((d: { author_names: string[] }) => d)
  .handler(async ({ data }) => {
    try {
    const { data: rows } = await supabaseAdmin
      .from("articles")
      .select("slug, title, excerpt, published_at, hero_url")
      .eq("status", "published")
      .lte("published_at", new Date().toISOString())
      .or(excludesNonIndexableSessionArticles)
      .in("author_name", data.author_names)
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
    const legacySlug = LEGACY_AUTHOR_SLUGS[params.slug];
    if (legacySlug) throw redirect({ to: "/authors/$slug", params: { slug: legacySlug }, statusCode: 301 });
    const resolution = await loadPublicAuthorProfile({ slug: params.slug });
    const p = resolution.profile;
    const author: Author | undefined = p ? {
      profile: p, kind: p.kind, slug: p.slug, name: p.name, role: p.role || undefined, bio: p.bio,
      expertise: p.expertise, sports: p.sports, education: p.education, languages: p.languages,
      projects: p.projects, names: p.aliases, avatar: p.portraitUrl ?? undefined,
    } : resolution.status === "unavailable" && Object.hasOwn(AUTHORS, params.slug) ? AUTHORS[params.slug] : undefined;
    if (!author) throw notFound();
    const [articles, rails] = await Promise.all([
      withDeadline(
        listAuthorArticles({ data: { author_names: [...(author.names ?? [author.name])] } }),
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
    const url = brandedUrl(`/authors/${params.slug}`);
    const title = a.ownerReview
      ? `${a.name} | ${APP_BRAND}`
      : `${a.name} — ${a.role || (a.kind === "person" ? "Contributor" : a.slug === "ilwir-editorial" ? "Editorial team" : "Author profile")} | ${APP_BRAND}`;
    // While a biography is under owner review the page is kept out of the
    // index, carries no description, and emits no Person/ProfilePage.
    const description = a.ownerReview ? undefined : a.bio?.slice(0, 155);
    const robots = a.ownerReview ? [{ name: "robots", content: "noindex,nofollow" }] : [];
    const profileJsonLd = a.ownerReview
      ? null
      : {
          "@context": "https://schema.org",
          "@type": "ProfilePage",
          "@id": `${url}#profile`,
          url,
          name: title,
          mainEntity: a.profile ? buildPublicAuthorNode(a.profile) : a.slug === FOUNDER_PROFILE_SLUG ? buildFounderPersonNode() : {
            "@type": a.slug === "ilwir-editorial" ? "Organization" : "Person",
            "@id": `${url}#${a.slug === "ilwir-editorial" ? "organization" : "person"}`,
            name: a.name,
            alternateName: a.names?.filter((name) => name !== a.name),
            url,
            description: a.bio,
            jobTitle: a.role,
            alumniOf: a.education?.map((name) => ({ "@type": "CollegeOrUniversity", name })),
            knowsLanguage: a.languages ? [...a.languages] : undefined,
            image: a.avatar ? `${APP_ORIGIN}${a.avatar}` : undefined,
            knowsAbout: [...(a.expertise ?? []), ...(a.sports ?? [])],
            ...(a.slug === "ilwir-editorial" ? {parentOrganization:{ "@type": "Organization", name: APP_BRAND, url: APP_ORIGIN }} : {worksFor:{ "@type": "Organization", name: APP_BRAND, url: APP_ORIGIN }}),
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
        ...robots,
        { title },
        ...(description ? [{ name: "description", content: description }] : []),
        { property: "og:title", content: a.name },
        ...(description ? [{ property: "og:description", content: description }] : []),
        { property: "og:type", content: "profile" },
        { property: "og:url", content: url },
        ...entitySocialMeta({ title: a.name, description: description ?? "", image: a.avatar, alt: a.kind === "organization" || a.slug === "ilwir-editorial" ? a.name : "Portrait of " + a.name }),
      ],
      links: [{ rel: "canonical", href: url }],
      scripts: [
        ...(profileJsonLd ? [jsonLdScript(profileJsonLd)] : []),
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
    <article className="mx-auto max-w-3xl px-4 py-10 text-foreground">
      <nav className="text-xs text-muted-foreground">
        <Link to="/">Home</Link> / Authors
      </nav>
      <header className="mt-4 flex items-center gap-4">
        {author.avatar && (author.profile || author.slug === FOUNDER_PROFILE_SLUG) ? (
          <img src={author.avatar} width={64} height={64}
            alt={author.kind === "organization" ? author.name : `Portrait of ${author.name}`}
            className="h-16 w-16 shrink-0 rounded-full border border-border object-cover"
            decoding="async" />
        ) : (
          <span aria-hidden="true"
            className="grid h-16 w-16 shrink-0 place-items-center rounded-full border border-border bg-card font-display text-lg font-bold text-foreground">
            {initialsOf(author.name)}
          </span>
        )}
        <div className="min-w-0">
          <h1 className="break-words font-display text-3xl font-bold sm:text-4xl">{author.name}</h1>
          {author.role && <p className="mt-1 text-sm text-muted-foreground">{author.role}</p>}
        </div>
      </header>
      {/* ownerReview hides the biography until owner-approved facts exist for a profile. */}
      {author.ownerReview ? null : (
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
          {author.projects && author.projects.length > 0 && (
            <section className="mt-8" aria-labelledby="author-projects">
              <h2 id="author-projects" className="font-display text-xl font-semibold">
                Selected projects
              </h2>
              <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                {author.projects.map((project: string) => (
                  <li key={project}>{project}</li>
                ))}
              </ul>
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
    </article>
  );
}

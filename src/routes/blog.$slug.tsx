import { EntityTemplateLayout } from "@/components/store/EntityTemplateLayout";
import { loadEntityTemplate } from "@/lib/store/visual-template.loader";
import { entitySocialMeta, entitySocialImage } from "@/lib/store/entity-social-meta";
/**
 * Public article reader for CMS-authored articles. Static legacy blog
 * routes (e.g. /blog/best-futsal-courts-kuala-lumpur) match first;
 * unknown slugs fall through to this dynamic route.
 */
import { createFileRoute, Link, notFound, redirect } from "@tanstack/react-router";
import { resolvePublicArticleAlias } from "@/lib/article-slug-alias.functions";
import { safeArticleSlug } from "@/lib/article-slug-alias";
import { getPublicArticle, getRelatedArticles } from "@/lib/admin-articles.functions";
import { renderMd, withoutRepeatedArticleTitle } from "@/lib/article-markdown";
import { buildArticleGraph, jsonLdScript } from "@/lib/seo-jsonld";
import { APP_ORIGIN, APP_BRAND } from "@/lib/routes";
import { getSport } from "@/lib/seo-taxonomy";
import { buildSessionEventJsonLd } from "@/lib/session-article/event-jsonld";
import { BackButton } from "@/components/navigation/BackButton";
import { SessionReviewsSection } from "@/components/articles/SessionReviewsSection";
import { ArticleProductBridge } from "@/components/articles/ArticleProductBridge";
import { linkedArticleAuthor } from "@/lib/article-author-identity";
import { loadPublicAuthorProfile } from "@/lib/article-author-profile.loader";

import { getDiscoveryRails } from "@/lib/discovery-rails.functions";
import { withDeadline, SSR_LOADER_DEADLINE_MS } from "@/lib/ssr-deadline";
import { DiscoveryRails } from "@/components/seo/DiscoveryRails";
import {
  ArticleComments,
  ArticleReactions,
  ReadingProgress,
} from "@/components/articles/ArticleSocial";
import {
  getArticleSocial,
  submitArticleComment,
  toggleArticleReaction,
  articleCommentRefusalMessage,
} from "@/lib/article-social.functions";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";
import { useSignInSearch } from "@/components/auth/SignInToContinue";

function normalizeArticleFaqs(raw: unknown): Array<{ question: string; answer: string }> {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((value: unknown) => {
      const f = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
      return {
        question:
          typeof f?.question === "string"
            ? f.question.trim()
            : typeof f?.q === "string"
              ? f.q.trim()
              : "",
        answer:
          typeof f?.answer === "string"
            ? f.answer.trim()
            : typeof f?.a === "string"
              ? f.a.trim()
              : "",
      };
    })
    .filter((f) => f.question.length > 0 && f.answer.length > 0);
}

export const Route = createFileRoute("/blog/$slug")({
  loader: async ({ params }) => {
    if (safeArticleSlug(params.slug)) {
      const canonicalSlug = await resolvePublicArticleAlias({ data: { slug: params.slug } });
      if (canonicalSlug)
        throw redirect({ to: "/blog/$slug", params: { slug: canonicalSlug }, statusCode: 301 });
    }
    const templateRead = loadEntityTemplate({ kind: "article", slug: params.slug });
    let article;
    try {
      // Timeout → null → the same non-500 notFound as a backend hiccup.
      article = await withDeadline(
        getPublicArticle({ data: { slug: params.slug } }),
        SSR_LOADER_DEADLINE_MS,
        null,
        "blog.$slug article",
      );
    } catch (err) {
      // A backend hiccup must read as a 404 (non-500) on an indexed URL.
      console.error("[blog.$slug] article fetch failed → notFound", err);
      throw notFound();
    }
    if (!article) throw notFound();
    const [related, rails, authorResolution] = await Promise.all([
      withDeadline(
        getRelatedArticles({
          data: {
            slug: params.slug,
            sport_slug: article.sport_slug ?? null,
            country_code: article.country_code ?? null,
            city: article.city ?? null,
            limit: 6,
          },
        }),
        SSR_LOADER_DEADLINE_MS,
        [],
        "blog.$slug related",
      ),
      withDeadline(
        getDiscoveryRails({
          data: {
            sport: article.sport_slug ?? undefined,
            country: article.country_code ?? undefined,
            city: article.city ?? undefined,
            excludeArticleSlug: params.slug,
          },
        }),
        SSR_LOADER_DEADLINE_MS,
        null,
        "blog.$slug rails",
      ),
      loadPublicAuthorProfile({ byline: article.author_name?.trim() || "ILWIR Editorial" }),
    ]);
    return { ...article, related, rails, authorResolution, template: await templateRead };
  },
  head: ({ loaderData, params }) => {
    if (!loaderData) return {};
    const url = `${APP_ORIGIN}/blog/${params.slug}`;
    const title = `${loaderData.title} | ${APP_BRAND}`;
    const description =
      loaderData.meta_description?.trim() || loaderData.excerpt || loaderData.title;
    const image = entitySocialImage(loaderData.hero_url);
    const robots =
      loaderData.is_unenriched_product_article === true ||
      loaderData.is_session_article_noindex === true
        ? [{ name: "robots", content: "noindex,follow" }]
        : [];
    return {
      meta: [
        ...robots,
        { title },
        { name: "description", content: description },
        { property: "og:title", content: loaderData.title },
        { property: "og:description", content: description },
        { property: "og:type", content: "article" },
        { property: "og:url", content: url },
        ...entitySocialMeta({ title: loaderData.title, description, image }),
        { property: "og:site_name", content: APP_BRAND },
        loaderData.published_at
          ? { property: "article:published_time", content: loaderData.published_at }
          : null,
        loaderData.updated_at
          ? { property: "article:modified_time", content: loaderData.updated_at }
          : null,
      ].filter((entry) => entry !== null),
      links: [{ rel: "canonical", href: url }],
      scripts: [
        jsonLdScript(
          buildArticleGraph({
            article: {
              url,
              title: loaderData.title,
              description,
              image,
              datePublished:
                loaderData.published_at ?? loaderData.updated_at ?? new Date().toISOString(),
              dateModified: loaderData.updated_at ?? undefined,
              authorName: loaderData.author_name ?? "ILWIR Editorial",
              authorProfile: loaderData.authorResolution.status === "unavailable" ? undefined : loaderData.authorResolution.profile,
            },
            breadcrumbs: [
              { name: "Home", url: APP_ORIGIN },
              { name: "Blog", url: `${APP_ORIGIN}/blog` },
              { name: loaderData.title, url },
            ],
            faq: (() => {
              const faqs = normalizeArticleFaqs(loaderData.faq);
              return faqs.length > 0 ? faqs : undefined;
            })(),
          }),
        ),
        // FR-023: a linked session article also carries its SportsEvent. Built only
        // from the session's own fields; the builder omits anything not on the row.
        ...(() => {
          const ev = loaderData.session_event;
          if (!ev) return [];
          const event = buildSessionEventJsonLd({
            url,
            name: ev.name || loaderData.title,
            sport: loaderData.sport_slug ? (getSport(loaderData.sport_slug)?.name ?? null) : null,
            startAt: ev.startAt,
            endAt: ev.endAt,
            venueName: ev.venueName,
            venueAddress: ev.venueAddress,
            city: ev.city,
            cancelled: ev.cancelled,
            feeCents: ev.feeCents,
            currency: ev.currency,
          });
          return event ? [jsonLdScript(event)] : [];
        })(),
      ],
    };
  },
  component: BlogArticle,
});

function ArticleSocialBlock({ articleId }: { articleId: string }) {
  const { user, loading: authLoading } = useAuth();
  const signInSearch = useSignInSearch();
  const signedIn = !!user;
  const socialFn = useServerFn(getArticleSocial);
  const toggleReactionFn = useServerFn(toggleArticleReaction);
  const submitCommentFn = useServerFn(submitArticleComment);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [commentBusy, setCommentBusy] = useState(false);
  const [reactionOverride, setReactionOverride] = useState<{
    reacted: boolean;
    count: number;
  } | null>(null);

  // The key carries the viewer, so the "reacted" flag refreshes after sign-in.
  const socialQ = useQuery({
    queryKey: ["article-social", articleId, user?.id ?? "anon"],
    enabled: !!articleId,
    queryFn: () => socialFn({ data: { article_id: articleId } }),
  });

  const onToggleReaction = async (targetArticleId: string) => {
    try {
      const res = await toggleReactionFn({ data: { article_id: targetArticleId } });
      setReactionOverride({ reacted: res.reacted, count: res.count });
      await socialQ.refetch?.();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "That reaction could not be saved.");
    }
  };

  const onSubmitComment = async (targetArticleId: string, body: string) => {
    setCommentBusy(true);
    setCommentError(null);
    try {
      await submitCommentFn({ data: { article_id: targetArticleId, body } });
      await socialQ.refetch?.();
    } catch (e: unknown) {
      // The RPC raises stable codes; the reader gets a sentence, not SQL.
      const code = e instanceof Error ? e.message : "";
      setCommentError(articleCommentRefusalMessage(code));
      throw e;
    } finally {
      setCommentBusy(false);
    }
  };

  // Nothing is offered while auth is still resolving: a signed-in reader must
  // never see the sign-in prompt flash first.
  const actionsReady = !authLoading;

  let commentsSection: ReactNode;
  if (!actionsReady || socialQ.isPending) {
    commentsSection = (
      <section aria-label="Comments" className="mt-12">
        <p role="status" className="text-sm text-muted-foreground">
          Loading comments…
        </p>
      </section>
    );
  } else if (socialQ.isError) {
    commentsSection = (
      <section aria-label="Comments" className="mt-12">
        <h2 className="font-display text-xl font-semibold">Comments</h2>
        <p role="alert" className="mt-3 text-sm text-muted-foreground">
          The comments could not load right now.
        </p>
        <button
          type="button"
          onClick={() => socialQ.refetch?.()}
          className="mt-3 inline-flex min-h-[44px] items-center rounded-full border border-border px-4 text-sm font-semibold"
        >
          Try again
        </button>
      </section>
    );
  } else {
    commentsSection = (
      <ArticleComments
        articleId={articleId}
        comments={socialQ.data?.comments ?? []}
        onSubmit={onSubmitComment}
        submitting={commentBusy}
        error={commentError}
        signedIn={signedIn}
      />
    );
  }

  return (
    <>
      {actionsReady &&
        (signedIn ? (
          <ArticleReactions
            articleId={articleId}
            count={reactionOverride?.count ?? socialQ.data?.count ?? 0}
            reacted={reactionOverride?.reacted ?? !!socialQ.data?.reacted}
            onToggle={onToggleReaction}
          />
        ) : (
          <p className="mt-8 text-sm text-muted-foreground">
            <Link
              to="/login"
              search={signInSearch}
              className="text-emerald-glow underline underline-offset-4"
            >
              Sign in
            </Link>{" "}
            to like this article.
          </p>
        ))}
      {commentsSection}
    </>
  );
}

function BlogArticle() {
  const a = Route.useLoaderData();
  const visibleFaqs = normalizeArticleFaqs(a.faq);
  const byline = linkedArticleAuthor(a.author_byline, a.authorResolution);

  const sport = a.sport_slug ? getSport(a.sport_slug) : null;
  return (
    <EntityTemplateLayout entity={{ kind: "article", slug: a.slug }} template={a.template}>
      <div className="min-h-dvh bg-background text-foreground">
        {/* Long-form reader: the crumb used to scroll away, stranding readers who
          arrived from search. The crumb links stay as real anchors so crawlers
          keep following them — BackButton is a <button> and is not crawlable. */}
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border/40 bg-background/85 px-4 py-3 backdrop-blur-md">
          <BackButton fallbackTo="/blog" label="Blog" />
          <nav className="min-w-0 text-xs text-muted-foreground">
            <Link to="/" className="hover:text-pearl">
              Home
            </Link>{" "}
            /{" "}
            <Link to="/blog" className="hover:text-pearl">
              Blog
            </Link>
          </nav>
        </header>

        <article className="mx-auto max-w-4xl px-5 pb-24 pt-8 text-foreground sm:px-8">
          <header className="mx-auto max-w-[68ch]">
            <p className="text-[11px] font-bold uppercase tracking-[0.23em] text-gold">
              ILWIR Journal <span className="mx-2 text-muted-foreground">/</span>
              {a.product_link
                ? "Official kit guide"
                : a.session_id
                  ? "Matchday story"
                  : "Community guide"}
            </p>
            <h1 className="mt-4 text-balance font-display text-3xl font-bold leading-[1.12] tracking-tight text-pearl sm:text-5xl">
              {a.title}
            </h1>
            {a.excerpt && (
              <p className="mt-5 border-l-2 border-emerald-glow/70 pl-4 text-base leading-8 text-pearl/80 sm:text-lg">
                {a.excerpt}
              </p>
            )}
            <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-mist">
              {byline.href ? (
                <a
                  href={byline.href}
                  className="inline-flex min-h-8 items-center gap-2 rounded-full text-emerald-200 underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300"
                  aria-label={`Read about author ${byline.name}`}
                >
                  {byline.avatar && (
                    <img
                      src={byline.avatar}
                      alt=""
                      width={24}
                      height={24}
                      className="pointer-events-none h-6 w-6 shrink-0 rounded-full border border-gold/20 object-cover"
                    />
                  )}
                  <span>By {byline.name}</span>
                </a>
              ) : (
                <span>By {byline.name}</span>
              )}
              {a.published_at && (
                <>
                  <span aria-hidden="true">·</span>
                  <time dateTime={a.published_at}>
                    {new Date(a.published_at).toLocaleDateString("en-MY", {
                      year: "numeric",
                      month: "short",
                      day: "numeric",
                      timeZone: "Asia/Kuala_Lumpur",
                    })}
                  </time>
                </>
              )}
              {a.updated_at &&
                new Date(a.updated_at).toLocaleDateString("en-CA", {
                  timeZone: "Asia/Kuala_Lumpur",
                }) !==
                  (a.published_at
                    ? new Date(a.published_at).toLocaleDateString("en-CA", {
                        timeZone: "Asia/Kuala_Lumpur",
                      })
                    : "") && (
                  <span>
                    Updated{" "}
                    <time dateTime={a.updated_at}>
                      {new Date(a.updated_at).toLocaleDateString("en-MY", {
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                        timeZone: "Asia/Kuala_Lumpur",
                      })}
                    </time>
                  </span>
                )}
              <span aria-hidden="true">·</span>
              <span>
                {Math.max(
                  1,
                  Math.ceil((a.body_md ?? "").trim().split(/\s+/).filter(Boolean).length / 200),
                )}{" "}
                min read
              </span>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              {a.editorial_assistance && <span>Prepared with AI editorial assistance.</span>}
              <Link to="/contact" className="underline underline-offset-4">
                Suggest a correction
              </Link>
            </div>
          </header>
          {a.hero_url &&
            entitySocialImage(a.hero_url) !== "https://ilwirsports.app/og-default.jpg" && (
              <img
                src={entitySocialImage(a.hero_url)}
                alt={a.hero_source?.alt || a.title}
                className="mx-auto mt-8 max-h-[28rem] w-full rounded-2xl border border-gold/15 object-contain"
                loading="eager"
                decoding="async"
              />
            )}
          <ReadingProgress />
          {a.product_link && <ArticleProductBridge product={a.product_link} articleSlug={a.slug} />}
          <div
            className="ilwir-reading-content mx-auto mt-12"
            dangerouslySetInnerHTML={{
              __html: renderMd(withoutRepeatedArticleTitle(a.body_md ?? "", a.title), {
                documentHasTitleH1: true,
              }),
            }}
          />
          {a.product_link && (
            <ArticleProductBridge product={a.product_link} articleSlug={a.slug} compact />
          )}
          {visibleFaqs.length > 0 && (
            <section aria-label="Frequently asked questions" className="mx-auto mt-14 max-w-[66ch]">
              <p className="text-[11px] font-bold uppercase tracking-[0.20em] text-gold">
                Helpful details
              </p>
              <h2 className="mt-2 font-display text-2xl font-bold leading-snug text-pearl sm:text-3xl">
                Frequently asked questions
              </h2>
              <dl className="mt-6 space-y-4">
                {visibleFaqs.map((faq) => (
                  <div
                    key={faq.question}
                    className="rounded-2xl border border-border/60 bg-card/60 px-5 py-5 sm:px-6"
                  >
                    <dt className="font-display text-base font-semibold leading-6 text-pearl">
                      {faq.question}
                    </dt>
                    <dd className="mt-3 text-sm leading-7 text-mist sm:text-base">{faq.answer}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          {a.id && <ArticleSocialBlock articleId={a.id} />}
          {a.session_id && (
            <SessionReviewsSection
              sessionId={a.session_id}
              sessionSlug={a.session_slug ?? null}
              sessionEnded={a.session_ended === true}
            />
          )}
          {sport && (
            <div className="mt-10 rounded-xl border border-border bg-card/40 p-4 text-sm">
              More on{" "}
              <Link to="/sports/$sport" params={{ sport: sport.slug }} className="underline">
                {sport.name}
              </Link>
              {a.city && (
                <>
                  {" "}
                  ·{" "}
                  <Link
                    to="/sports/$sport/$city"
                    params={{ sport: sport.slug, city: a.city }}
                    className="underline"
                  >
                    {a.city}
                  </Link>
                </>
              )}
              {a.country_code && (
                <>
                  {" "}
                  ·{" "}
                  <Link
                    to="/country/$code"
                    params={{ code: a.country_code.toLowerCase() }}
                    className="underline"
                  >
                    {a.country_code}
                  </Link>
                </>
              )}
            </div>
          )}
          {a.related && a.related.length > 0 && (
            <section className="mt-10">
              <h2 className="font-display text-xl font-semibold">Related reads</h2>
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {a.related.map((r) => (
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
            </section>
          )}
          {/* The editorial policy is part of the reading experience: a reader who
          finished a long guide should be able to see how it was made. AD T102
          owns the founder page; this is the blog-side half. */}
          <p className="mt-8 border-t border-border/60 pt-4 text-sm text-muted-foreground">
            How we write these:{" "}
            <Link to="/editorial-policy" className="text-emerald-glow underline underline-offset-4">
              Editorial policy
            </Link>
            .
          </p>
          <DiscoveryRails rails={a.rails} />
        </article>
      </div>
    </EntityTemplateLayout>
  );
}

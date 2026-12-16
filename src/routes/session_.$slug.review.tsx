import { createFileRoute, Link, notFound, useRouter } from "@tanstack/react-router";
import { Compass } from "lucide-react";
import { previewSessionBySlug } from "@/lib/slug.functions";
import { withDeadline, SSR_LOADER_DEADLINE_MS } from "@/lib/ssr-deadline";
import { SessionReviewRouteComponent } from "./sessions_.$sessionId.review";
import { getRecapPublicData } from "@/lib/session-reviews.functions";
import { getPublicArticle } from "@/lib/admin-articles.functions";
import { publicSessionArticleSlug } from "@/lib/session-review/public-article";
import { publicReviewArticleAdSlot, isEligiblePublicReviewPublisherArticle } from "@/lib/article-review-ads";
import { resolvePublicAdSettings } from "@/lib/ad-provider";
import { getPlayPageConfig, getPublicAdProviderSettings } from "@/lib/play-page.functions";

export const Route = createFileRoute("/session_/$slug/review")({
  loader: async ({ params }) => {
    let preview: Awaited<ReturnType<typeof previewSessionBySlug>> | null = null;
    try {
      preview = await withDeadline(
        previewSessionBySlug({ data: { slug: params.slug } }),
        SSR_LOADER_DEADLINE_MS,
        null,
        "session.$slug review preview",
      );
    } catch {
      // A temporary lookup failure should show a retry state, not a false 404.
      return { sessionId: null, title: "Session", recap: null, article: null, storySlug: null, adSlotId: null };
    }
    if (!preview) return { sessionId: null, title: "Session", recap: null, article: null, storySlug: null, adSlotId: null };
    if (!preview.found) throw notFound();
    // A review page must not exist before the match has finished. Rendering
    // "Session finished" plus a generated article for a future session makes a
    // public, indexable page that states something untrue, and it is exactly
    // the thin auto-generated content an ad review rejects. The review window
    // already refuses submissions early; the page and its article now wait too.
    const endMs = preview.endAt ? Date.parse(preview.endAt) : Number.NaN;
    const hasFinished = Number.isFinite(endMs) && Date.now() >= endMs;
    if (!hasFinished) {
      return {
        sessionId: preview.id,
        title: preview.title,
        recap: null,
        article: null,
        storySlug: null,
        adSlotId: null,
      };
    }
    // The public, shareable slug route must SSR the same full article as the
    // internal UUID route. Loading it only in a client query leaves search
    // crawlers and non-JS readers with an empty matchday journal shell.
    const recap = await withDeadline(
      getRecapPublicData({ data: { session_id: preview.id } }).catch(() => null),
      SSR_LOADER_DEADLINE_MS, null, "slug review public recap",
    );
    const storySlug = publicSessionArticleSlug(recap?.story?.article_url);
    const article = storySlug ? await withDeadline(
      getPublicArticle({ data: { slug: storySlug } }).catch(() => null),
      SSR_LOADER_DEADLINE_MS, null, "slug review full published article",
    ) : null;
    const eligibleArticle = isEligiblePublicReviewPublisherArticle({
      article, story: recap?.story,
    });
    const config = eligibleArticle && article && !article.is_session_article_noindex
      ? await withDeadline(getPlayPageConfig().catch(() => ({})), SSR_LOADER_DEADLINE_MS, {}, "review public ad config")
      : {};
    const adSlotId = publicReviewArticleAdSlot({ article, story: recap?.story, config });
    // R262: the public premium-slug review must receive the same independent
    // banner settings as the UUID route. Article/noindex status is still
    // enforced separately for AdSense, not Monetag display-link inventory.
    const publicAdSettings = await withDeadline(
      getPublicAdProviderSettings().catch(() => null),
      SSR_LOADER_DEADLINE_MS,
      null,
      "slug review banner provider settings",
    );
    return { sessionId: preview.id, title: preview.title, recap, article, storySlug, adSlotId, publicAdSettings };
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: `Review · ${loaderData?.title ?? "Session"} — ILWIR SPORTS` },
      { name: "description", content: "Share feedback on this ILWIR SPORTS session. Verified attendance and review rewards remain separate." },
      { property: "og:title", content: `Review · ${loaderData?.title ?? "Session"} — ILWIR SPORTS` },
      { property: "og:description", content: "Honest session feedback, public stories and verified recaps." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      // The blog article is canonical; keep duplicate review/form URL out of
      // the index while allowing search crawlers to follow the published link.
      { name: "robots", content: "noindex,follow" },
    ],
    links: loaderData?.storySlug
      ? [{ rel: "canonical", href: `https://ilwirsports.app/blog/${loaderData.storySlug}` }]
      : [],
  }),
  notFoundComponent: SessionSlugReviewNotFound,
  component: SessionSlugReviewPage,
});

function SessionSlugReviewPage() {
  const { sessionId, recap, article, adSlotId, publicAdSettings } = Route.useLoaderData();
  const router = useRouter();
  if (!sessionId) {
    return (
      <div className="grid min-h-dvh place-items-center bg-background px-6 text-center">
        <div role="alert" className="max-w-sm space-y-4">
          <p className="text-sm text-mist">
            We couldn&apos;t load this session. Check your connection and try again.
          </p>
          <button
            type="button"
            className="min-h-11 rounded-xl border border-border px-4 text-sm font-semibold text-pearl"
            onClick={() => void router.invalidate()}
          >
            Try again
          </button>
        </div>
      </div>
    );
  }
  return <SessionSlugReviewContent sessionId={sessionId} initialRecap={recap} initialArticle={article}
    initialAdSlotId={adSlotId} initialPublicAdSettings={publicAdSettings ?? null} />;
}

export function SessionSlugReviewContent({
  sessionId, initialRecap, initialArticle, initialAdSlotId, initialPublicAdSettings,
}: {
  sessionId: string;
  initialRecap?: Awaited<ReturnType<typeof getRecapPublicData>> | null;
  initialArticle?: Awaited<ReturnType<typeof getPublicArticle>> | null;
  initialAdSlotId?: string | null;
  initialPublicAdSettings?: ReturnType<typeof resolvePublicAdSettings> | null;
}) {
  return <SessionReviewRouteComponent sessionId={sessionId}
    initialRecap={initialRecap} initialArticle={initialArticle} initialAdSlotId={initialAdSlotId}
    initialPublicAdSettings={initialPublicAdSettings} />;
}

export function SessionSlugReviewNotFound() {
  return (
    <div className="grid min-h-dvh place-items-center bg-background px-6 text-center">
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
          ILWIR SPORTS
        </p>
        <h1 className="mt-3 font-display text-3xl font-bold text-pearl">
          This session no longer exists
        </h1>
        <p className="mt-2 text-sm text-mist">
          The link may have been retired or the session cancelled.
        </p>
        <Link
          to="/sessions/map"
          className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow px-6 py-3 font-display text-xs font-bold uppercase tracking-[0.2em] text-background"
        >
          <Compass className="h-4 w-4" />
          Find a session
        </Link>
      </div>
    </div>
  );
}

import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArticleComments } from "@/components/articles/ArticleSocial";
import { getArticleSocial } from "@/lib/article-social.functions";

/**
 * T145 — the comments fragment for an article.
 *
 * This route exists so a comment thread can be loaded on its own, for a
 * partial refresh or an embed. It is therefore **noindex**: a fragment is a
 * view of the article it belongs to, and if it were indexable it would compete
 * with the article for the same query. The article is what should win.
 */
export const Route = createFileRoute("/blog/$slug/comments")({
  loader: async ({ params }) => {
    // The slug alone is not enough to read the comments — the comments hang
    // off the article's id, not its slug.
    return { slug: params.slug };
  },
  head: () => ({
    meta: [
      { title: "Comments — ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: ArticleCommentsFragment,
});

function ArticleCommentsFragment() {
  const { slug } = Route.useLoaderData();
  const socialFn = useServerFn(getArticleSocial);

  const { data } = useQuery({
    queryKey: ["article-comments", slug],
    queryFn: () => socialFn({ data: { article_id: slug } }) as Promise<any>,
  });

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <ArticleComments
        articleId={slug}
        comments={data?.comments ?? []}
        onSubmit={async () => {}}
        signedIn={false}
      />
    </div>
  );
}

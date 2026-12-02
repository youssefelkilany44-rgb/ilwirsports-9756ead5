// Dedicated per-product reviews page — public, crawlable, honest-only.
// Emits AggregateRating + Review JSON-LD for SEO stars in search results
// (only when there are REAL reviews; never fabricate a rating).
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { Star, ImageIcon, BadgeCheck, ArrowLeft } from "lucide-react";
import { getProduct } from "@/lib/store.functions";
import { useProductReviewsRealtime } from "@/hooks/use-product-reviews-realtime";

// Cache reviews for 60s per product slug so filter toggles are instant on
// mobile — no refetch, no layout jump. Loader primes the cache; component
// subscribes via useSuspenseQuery.
const productReviewsQuery = (slug: string) =>
  queryOptions({
    queryKey: ["product-reviews", slug],
    queryFn: () => getProduct({ data: { slug } }),
    staleTime: 60_000,
    gcTime: 5 * 60_000,
  });

export const Route = createFileRoute("/_tabs/product/$slug/reviews")({
  loader: ({ params, context }) =>
    (context as any).queryClient.ensureQueryData(productReviewsQuery(params.slug)),
  head: ({ params, loaderData }) => {
    const url = `https://ilwirsports.app/product/${params.slug}/reviews`;
    const product: any = (loaderData as any)?.product;
    const reviews: any[] = (loaderData as any)?.reviews ?? [];

    const title = product
      ? `${product.title} reviews — ILWIR players speak`
      : "Product reviews — ILWIR";

    const count = reviews.length;
    const avg =
      count > 0
        ? Math.round((reviews.reduce((a, r) => a + (Number(r.rating) || 0), 0) / count) * 10) / 10
        : null;

    const description = product
      ? count > 0
        ? `${avg?.toFixed(1)} out of 5 from ${count} verified ILWIR player review${count === 1 ? "" : "s"} of ${product.title}. Photos and honest feedback from real matches.`
        : `Be the first to review ${product.title}. Real ILWIR player reviews only — no paid endorsements.`
      : "Player reviews from the ILWIR store.";

    const scripts: Array<{ type: string; children: string }> = [];
    if (product && count > 0 && avg != null) {
      const productUrl = `https://ilwirsports.app/product/${params.slug}`;
      const graph = {
        "@context": "https://schema.org",
        "@graph": [
          {
            "@type": "Product",
            "@id": `${productUrl}#product`,
            name: product.title,
            url: productUrl,
            sku: product.slug,
            brand: { "@type": "Brand", name: "ILWIR" },
            aggregateRating: {
              "@type": "AggregateRating",
              ratingValue: avg.toFixed(1),
              reviewCount: count,
              bestRating: "5",
              worstRating: "1",
            },
            review: reviews.slice(0, 20).map((r) => ({
              "@type": "Review",
              reviewRating: {
                "@type": "Rating",
                ratingValue: String(r.rating),
                bestRating: "5",
                worstRating: "1",
              },
              author: {
                "@type": "Person",
                name: r.profiles?.display_name ?? "ILWIR player",
              },
              datePublished: r.created_at,
              ...(r.body ? { reviewBody: String(r.body) } : {}),
            })),
          },
          {
            "@type": "BreadcrumbList",
            "@id": `${url}#crumbs`,
            itemListElement: [
              {
                "@type": "ListItem",
                position: 1,
                name: "Store",
                item: "https://ilwirsports.app/store",
              },
              { "@type": "ListItem", position: 2, name: product.title, item: productUrl },
              { "@type": "ListItem", position: 3, name: "Reviews", item: url },
            ],
          },
        ],
      };
      scripts.push({ type: "application/ld+json", children: JSON.stringify(graph) });
    }

    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:url", content: url },
        { property: "og:type", content: "article" },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "robots", content: "index,follow" },
      ],
      links: [{ rel: "canonical", href: url }],
      scripts,
    };
  },
  component: ReviewsPage,
  errorComponent: ({ error: rawError }) => { const error = rawError instanceof Error ? rawError : new Error(String(rawError)); return (
    <div className="mx-auto max-w-2xl p-8 text-pearl">
      <p className="text-mist">Couldn't load reviews: {error.message}</p>
    </div>
  ); },
  notFoundComponent: () => (
    <div className="mx-auto max-w-2xl p-8 text-pearl">Product not found.</div>
  ),
});

type Filter = "recent" | "highest" | "photos";

function ReviewsPage() {
  const { slug } = Route.useParams();
  const { data } = useSuspenseQuery(productReviewsQuery(slug));
  const product = data?.product;
  const reviews: any[] = data?.reviews ?? [];
  const [filter, setFilter] = useState<Filter>("recent");
  useProductReviewsRealtime(product?.id, slug);

  const count = reviews.length;
  const avg = count > 0 ? reviews.reduce((a, r) => a + (Number(r.rating) || 0), 0) / count : 0;
  const distribution = useMemo(() => {
    const d = [0, 0, 0, 0, 0];
    for (const r of reviews) {
      const n = Math.max(1, Math.min(5, Math.round(Number(r.rating) || 0)));
      d[n - 1] += 1;
    }
    return d;
  }, [reviews]);

  const filtered = useMemo(() => {
    const arr = [...reviews];
    if (filter === "recent") {
      arr.sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at));
    } else if (filter === "highest") {
      arr.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    } else if (filter === "photos") {
      return arr.filter((r) => !!r.photo_url);
    }
    return arr;
  }, [reviews, filter]);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 text-pearl">
      <Link
        to={"/product/$slug" as any}
        params={{ slug } as any}
        className="inline-flex items-center gap-1 text-xs text-mist hover:text-amber-300"
      >
        <ArrowLeft className="h-3 w-3" /> Back to {product?.title ?? "product"}
      </Link>

      <h1 className="mt-4 font-display text-2xl font-bold md:text-4xl">
        {product?.title ? `${product.title} — Reviews` : "Player Reviews"}
      </h1>

      {count === 0 ? (
        <div className="mt-8 rounded-2xl border border-border bg-card/60 p-8 text-center">
          <Star className="mx-auto h-6 w-6 text-amber-300" />
          <p className="mt-3 font-display text-lg">Be the first to represent.</p>
          <p className="mt-1 text-sm text-mist">
            After your first ILWIR order, you can leave a verified review here.
          </p>
        </div>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <Star
                  key={n}
                  className={`h-5 w-5 ${
                    n <= Math.round(avg) ? "fill-amber-300 text-amber-300" : "text-mist"
                  }`}
                />
              ))}
              <span className="font-mono text-lg font-semibold text-amber-200">
                {avg.toFixed(1)}
              </span>
              <span className="text-sm text-mist">
                from {count} verified review{count === 1 ? "" : "s"}
              </span>
            </div>
          </div>

          <div className="mt-4 space-y-1 text-xs">
            {[5, 4, 3, 2, 1].map((n) => {
              const c = distribution[n - 1];
              const pct = count > 0 ? Math.round((c / count) * 100) : 0;
              return (
                <div key={n} className="flex items-center gap-2">
                  <span className="w-6 text-mist">{n}★</span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-card">
                    <div className="h-full bg-amber-400" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="w-10 text-right text-mist">{c}</span>
                </div>
              );
            })}
          </div>

          <div className="mt-6 flex flex-wrap gap-2">
            {(
              [
                ["recent", "Most recent"],
                ["highest", "Highest rated"],
                ["photos", "With photos"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setFilter(k)}
                className={`rounded-full px-3 py-1 text-xs uppercase tracking-[0.18em] transition ${
                  filter === k
                    ? "bg-amber-400 text-onyx"
                    : "border border-border text-mist hover:text-pearl"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {filtered.length === 0 ? (
            <div className="mt-8 space-y-2">
              <p className="text-sm text-mist">No reviews match this filter yet.</p>
              <button
                type="button"
                onClick={() => setFilter("recent")}
                className="rounded-full border border-border px-4 py-1.5 text-xs text-pearl hover:text-emerald-glow"
              >
                Show all reviews
              </button>
            </div>
          ) : (
            <ul className="mt-6 space-y-4">
              {filtered.map((r: any) => (
                <li key={r.id} className="rounded-2xl border border-border bg-card/60 p-4">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-amber-300">{"★".repeat(Math.round(r.rating || 0))}</span>
                    <span className="text-mist">{r.profiles?.display_name ?? "ILWIR player"}</span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300 ring-1 ring-emerald-500/30">
                      <BadgeCheck className="h-2.5 w-2.5" /> Verified ILWIR player
                    </span>
                    <span className="ml-auto text-[10px] text-mist">
                      {new Date(r.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  {r.body && (
                    <p className="mt-2 whitespace-pre-wrap text-sm text-pearl">{r.body}</p>
                  )}
                  {r.photo_url && (
                    <div className="mt-3 flex items-center gap-2">
                      <img
                        src={r.photo_url}
                        alt="Player photo"
                        loading="lazy"
                        decoding="async"
                        className="h-40 w-40 rounded-xl object-cover ring-1 ring-border"
                      />
                      <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-[0.18em] text-mist">
                        <ImageIcon className="h-3 w-3" /> Photo review
                      </span>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

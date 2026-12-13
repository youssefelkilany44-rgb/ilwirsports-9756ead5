import { createFileRoute, type SearchSchemaInput } from "@tanstack/react-router";
import { QueryErrorBoundary } from "@/components/QueryErrorBoundary";
import { CartBoundaryFallback } from "@/components/store/CartBoundaryFallback";
import { LesProductDetail } from "@/components/les/LesProductDetail";
import { APP_ORIGIN } from "@/lib/routes";

export const Route = createFileRoute("/littleegyptshop/product/$slug")({
  validateSearch: (search: SearchSchemaInput & { preview?: unknown }) => ({
    preview: search.preview === "1" || search.preview === "true" || search.preview === true || search.preview === 1,
  }),
  head: ({ params }) => ({
    meta: [
      { title: `${params.slug} — Little Egypt Shop` },
      { property: "og:title", content: `${params.slug} — Little Egypt Shop` },
      { property: "og:type", content: "website" },
      { property: "og:url", content: `${APP_ORIGIN}/littleegyptshop/product/${params.slug}` },
      { property: "og:image", content: `${APP_ORIGIN}/les/og-default.jpg` },
      { property: "og:site_name", content: "Little Egypt Shop" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LesProductRoute,
});

function LesProductRoute() {
  const { slug } = Route.useParams();
  const { preview } = Route.useSearch();
  return (
    <QueryErrorBoundary fallback={(reset, error) => <CartBoundaryFallback reset={reset} error={error} />}>
      <LesProductDetail slug={slug} preview={preview} />
    </QueryErrorBoundary>
  );
}

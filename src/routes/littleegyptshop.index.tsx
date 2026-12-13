import { createFileRoute, type SearchSchemaInput } from "@tanstack/react-router";
import { QueryErrorBoundary } from "@/components/QueryErrorBoundary";
import { CartBoundaryFallback } from "@/components/store/CartBoundaryFallback";
import { LesStorefront } from "@/components/les/LesStorefront";
import { APP_ORIGIN } from "@/lib/routes";

export const Route = createFileRoute("/littleegyptshop/")({
  validateSearch: (search: SearchSchemaInput & { preview?: unknown }) => ({
    preview: search.preview === "1" || search.preview === "true" || search.preview === true || search.preview === 1,
  }),
  head: () => ({
    links: [
      { rel: "preload", as: "image", href: "/les/wide-logo.webp" },
      { rel: "preload", as: "font", href: "/les/fonts/cormorant-garamond-600-latin.woff2", type: "font/woff2", crossOrigin: "anonymous" },
    ],
    meta: [
      { title: "Little Egypt Shop — Islamic Wall Art in Nilai 3" },
      { name: "description", content: "A touch of luxury for your home: beautiful Islamic wall art. Send us a photo of your wall on WhatsApp and we help you choose." },
      { property: "og:title", content: "Little Egypt Shop — Islamic Wall Art" },
      { property: "og:description", content: "A touch of luxury for your home. Gold, rose gold and silver Islamic wall art in Nilai 3. WhatsApp us for prices and options." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: `${APP_ORIGIN}/littleegyptshop` },
      { property: "og:image", content: `${APP_ORIGIN}/les/og-default.jpg` },
      { property: "og:site_name", content: "Little Egypt Shop" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: `${APP_ORIGIN}/les/og-default.jpg` },
    ],
  }),
  component: LesStorefrontRoute,
});

function LesStorefrontRoute() {
  const { preview } = Route.useSearch();
  return (
    <QueryErrorBoundary fallback={(reset, error) => <CartBoundaryFallback reset={reset} error={error} />}>
      <LesStorefront preview={preview} />
    </QueryErrorBoundary>
  );
}

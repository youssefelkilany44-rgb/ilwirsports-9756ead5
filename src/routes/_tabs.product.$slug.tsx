import { createFileRoute } from "@tanstack/react-router";
import { FeatureGate } from "@/components/feature/FeatureGate";
import { ProductDetail } from "@/components/store/ProductDetail";

export const Route = createFileRoute("/_tabs/product/$slug")({
  head: ({ params }) => ({
    meta: [
      { title: `${params.slug} — ILWIR Store` },
      { name: "description", content: "Shop premium ILWIR sports gear — curated by players, hosts, and clubs." },
      { property: "og:title", content: `${params.slug} — ILWIR Store` },
      { property: "og:description", content: "Premium ILWIR sports gear — chosen by the community." },
    ],
  }),
  component: ProductRoute,
});

function ProductRoute() {
  const { slug } = Route.useParams();
  return (
    <FeatureGate feature="store">
      <ProductDetail slug={slug} source="live" mode="real" />
    </FeatureGate>
  );
}

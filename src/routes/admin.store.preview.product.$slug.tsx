import { createFileRoute } from "@tanstack/react-router";
import { ProductDetail } from "@/components/store/ProductDetail";

export const Route = createFileRoute("/admin/store/preview/product/$slug")({
  component: PreviewProductPage,
});

function PreviewProductPage() {
  const { slug } = Route.useParams();
  // Same component the public /product/$slug renders. Only source + mode differ.
  return <ProductDetail slug={slug} source="preview" mode="sandbox" />;
}

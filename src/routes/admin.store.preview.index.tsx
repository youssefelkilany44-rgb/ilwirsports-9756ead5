import { createFileRoute } from "@tanstack/react-router";
import { Storefront } from "@/components/store/Storefront";

export const Route = createFileRoute("/admin/store/preview/")({ component: PreviewIndex });

function PreviewIndex() {
  // Renders the SAME shared <Storefront> the public store renders.
  // source="preview" reads draft data via store-preview.functions (honors pinned version).
  // mode="sandbox" routes add-to-cart through preview_carts.
  return <Storefront source="preview" mode="sandbox" />;
}

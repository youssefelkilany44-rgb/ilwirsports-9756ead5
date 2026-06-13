import { createFileRoute } from "@tanstack/react-router";
import { Cart } from "@/components/store/Cart";

export const Route = createFileRoute("/admin/store/preview/cart")({
  component: () => <Cart source="preview" mode="sandbox" />,
});

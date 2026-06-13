import { createFileRoute } from "@tanstack/react-router";
import { Checkout } from "@/components/store/Checkout";

export const Route = createFileRoute("/admin/store/preview/checkout")({
  component: CheckoutPage,
});

function CheckoutPage() {
  return <Checkout source="preview" mode="sandbox" />;
}

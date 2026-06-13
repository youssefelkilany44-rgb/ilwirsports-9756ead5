import { createFileRoute } from "@tanstack/react-router";
import { Checkout } from "@/components/store/Checkout";

export const Route = createFileRoute("/checkout")({
  head: () => ({ meta: [{ title: "Checkout — ILWIR" }] }),
  component: CheckoutPage,
});

function CheckoutPage() {
  return <Checkout source="live" mode="real" />;
}

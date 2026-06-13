import { createFileRoute } from "@tanstack/react-router";
import { Cart } from "@/components/store/Cart";

export const Route = createFileRoute("/cart")({
  head: () => ({ meta: [{ title: "Cart — ILWIR" }] }),
  component: () => <Cart source="live" mode="real" />,
});

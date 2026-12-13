import { createFileRoute } from "@tanstack/react-router";
import { QueryErrorBoundary } from "@/components/QueryErrorBoundary";
import { CartBoundaryFallback } from "@/components/store/CartBoundaryFallback";
import { LesCart } from "@/components/les/LesCart";

export const Route = createFileRoute("/littleegyptshop/cart")({
  head: () => ({ meta: [{ title: "Cart — Little Egypt Shop" }] }),
  component: LesCartRoute,
});

function LesCartRoute() {
  return (
    <QueryErrorBoundary fallback={(reset, error) => <CartBoundaryFallback reset={reset} error={error} />}>
      <LesCart />
    </QueryErrorBoundary>
  );
}

import { createFileRoute } from "@tanstack/react-router";
import { Cart } from "@/components/store/Cart";
import { QueryErrorBoundary } from "@/components/QueryErrorBoundary";
import { CartBoundaryFallback } from "@/components/store/CartBoundaryFallback";

export const Route = createFileRoute("/cart")({
  head: () => ({ meta: [{ title: "Cart — ILWIR" }] }),
  component: CartRoute,
});

function CartRoute() {
  // A cart render crash must degrade to a recoverable in-page fallback (with a
  // "clear bag" escape), never the global white screen. The boundary also
  // reports the stack, so the exact throw is captured.
  return (
    <QueryErrorBoundary fallback={(reset, error) => <CartBoundaryFallback reset={reset} error={error} />}>
      <Cart source="live" mode="real" />
    </QueryErrorBoundary>
  );
}

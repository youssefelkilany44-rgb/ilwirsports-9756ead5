import { createFileRoute } from "@tanstack/react-router";
import { QueryErrorBoundary } from "@/components/QueryErrorBoundary";
import { CartBoundaryFallback } from "@/components/store/CartBoundaryFallback";
import { LesOrders } from "@/components/les/LesOrders";

export const Route = createFileRoute("/littleegyptshop/orders")({
  validateSearch: (search: Record<string, unknown>) => ({
    order_id: typeof search.order_id === "string" ? search.order_id : undefined,
    token: typeof search.token === "string" ? search.token : undefined,
  }),
  head: () => ({ meta: [{ title: "My Orders — Little Egypt Shop" }] }),
  component: LesOrdersRoute,
});

function LesOrdersRoute() {
  const { order_id, token } = Route.useSearch();
  return (
    <QueryErrorBoundary fallback={(reset, error) => <CartBoundaryFallback reset={reset} error={error} />}>
      <LesOrders orderId={order_id} token={token} />
    </QueryErrorBoundary>
  );
}

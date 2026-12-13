import { createFileRoute, type SearchSchemaInput } from "@tanstack/react-router";
import { QueryErrorBoundary } from "@/components/QueryErrorBoundary";
import { LesOrders } from "@/components/les/LesOrders";

export const Route = createFileRoute("/littleegyptshop/orders")({
  validateSearch: (search: SearchSchemaInput & { order_id?: unknown; token?: unknown; status?: unknown }) => ({
    order_id: typeof search.order_id === "string" ? search.order_id : undefined,
    token: typeof search.token === "string" ? search.token : undefined,
    status: typeof search.status === "string" ? search.status : undefined,
  }),
  head: () => ({ meta: [{ title: "My Orders — Little Egypt Shop" }] }),
  component: LesOrdersRoute,
});

function LesOrdersRoute() {
  const { order_id, token, status } = Route.useSearch();
  return (
    <QueryErrorBoundary
      fallback={(reset) => (
        <div className="les">
          <section className="les-orders" id="les-main" role="alert">
            <h1>We could not load your orders</h1>
            <p className="les-error">Something went wrong on our side. Your orders are safe. Please try again.</p>
            <button type="button" className="les-addcart" onClick={reset}>Try again</button>
          </section>
        </div>
      )}
    >
      <LesOrders orderId={order_id} token={token} status={status} />
    </QueryErrorBoundary>
  );
}

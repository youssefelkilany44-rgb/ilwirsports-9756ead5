import { createFileRoute, type SearchSchemaInput } from "@tanstack/react-router";
import { QueryErrorBoundary } from "@/components/QueryErrorBoundary";
import { CartBoundaryFallback } from "@/components/store/CartBoundaryFallback";
import { LesCheckout } from "@/components/les/LesCheckout";

export const Route = createFileRoute("/littleegyptshop/checkout")({
  validateSearch: (search: SearchSchemaInput & { rail?: unknown }) => ({
    rail: typeof search.rail === "string" ? search.rail : undefined,
  }),
  head: () => ({ meta: [{ title: "Checkout — Little Egypt Shop" }] }),
  component: LesCheckoutRoute,
});

function LesCheckoutRoute() {
  const { rail } = Route.useSearch();
  return (
    <QueryErrorBoundary fallback={(reset, error) => <CartBoundaryFallback reset={reset} error={error} />}>
      <LesCheckout rail={rail} />
    </QueryErrorBoundary>
  );
}

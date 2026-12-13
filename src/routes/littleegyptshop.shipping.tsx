import { createFileRoute } from "@tanstack/react-router";
import { QueryErrorBoundary } from "@/components/QueryErrorBoundary";
import { CartBoundaryFallback } from "@/components/store/CartBoundaryFallback";
import { LesShipping } from "@/components/les/LesShipping";
import { APP_ORIGIN } from "@/lib/routes";

export const Route = createFileRoute("/littleegyptshop/shipping")({
  head: () => ({
    meta: [
      { title: "Shipping & delivery — Little Egypt Shop" },
      { name: "description", content: "Delivery fees, self-pickup in Nilai 3, and how to track your Little Egypt Shop order." },
      { property: "og:title", content: "Shipping & delivery — Little Egypt Shop" },
      { property: "og:url", content: `${APP_ORIGIN}/littleegyptshop/shipping` },
    ],
  }),
  component: LesShippingRoute,
});

function LesShippingRoute() {
  return (
    <QueryErrorBoundary fallback={(reset, error) => <CartBoundaryFallback reset={reset} error={error} />}>
      <LesShipping />
    </QueryErrorBoundary>
  );
}

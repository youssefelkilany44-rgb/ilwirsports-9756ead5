import { createFileRoute, Outlet, useRouterState } from "@tanstack/react-router";
import { Checkout } from "@/components/store/Checkout";
import { CheckoutLoadingShell } from "@/components/store/CheckoutLoadingShell";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const Route = createFileRoute("/checkout")({
  validateSearch: (search: Record<string, unknown>) => ({
    order_id: typeof search.order_id === "string" && UUID_RE.test(search.order_id) ? search.order_id : undefined,
  }),
  head: () => ({ meta: [{ title: "Checkout — ILWIR" }] }),
  component: CheckoutPage,
  pendingComponent: CheckoutLoadingShell,
});

function CheckoutPage() {
  // `/checkout` renders the authenticated cart checkout, but it is ALSO the
  // layout parent of `/checkout/guest` and `/checkout/success`. Without an
  // <Outlet/> those children were shadowed by <Checkout/> — guests hitting
  // "Buy now" landed on an empty authed cart instead of the guest form, and
  // the HitPay return page never showed. Render the child on sub-paths.
  const { order_id } = Route.useSearch();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isExact = pathname === "/checkout" || pathname === "/checkout/";
  return isExact ? <Checkout source="live" mode="real" resumeOrderId={order_id} /> : <Outlet />;
}

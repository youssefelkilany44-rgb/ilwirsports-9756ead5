import { createFileRoute, Outlet, useRouterState } from "@tanstack/react-router";
import { Checkout } from "@/components/store/Checkout";
import { CheckoutLoadingShell } from "@/components/store/CheckoutLoadingShell";

export const Route = createFileRoute("/checkout")({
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
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isExact = pathname === "/checkout" || pathname === "/checkout/";
  return isExact ? <Checkout source="live" mode="real" /> : <Outlet />;
}

import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getPreviewCart } from "@/lib/store-preview.functions";
import { Eye, ShoppingBag, ArrowLeft } from "lucide-react";

export const Route = createFileRoute("/admin/store/preview")({ component: PreviewShell });

function PreviewShell() {
  const fetchCart = useServerFn(getPreviewCart);
  const { data } = useQuery({
    queryKey: ["preview-cart"],
    queryFn: () => fetchCart(),
    refetchOnWindowFocus: false,
  });
  const itemCount = (data?.items ?? []).reduce((s: number, it: any) => s + it.quantity, 0);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const showBack = pathname !== "/admin/store/preview";

  return (
    <div className="relative min-h-[calc(100dvh-7rem)] bg-[radial-gradient(60rem_40rem_at_50%_-10%,rgba(16,185,129,0.08),transparent_60%)]">
      {/* Sandbox banner */}
      <div className="sticky top-[6.75rem] z-10 border-b border-amber-500/30 bg-gradient-to-r from-amber-500/10 via-amber-400/15 to-amber-500/10 px-4 py-2 backdrop-blur-md md:px-10">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-2.5 py-1 font-display font-semibold uppercase tracking-[0.18em] text-amber-100 ring-1 ring-amber-300/40">
            <Eye className="h-3 w-3" /> Sandbox
          </span>
          <span className="text-amber-100/80">
            You are inside the staging store. Carts, orders, and payments are simulated and never charge real cards.
          </span>
          <Link
            to={"/admin/store/preview/cart" as any}
            className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3 py-1 text-emerald-100 ring-1 ring-emerald-400/30 hover:bg-emerald-500/30"
          >
            <ShoppingBag className="h-3.5 w-3.5" /> Preview cart
            {itemCount > 0 && (
              <span className="ml-1 rounded-full bg-emerald-400 px-1.5 text-[10px] font-bold text-emerald-950">
                {itemCount}
              </span>
            )}
          </Link>
        </div>
      </div>

      {showBack && (
        <div className="px-4 pt-4 md:px-10">
          <Link
            to={"/admin/store/preview" as any}
            className="inline-flex items-center gap-1.5 text-xs text-emerald-200/60 hover:text-emerald-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to storefront
          </Link>
        </div>
      )}

      <Outlet />
    </div>
  );
}

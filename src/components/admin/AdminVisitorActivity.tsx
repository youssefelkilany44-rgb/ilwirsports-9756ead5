import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw, Users, Eye, ShoppingCart, CreditCard, BadgeCheck } from "lucide-react";
import { getAdminVisitorActivity, type VisitorSummary } from "@/lib/admin-visitor-activity.functions";

const RANGES = [
  { hours: 1, label: "1h" },
  { hours: 6, label: "6h" },
  { hours: 24, label: "24h" },
  { hours: 72, label: "3d" },
] as const;

function timeLabel(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString("en-MY", { hour12: true, day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

function kindLabel(kind: VisitorSummary["recent"][number]["kind"]): string {
  switch (kind) {
    case "page_view": return "Page";
    case "store_view": return "Store";
    case "product_view": return "Product";
    case "cart_add": return "Cart add";
    case "checkout_start": return "Checkout";
    case "purchase": return "Purchase";
  }
}

export function AdminVisitorActivity() {
  const getActivity = useServerFn(getAdminVisitorActivity);
  const [hours, setHours] = useState<number>(24);
  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["admin-visitor-activity", hours],
    queryFn: () => getActivity({ data: { hours } }),
    refetchInterval: 30_000,
  });

  return (
    <section className="space-y-4" aria-label="Visitor activity">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-foreground">Visitor activity (live)</h2>
          <p className="text-sm text-muted-foreground">
            Per-visitor funnel from browser events: page views, product views, cart adds, checkout starts.
            Purchases counted from the verified server webhook. Refreshes every 30s.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {RANGES.map((r) => (
            <button
              key={r.hours}
              type="button"
              onClick={() => setHours(r.hours)}
              className={`min-h-11 rounded-lg border px-3 text-sm ${
                hours === r.hours
                  ? "border-primary bg-primary/10 font-semibold text-foreground"
                  : "border-border text-muted-foreground"
              }`}
            >
              {r.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => void refetch()}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border px-3 text-sm text-muted-foreground"
            aria-label="Refresh visitor activity"
          >
            <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      {error ? (
        <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-foreground">
          Visitor activity is temporarily unavailable.
        </div>
      ) : null}

      {data ? (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: "Visitors", value: data.totals.visitors, icon: Users },
              { label: "Page views", value: data.totals.pageViews, icon: Eye },
              { label: "Product views", value: data.totals.productViews, icon: Eye },
              { label: "Cart adds", value: data.totals.cartAdds, icon: ShoppingCart },
              { label: "Checkouts", value: data.totals.checkoutStarts, icon: CreditCard },
              { label: "Purchases", value: data.totals.purchases, icon: BadgeCheck },
            ].map((card) => (
              <div key={card.label} className="rounded-xl border border-border bg-card p-3">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <card.icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {card.label}
                </div>
                <div className="mt-1 font-display text-xl font-bold text-foreground">{card.value}</div>
              </div>
            ))}
          </div>

          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-muted-foreground">
                  <th className="px-3 py-2 font-medium">Visitor</th>
                  <th className="px-3 py-2 font-medium">Last seen</th>
                  <th className="px-3 py-2 font-medium">Pages</th>
                  <th className="px-3 py-2 font-medium">Products</th>
                  <th className="px-3 py-2 font-medium">Cart</th>
                  <th className="px-3 py-2 font-medium">Checkout</th>
                  <th className="px-3 py-2 font-medium">Purchases</th>
                  <th className="px-3 py-2 font-medium">Recent</th>
                </tr>
              </thead>
              <tbody>
                {data.visitors.map((v) => (
                  <tr key={v.key} className="border-b border-border/60 align-top">
                    <td className="px-3 py-2">
                      {v.signedIn ? (
                        <>
                          <div className="text-sm font-semibold text-foreground">
                            {v.displayName ?? v.username ?? "Signed-in member"}
                          </div>
                          <div className="text-xs">
                            <span className="rounded bg-primary/10 px-1.5 py-0.5 font-medium uppercase tracking-wide text-primary">
                              {v.tier ?? "free"}
                            </span>
                          </div>
                        </>
                      ) : (
                        <div className="text-sm font-semibold text-muted-foreground">Guest</div>
                      )}
                      <div className="font-mono text-xs text-muted-foreground" title={v.key}>
                        {v.key.slice(0, 12)}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">{timeLabel(v.lastSeen)}</td>
                    <td className="px-3 py-2">{v.pageViews}</td>
                    <td className="px-3 py-2">{v.productViews}</td>
                    <td className="px-3 py-2">{v.cartAdds}</td>
                    <td className="px-3 py-2">{v.checkoutStarts}</td>
                    <td className="px-3 py-2">{v.purchases}</td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">
                      <div className="mb-1 font-medium text-foreground">
                        {v.pageViews} pages · {v.productViews} products · {v.cartAdds} carts · {v.checkoutStarts} checkouts · {v.purchases} purchases
                      </div>
                      {v.recent.slice(0, 4).map((e, i) => (
                        <div key={i}>
                          {kindLabel(e.kind)}{e.detail ? `: ${e.detail.slice(0, 40)}` : ""}
                        </div>
                      ))}
                    </td>
                  </tr>
                ))}
                {!data.visitors.length && !isLoading ? (
                  <tr>
                    <td colSpan={8} className="px-3 py-6 text-center text-sm text-muted-foreground">
                      No visitor events in this window yet.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">
            Window: last {data.windowHours}h · updated {timeLabel(data.updatedAt)} · showing up to 200 visitors.
          </p>
        </>
      ) : isLoading ? (
        <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
          <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading visitor activity…
        </div>
      ) : null}
    </section>
  );
}

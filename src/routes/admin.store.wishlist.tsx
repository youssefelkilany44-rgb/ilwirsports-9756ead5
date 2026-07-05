import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getWishlistAlertStats } from "@/lib/wishlist-admin.functions";
import { Heart, Bell, Users, AlertTriangle } from "lucide-react";

export const Route = createFileRoute("/admin/store/wishlist")({
  head: () => ({ meta: [{ title: "Wishlist alerts · Admin" }] }),
  component: WishlistAdmin,
});

function WishlistAdmin() {
  const fn = useServerFn(getWishlistAlertStats);
  const { data, isPending, error } = useQuery({
    queryKey: ["admin-wishlist-stats"],
    queryFn: () => fn(),
    refetchInterval: 60_000,
  });

  if (isPending) return <div className="p-6 text-mist">Loading…</div>;
  if (error) return <div className="p-6 text-red-300">{(error as Error).message}</div>;
  const d = data as any;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 text-pearl">
      <h1 className="mb-6 font-display text-2xl font-semibold">Wishlist alerts</h1>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat icon={<Heart className="h-4 w-4" />} label="Total saves" value={d.totalSaves} />
        <Stat icon={<Users className="h-4 w-4" />} label="Guest emails" value={d.guestEmails} />
        <Stat icon={<Bell className="h-4 w-4" />} label="Alerts sent (30d)" value={
          d.alertsByType.back_in_stock + d.alertsByType.price_drop + d.alertsByType.low_stock
        } />
        <Stat icon={<AlertTriangle className="h-4 w-4" />} label="Send failures (30d)" value={d.alertsFailed} tone="warn" />
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-border bg-card/60 p-4">
          <h2 className="mb-3 text-sm font-semibold text-mist">Alerts by type (30d)</h2>
          <ul className="space-y-2 text-sm">
            <li>Back in stock: <b className="text-amber-300">{d.alertsByType.back_in_stock}</b></li>
            <li>Price drop: <b className="text-amber-300">{d.alertsByType.price_drop}</b></li>
            <li>Low stock: <b className="text-amber-300">{d.alertsByType.low_stock}</b></li>
          </ul>
        </div>
        <div className="rounded-xl border border-border bg-card/60 p-4">
          <h2 className="mb-3 text-sm font-semibold text-mist">Most saved products</h2>
          <ol className="space-y-1 text-sm">
            {d.topProducts.map((p: any) => (
              <li key={p.slug} className="flex justify-between gap-2">
                <span className="truncate">{p.title}</span>
                <b className="text-amber-300">{p.count}</b>
              </li>
            ))}
            {d.topProducts.length === 0 && <li className="text-mist">No saves yet.</li>}
          </ol>
        </div>
      </div>

      <div className="mt-6 rounded-xl border border-border bg-card/60 p-4">
        <h2 className="mb-3 text-sm font-semibold text-mist">Recent alert events</h2>
        <ul className="space-y-1 text-xs">
          {(d.recentEvents ?? []).map((e: any, i: number) => (
            <li key={i} className="flex gap-3">
              <span className="font-mono text-mist">{new Date(e.created_at).toLocaleString()}</span>
              <span className="text-amber-300">{e.kind}</span>
              <span className="text-mist">{e.processed_at ? "processed" : "pending"}</span>
            </li>
          ))}
          {(!d.recentEvents || d.recentEvents.length === 0) && (
            <li className="text-mist">No events yet — waiting on real stock/price changes.</li>
          )}
        </ul>
      </div>
    </div>
  );
}

function Stat({ icon, label, value, tone }: { icon: React.ReactNode; label: string; value: number; tone?: "warn" }) {
  return (
    <div className={`rounded-xl border border-border bg-card/60 p-4 ${tone === "warn" && value > 0 ? "border-red-400/40" : ""}`}>
      <div className="flex items-center gap-2 text-xs text-mist">
        {icon}
        {label}
      </div>
      <div className="mt-1 text-2xl font-semibold text-pearl">{value ?? 0}</div>
    </div>
  );
}

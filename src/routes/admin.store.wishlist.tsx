import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getWishlistAlertStats } from "@/lib/wishlist-admin.functions";
import { StoreAdminSurfaceState } from "@/components/admin/StoreAdminSurfaceState";
import { Heart, Bell, Users, AlertTriangle, Clock, CheckCircle2, XCircle } from "lucide-react";

export const Route = createFileRoute("/admin/store/wishlist")({
  head: () => ({ meta: [{ title: "Wishlist alerts · Admin" }] }),
  component: WishlistAdmin,
});

function WishlistAdmin() {
  const fn = useServerFn(getWishlistAlertStats);
  const { data, isPending, error, refetch, isFetching } = useQuery({
    queryKey: ["admin-wishlist-stats"],
    queryFn: () => fn(),
    refetchInterval: 60_000,
    throwOnError: false,
    retry: false,
    refetchOnWindowFocus: true,
    meta: { errorToastHandledLocally: true },
  });

  if (isPending) return <div className="p-6 text-mist">Loading…</div>;
  if (error) return (
    <div className="mx-auto max-w-5xl px-4 py-8 text-pearl">
      <h1 className="mb-6 font-display text-2xl font-semibold">Wishlist alerts</h1>
      <StoreAdminSurfaceState surfaceId="admin-store-wishlist" surfaceName="wishlist alerts"
        isLoading={false} error={error} onRetry={() => void refetch()} />
    </div>
  );
  const d = data as any;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 text-pearl">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="font-display text-2xl font-semibold">Wishlist alerts</h1>
        <button
          onClick={() => refetch()}
          className="rounded-full border border-border px-3 py-1 text-xs text-mist hover:text-pearl"
        >
          {isFetching ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat icon={<Heart className="h-4 w-4" />} label="Total saves" value={d.totalSaves} />
        <Stat icon={<Users className="h-4 w-4" />} label="Guest saves (unverified)" value={d.guestEmails} />
        <Stat
          icon={<Bell className="h-4 w-4" />}
          label="Provider accepted (30d)"
          value={
            d.alertsByType.back_in_stock + d.alertsByType.price_drop + d.alertsByType.low_stock
          }
        />
        <Stat
          icon={<AlertTriangle className="h-4 w-4" />}
          label="Failed / uncertain (30d)"
          value={d.alertsFailed+d.alertsAmbiguous}
          tone="warn"
        />
      </div>

      <div className="mt-4 space-y-2 rounded-xl border border-border p-4 text-sm text-mist"><p>Dispatcher: <b>{d.activation}</b> · confirmed item preferences: {d.confirmedItemPreferences}</p><p>Provider acceptance is not inbox delivery. {d.legacySentUnverified} legacy sent rows lack provider receipts. Unverified guest delivery is disabled.</p><div className="flex flex-wrap gap-2">{Object.entries(d.queueCounts??{}).map(([state,count])=><span key={state} className="rounded-md border border-border px-2 py-1 text-xs">{state}: {String(count)}</span>)}</div></div>
      {d.stuckEvents > 0 && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-sm text-amber-200">
          <Clock className="h-4 w-4" />
          {d.stuckEvents} event(s) unprocessed for &gt;5 min — the dispatcher may be retrying or
          stuck.
        </div>
      )}

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-border bg-card/60 p-4">
          <h2 className="mb-3 text-sm font-semibold text-mist">Alerts by type (30d)</h2>
          <ul className="space-y-2 text-sm">
            <li>
              Back in stock: <b className="text-amber-300">{d.alertsByType.back_in_stock}</b>
            </li>
            <li>
              Price drop: <b className="text-amber-300">{d.alertsByType.price_drop}</b>
            </li>
            <li>
              Low stock: <b className="text-amber-300">{d.alertsByType.low_stock}</b>
            </li>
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

      {/* Troubleshooting: recent alert events (queue) */}
      <div className="mt-6 rounded-xl border border-border bg-card/60 p-4">
        <h2 className="mb-3 text-sm font-semibold text-mist">Recent alert events (queue)</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-xs">
            <thead className="text-mist">
              <tr className="text-left">
                <th className="py-1 pr-3">Time</th>
                <th className="py-1 pr-3">Kind</th>
                <th className="py-1 pr-3">Change</th>
                <th className="py-1 pr-3">Event key</th>
                <th className="py-1 pr-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {(d.recentEvents ?? []).map((e: any) => {
                const ageMs = Date.now() - new Date(e.created_at).getTime();
                const stuck = !e.processed_at && ageMs > 5 * 60 * 1000;
                return (
                  <tr key={e.id} className="border-t border-border/50">
                    <td className="py-1 pr-3 font-mono text-mist">
                      {new Date(e.created_at).toLocaleString()}
                    </td>
                    <td className="py-1 pr-3 text-amber-300">{e.kind}</td>
                    <td className="py-1 pr-3 text-mist">
                      {e.old_value ?? "—"} → {e.new_value ?? "—"}
                    </td>
                    <td className="py-1 pr-3 font-mono text-mist truncate max-w-[220px]">
                      {e.event_key}
                    </td>
                    <td className="py-1 pr-3">
                      {e.delivery_state ? (
                        <span className="text-mist">{e.delivery_state} · accepted {e.delivery_accepted} · skipped {e.delivery_skipped} · uncertain {e.delivery_ambiguous}</span>
                      ) : e.processed_at ? (
                        <span className="inline-flex items-center gap-1 text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" /> processed
                        </span>
                      ) : stuck ? (
                        <span className="inline-flex items-center gap-1 text-amber-300">
                          <Clock className="h-3 w-3" /> retrying
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-mist">
                          <Clock className="h-3 w-3" /> pending
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {(!d.recentEvents || d.recentEvents.length === 0) && (
                <tr>
                  <td colSpan={5} className="py-3 text-mist">
                    No events yet — waiting on real stock/price changes.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-1 text-right text-[10px] text-mist/80 sm:hidden">Swipe sideways →</p>
      </div>

      {/* Troubleshooting: recent alert log (send attempts) */}
      <div className="mt-6 rounded-xl border border-border bg-card/60 p-4">
        <h2 className="mb-3 text-sm font-semibold text-mist">Recent send attempts</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-xs">
            <thead className="text-mist">
              <tr className="text-left">
                <th className="py-1 pr-3">Time</th>
                <th className="py-1 pr-3">Type</th>
                <th className="py-1 pr-3">Provider receipt</th>
                <th className="py-1 pr-3">Event key</th>
                <th className="py-1 pr-3">Status</th>
                <th className="py-1 pr-3">Error</th>
              </tr>
            </thead>
            <tbody>
              {(d.recentLogs ?? []).map((l: any) => (
                <tr key={l.id} className="border-t border-border/50 align-top">
                  <td className="py-1 pr-3 font-mono text-mist">
                    {l.sent_at ? new Date(l.sent_at).toLocaleString() : "—"}
                  </td>
                  <td className="py-1 pr-3 text-amber-300">{l.alert_type}</td>
                  <td className="py-1 pr-3 text-mist truncate max-w-[180px]">
                    {l.has_provider_receipt ? "Recorded" : "Unavailable"}
                  </td>
                  <td className="py-1 pr-3 font-mono text-mist truncate max-w-[200px]">
                    {l.event_key}
                  </td>
                  <td className="py-1 pr-3">
                    {l.status === "sent" ? (
                      <span className="inline-flex items-center gap-1 text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" /> {l.has_provider_receipt?"accepted":"legacy unverified"}
                      </span>
                    ) : l.status === "failed" ? (
                      <span className="inline-flex items-center gap-1 text-red-300">
                        <XCircle className="h-3 w-3" /> failed
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-mist">
                        <Clock className="h-3 w-3" /> {l.status}
                      </span>
                    )}
                  </td>
                  <td className="py-1 pr-3 text-red-300/80 max-w-[260px] whitespace-pre-wrap break-words">
                    {l.error ?? ""}
                  </td>
                </tr>
              ))}
              {(!d.recentLogs || d.recentLogs.length === 0) && (
                <tr>
                  <td colSpan={6} className="py-3 text-mist">
                    No send attempts logged yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-1 text-right text-[10px] text-mist/80 sm:hidden">Swipe sideways →</p>
        <p className="mt-3 text-xs text-mist">
          Only pre-start failures receive bounded retries. Uncertain provider outcomes require review and are never automatically resent.
        </p>
      </div>
    </div>
  );
}

function Stat({
  icon,
  label,
  value,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  tone?: "warn";
}) {
  return (
    <div
      className={`rounded-xl border border-border bg-card/60 p-4 ${
        tone === "warn" && value > 0 ? "border-red-400/40" : ""
      }`}
    >
      <div className="flex items-center gap-2 text-xs text-mist">
        {icon}
        {label}
      </div>
      <div className="mt-1 text-2xl font-semibold text-pearl">{value ?? 0}</div>
    </div>
  );
}

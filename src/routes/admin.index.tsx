import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getAdminAnalytics } from "@/lib/admin.functions";

export const Route = createFileRoute("/admin/")({
  component: AdminDashboard,
});

function fmt(n: number) {
  return new Intl.NumberFormat("en-MY").format(n);
}
function money(c: number) {
  return new Intl.NumberFormat("en-MY", { style: "currency", currency: "MYR" }).format(c / 100);
}

function AdminDashboard() {
  const fn = useServerFn(getAdminAnalytics);
  const { data, isLoading, error } = useQuery({ queryKey: ["admin-analytics"], queryFn: () => fn() });

  const cards = data
    ? [
        { label: "Total users", value: fmt(data.total_users) },
        { label: "Total clubs", value: fmt(data.total_clubs) },
        { label: "Sessions (7d)", value: fmt(data.sessions_7d) },
        { label: "Tournaments", value: fmt(data.total_tournaments) },
        { label: "Orders today", value: fmt(data.orders_today) },
        { label: "GMV (7d)", value: money(data.gmv_7d_cents) },
        { label: "Open reports", value: fmt(data.open_reports), accent: data.open_reports > 0 },
        {
          label: "Pending payments",
          value: fmt(data.pending_payments),
          accent: data.pending_payments > 0,
        },
      ]
    : [];

  return (
    <div className="p-6 md:p-10">
      <h1 className="font-display text-3xl font-bold text-emerald-50">Dashboard</h1>
      <p className="mt-1 text-sm text-emerald-200/60">Platform overview</p>

      {isLoading && <p className="mt-10 text-emerald-200/50">Loading…</p>}
      {error && <p className="mt-10 text-rose-400">{(error as any).message}</p>}

      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => (
          <div
            key={c.label}
            className={`rounded-2xl border p-5 ${
              c.accent
                ? "border-amber-500/40 bg-amber-500/5"
                : "border-emerald-900/40 bg-black/40"
            }`}
          >
            <p className="text-[11px] uppercase tracking-widest text-emerald-200/50">{c.label}</p>
            <p className="mt-2 font-display text-3xl font-bold text-emerald-50">{c.value}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

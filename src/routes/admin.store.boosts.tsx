import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Zap, RefreshCw, Search, Filter } from "lucide-react";
import { adminListBoosts } from "@/lib/store-boosts.functions";
import { requireAdminSession } from "@/lib/admin-guard";

export const Route = createFileRoute("/admin/store/boosts")({
  beforeLoad: ({ location }) => requireAdminSession("admin.store.boosts", location.pathname),
  component: BoostsAdminPage,
});

type Row = {
  id: string;
  userId: string;
  multiplier: number;
  expiresAt: string;
  source: "store" | "membership";
  orderId: string | null;
  createdAt: string;
  active: boolean;
};

function fmtRemaining(iso: string) {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return "expired";
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

function BoostsAdminPage() {
  const list = useServerFn(adminListBoosts);
  const [status, setStatus] = useState<"all" | "active" | "expired">("all");
  const [source, setSource] = useState<"all" | "store" | "membership">("all");
  const [q, setQ] = useState("");

  const { data, isLoading, error, refetch, isFetching } = useQuery<Row[]>({
    queryKey: ["admin-xp-boosts"],
    queryFn: () => list({ data: { limit: 200 } }) as Promise<Row[]>,
    staleTime: 15_000,
  });

  const rows = useMemo(() => {
    let r = data ?? [];
    if (status !== "all") r = r.filter((x) => (status === "active" ? x.active : !x.active));
    if (source !== "all") r = r.filter((x) => x.source === source);
    if (q.trim()) {
      const needle = q.trim().toLowerCase();
      r = r.filter(
        (x) =>
          x.userId.toLowerCase().includes(needle) ||
          (x.orderId ?? "").toLowerCase().includes(needle) ||
          x.id.toLowerCase().includes(needle),
      );
    }
    return r;
  }, [data, status, source, q]);

  const activeCount = (data ?? []).filter((r) => r.active).length;
  const expiredCount = (data ?? []).filter((r) => !r.active).length;

  return (
    <div className="p-4 md:p-8">
      <header className="mb-6 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-amber-500/15 text-amber-300">
            <Zap className="h-5 w-5" />
          </span>
          <div>
            <h1 className="font-display text-2xl font-bold text-emerald-50">XP Boosts</h1>
            <p className="text-xs text-emerald-100/60">
              Support audit — active and expired Power-Ups linked to orders and users.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => refetch()}
          disabled={isFetching}
          className="inline-flex items-center gap-2 rounded-md border border-emerald-800/60 bg-black/30 px-3 py-1.5 text-sm text-emerald-100 hover:border-emerald-500/60 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </header>

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Total" value={data?.length ?? 0} />
        <StatCard label="Active" value={activeCount} tone="active" />
        <StatCard label="Expired" value={expiredCount} tone="muted" />
        <StatCard label="Store · Membership" value={`${(data ?? []).filter((r) => r.source === "store").length} · ${(data ?? []).filter((r) => r.source === "membership").length}`} />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-100/40" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search user, order, boost id…"
            className="w-72 rounded-md border border-emerald-900/50 bg-black/30 py-1.5 pl-8 pr-3 text-sm text-emerald-50 placeholder:text-emerald-100/40 focus:border-emerald-500/60 focus:outline-none"
          />
        </div>
        <FilterPill icon={Filter} label="Status" value={status} onChange={(v) => setStatus(v as any)} options={["all", "active", "expired"]} />
        <FilterPill icon={Filter} label="Source" value={source} onChange={(v) => setSource(v as any)} options={["all", "store", "membership"]} />
      </div>

      {error ? (
        <div className="rounded-md border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-100">
          {(error as any)?.message ?? "Failed to load boosts."}
        </div>
      ) : isLoading ? (
        <div className="rounded-md border border-emerald-900/40 bg-black/20 p-6 text-sm text-emerald-100/60">
          Loading boosts…
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-md border border-emerald-900/40 bg-black/20 p-6 text-sm text-emerald-100/60">
          No boosts match your filters.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-emerald-900/40 bg-black/20">
          <table className="min-w-full text-sm">
            <thead className="bg-emerald-950/40 text-left text-[11px] uppercase tracking-wider text-emerald-100/60">
              <tr>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Multiplier</th>
                <th className="px-3 py-2">Source</th>
                <th className="px-3 py-2">User ID</th>
                <th className="px-3 py-2">Order ID</th>
                <th className="px-3 py-2">Expires</th>
                <th className="px-3 py-2">Remaining</th>
                <th className="px-3 py-2">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-emerald-900/30 text-emerald-50/90">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-emerald-900/10">
                  <td className="px-3 py-2">
                    <span
                      className={
                        r.active
                          ? "rounded-full border border-emerald-400/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] uppercase tracking-wider text-emerald-200"
                          : "rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] uppercase tracking-wider text-white/50"
                      }
                    >
                      {r.active ? "Active" : "Expired"}
                    </span>
                  </td>
                  <td className="px-3 py-2 font-mono">x{r.multiplier}</td>
                  <td className="px-3 py-2 capitalize">{r.source}</td>
                  <td className="px-3 py-2 font-mono text-xs">{r.userId}</td>
                  <td className="px-3 py-2 font-mono text-xs">{r.orderId ?? "—"}</td>
                  <td className="px-3 py-2 text-xs">{new Date(r.expiresAt).toLocaleString()}</td>
                  <td className="px-3 py-2 text-xs">{r.active ? fmtRemaining(r.expiresAt) : "—"}</td>
                  <td className="px-3 py-2 text-xs">{new Date(r.createdAt).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function StatCard({ label, value, tone }: { label: string; value: string | number; tone?: "active" | "muted" }) {
  const border =
    tone === "active"
      ? "border-emerald-500/40 bg-emerald-500/5"
      : tone === "muted"
        ? "border-white/10 bg-white/5"
        : "border-emerald-900/40 bg-black/20";
  return (
    <div className={`rounded-lg border ${border} p-3`}>
      <div className="text-[10px] uppercase tracking-wider text-emerald-100/60">{label}</div>
      <div className="mt-1 font-display text-xl font-semibold text-emerald-50">{value}</div>
    </div>
  );
}

function FilterPill({
  icon: Icon,
  label,
  value,
  onChange,
  options,
}: {
  icon: any;
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
}) {
  return (
    <label className="inline-flex items-center gap-2 rounded-md border border-emerald-900/50 bg-black/30 px-2 py-1 text-xs text-emerald-100/80">
      <Icon className="h-3.5 w-3.5 text-emerald-100/50" />
      <span className="uppercase tracking-wider text-emerald-100/50">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="bg-transparent text-emerald-50 focus:outline-none"
      >
        {options.map((o) => (
          <option key={o} value={o} className="bg-black">
            {o}
          </option>
        ))}
      </select>
    </label>
  );
}

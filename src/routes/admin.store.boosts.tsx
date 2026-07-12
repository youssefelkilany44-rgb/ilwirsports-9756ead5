import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { toast } from "sonner";
import { zodValidator, fallback } from "@tanstack/zod-adapter";
import { z } from "zod";
import {
  Zap,
  RefreshCw,
  Search,
  Filter,
  Download,
  X,
  ChevronUp,
  ChevronDown,
  Loader2,
} from "lucide-react";
import { adminListBoosts, adminGetOrderDetails } from "@/lib/store-boosts.functions";
import { requireAdminSession } from "@/lib/admin-guard";
import { downloadCSV } from "@/lib/admin-export";

const searchSchema = z.object({
  status: fallback(z.string(), "all").default("all"),
  source: fallback(z.string(), "all").default("all"),
  q: fallback(z.string(), "").default(""),
  sortKey: fallback(z.string(), "createdAt").default("createdAt"),
  sortDir: fallback(z.string(), "desc").default("desc"),
  page: fallback(z.number().int(), 0).default(0),
  orderId: fallback(z.string(), "").default(""),
});

export const Route = createFileRoute("/admin/store/boosts")({
  beforeLoad: ({ location }) => requireAdminSession("admin.store.boosts", location.pathname),
  validateSearch: zodValidator(searchSchema),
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

type SortKey = "createdAt" | "expiresAt" | "multiplier" | "source" | "active";
type SortDir = "asc" | "desc";

const PAGE_SIZE = 25;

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
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  const status = (search.status as "all" | "active" | "expired") ?? "all";
  const source = (search.source as "all" | "store" | "membership") ?? "all";
  const q = search.q ?? "";
  const sortKey = (search.sortKey as SortKey) ?? "createdAt";
  const sortDir = (search.sortDir as SortDir) ?? "desc";
  const page = search.page ?? 0;
  const openOrderId = search.orderId || null;

  const setSearch = (patch: Record<string, unknown>) =>
    navigate({ search: (prev: any) => ({ ...prev, ...patch }), replace: true });

  const { data, isLoading, error, refetch, isFetching } = useQuery<Row[]>({
    queryKey: ["admin-xp-boosts"],
    queryFn: () => list({ data: { limit: 200 } }) as Promise<Row[]>,
    staleTime: 15_000,
  });

  const filtered = useMemo(() => {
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
    const dir = sortDir === "asc" ? 1 : -1;
    r = [...r].sort((a, b) => {
      const av = a[sortKey] as unknown as string | number | boolean;
      const bv = b[sortKey] as unknown as string | number | boolean;
      if (av === bv) return 0;
      return av > bv ? dir : -dir;
    });
    return r;
  }, [data, status, source, q, sortKey, sortDir]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const paged = filtered.slice(currentPage * PAGE_SIZE, currentPage * PAGE_SIZE + PAGE_SIZE);

  const activeCount = (data ?? []).filter((r) => r.active).length;
  const expiredCount = (data ?? []).filter((r) => !r.active).length;

  const toggleSort = (k: SortKey) => {
    if (sortKey === k) setSearch({ sortDir: sortDir === "asc" ? "desc" : "asc", page: 0 });
    else setSearch({ sortKey: k, sortDir: "desc", page: 0 });
  };

  const exportCsv = () => {
    if (filtered.length === 0) {
      toast.error("Nothing to export for the current filters");
      return;
    }
    try {
      const header = [
        "id",
        "status",
        "multiplier",
        "source",
        "user_id",
        "order_id",
        "expires_at",
        "created_at",
      ];
      const rows: (string | number)[][] = [header];
      for (const r of paged) {
        rows.push([
          r.id,
          r.active ? "active" : "expired",
          r.multiplier,
          r.source,
          r.userId,
          r.orderId ?? "",
          r.expiresAt,
          r.createdAt,
        ]);
      }
      const stamp = new Date().toISOString().slice(0, 10);
      downloadCSV(`xp-boosts-${status}-${source}-p${currentPage + 1}-${stamp}.csv`, rows);
      toast.success(`Exported ${paged.length} row${paged.length === 1 ? "" : "s"} (current page)`);
    } catch (e: any) {
      toast.error(e?.message ?? "Export failed");
    }
  };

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
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportCsv}
            disabled={isLoading || filtered.length === 0}
            className="inline-flex items-center gap-2 rounded-md border border-emerald-800/60 bg-black/30 px-3 py-1.5 text-sm text-emerald-100 hover:border-emerald-500/60 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="inline-flex items-center gap-2 rounded-md border border-emerald-800/60 bg-black/30 px-3 py-1.5 text-sm text-emerald-100 hover:border-emerald-500/60 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </header>

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Total" value={data?.length ?? 0} />
        <StatCard label="Active" value={activeCount} tone="active" />
        <StatCard label="Expired" value={expiredCount} tone="muted" />
        <StatCard
          label="Store · Membership"
          value={`${(data ?? []).filter((r) => r.source === "store").length} · ${(data ?? []).filter((r) => r.source === "membership").length}`}
        />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-100/40" />
          <input
            value={q}
            onChange={(e) => setSearch({ q: e.target.value, page: 0 })}
            placeholder="Search user, order, boost id…"
            className="w-72 rounded-md border border-emerald-900/50 bg-black/30 py-1.5 pl-8 pr-3 text-sm text-emerald-50 placeholder:text-emerald-100/40 focus:border-emerald-500/60 focus:outline-none"
          />
        </div>
        <FilterPill
          icon={Filter}
          label="Status"
          value={status}
          onChange={(v) => setSearch({ status: v, page: 0 })}
          options={["all", "active", "expired"]}
        />
        <FilterPill
          icon={Filter}
          label="Source"
          value={source}
          onChange={(v) => setSearch({ source: v, page: 0 })}
          options={["all", "store", "membership"]}
        />
      </div>

      {error ? (
        <div className="rounded-md border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-100">
          We couldn't load the boost history right now. Try refreshing the page in a moment.
        </div>
      ) : isLoading ? (
        <div className="flex items-center gap-2 rounded-md border border-emerald-900/40 bg-black/20 p-6 text-sm text-emerald-100/70">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading boost history…
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-md border border-emerald-900/40 bg-black/20 p-6 text-sm text-emerald-100/70">
          {(data?.length ?? 0) === 0
            ? "No XP boosts have been activated yet. Once a player buys or unlocks one, it will show up here."
            : "Nothing matches your filters. Try clearing the search box or resetting Status / Source above."}
        </div>
      ) : (
        <>
          {/* Desktop / tablet: full sortable table */}
          <div className="hidden overflow-x-auto rounded-lg border border-emerald-900/40 bg-black/20 md:block">
            <table className="min-w-full text-sm">
              <thead className="bg-emerald-950/40 text-left text-[11px] uppercase tracking-wider text-emerald-100/60">
                <tr>
                  <SortableTh
                    label="Status"
                    k="active"
                    sortKey={sortKey}
                    sortDir={sortDir}
                    onClick={toggleSort}
                  />
                  <SortableTh
                    label="Multiplier"
                    k="multiplier"
                    sortKey={sortKey}
                    sortDir={sortDir}
                    onClick={toggleSort}
                  />
                  <SortableTh
                    label="Source"
                    k="source"
                    sortKey={sortKey}
                    sortDir={sortDir}
                    onClick={toggleSort}
                  />
                  <th className="px-3 py-2">User ID</th>
                  <th className="px-3 py-2">Order ID</th>
                  <SortableTh
                    label="Expires"
                    k="expiresAt"
                    sortKey={sortKey}
                    sortDir={sortDir}
                    onClick={toggleSort}
                  />
                  <th className="px-3 py-2">Remaining</th>
                  <SortableTh
                    label="Created"
                    k="createdAt"
                    sortKey={sortKey}
                    sortDir={sortDir}
                    onClick={toggleSort}
                  />
                </tr>
              </thead>
              <tbody className="divide-y divide-emerald-900/30 text-emerald-50/90">
                {paged.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => r.orderId && setSearch({ orderId: r.orderId })}
                    className={`hover:bg-emerald-900/10 ${r.orderId ? "cursor-pointer" : "cursor-default"}`}
                    title={r.orderId ? "View linked order" : "No linked order"}
                  >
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
                    <td className="px-3 py-2 font-mono text-xs">
                      {r.orderId ? (
                        <span className="underline decoration-dotted underline-offset-2">
                          {r.orderId}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-3 py-2 text-xs">{new Date(r.expiresAt).toLocaleString()}</td>
                    <td className="px-3 py-2 text-xs">
                      {r.active ? fmtRemaining(r.expiresAt) : "—"}
                    </td>
                    <td className="px-3 py-2 text-xs">{new Date(r.createdAt).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile: card list — no horizontal swipe needed */}
          <ul className="space-y-2 md:hidden">
            {paged.map((r) => (
              <li
                key={r.id}
                onClick={() => r.orderId && setSearch({ orderId: r.orderId })}
                className={`rounded-xl border border-emerald-900/40 bg-black/30 p-3 ${r.orderId ? "cursor-pointer active:bg-emerald-900/20" : ""}`}
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span
                    className={
                      r.active
                        ? "rounded-full border border-emerald-400/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] uppercase tracking-wider text-emerald-200"
                        : "rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] uppercase tracking-wider text-white/50"
                    }
                  >
                    {r.active ? "Active" : "Expired"}
                  </span>
                  <span className="font-mono text-sm text-emerald-100">x{r.multiplier}</span>
                </div>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[11px] text-emerald-100/80">
                  <dt className="text-emerald-200/50">Source</dt>
                  <dd className="capitalize text-right">{r.source}</dd>
                  <dt className="text-emerald-200/50">User</dt>
                  <dd className="truncate text-right font-mono">{r.userId}</dd>
                  <dt className="text-emerald-200/50">Order</dt>
                  <dd className="truncate text-right font-mono">
                    {r.orderId ? (
                      <span className="underline decoration-dotted underline-offset-2">
                        {r.orderId}
                      </span>
                    ) : (
                      "—"
                    )}
                  </dd>
                  <dt className="text-emerald-200/50">Expires</dt>
                  <dd className="text-right">{new Date(r.expiresAt).toLocaleString()}</dd>
                  <dt className="text-emerald-200/50">Remaining</dt>
                  <dd className="text-right">{r.active ? fmtRemaining(r.expiresAt) : "—"}</dd>
                  <dt className="text-emerald-200/50">Created</dt>
                  <dd className="text-right">{new Date(r.createdAt).toLocaleString()}</dd>
                </dl>
                {r.orderId && (
                  <p className="mt-2 text-[10px] uppercase tracking-wider text-emerald-300/60">
                    Tap to view linked order
                  </p>
                )}
              </li>
            ))}
          </ul>

          <div className="mt-3 flex items-center justify-between text-xs text-emerald-100/60">
            <div>
              Showing {currentPage * PAGE_SIZE + 1}–
              {Math.min((currentPage + 1) * PAGE_SIZE, filtered.length)} of {filtered.length}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSearch({ page: Math.max(0, currentPage - 1) })}
                disabled={currentPage === 0}
                className="rounded-md border border-emerald-900/50 bg-black/30 px-2.5 py-1 text-emerald-100 hover:border-emerald-500/60 disabled:opacity-40"
              >
                Prev
              </button>
              <span>
                Page {currentPage + 1} / {pageCount}
              </span>
              <button
                type="button"
                onClick={() => setSearch({ page: Math.min(pageCount - 1, currentPage + 1) })}
                disabled={currentPage >= pageCount - 1}
                className="rounded-md border border-emerald-900/50 bg-black/30 px-2.5 py-1 text-emerald-100 hover:border-emerald-500/60 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}

      {openOrderId && (
        <OrderDetailsModal orderId={openOrderId} onClose={() => setSearch({ orderId: "" })} />
      )}
    </div>
  );
}

function SortableTh({
  label,
  k,
  sortKey,
  sortDir,
  onClick,
}: {
  label: string;
  k: SortKey;
  sortKey: SortKey;
  sortDir: SortDir;
  onClick: (k: SortKey) => void;
}) {
  const active = sortKey === k;
  return (
    <th className="px-3 py-2">
      <button
        type="button"
        onClick={() => onClick(k)}
        className={`inline-flex items-center gap-1 uppercase tracking-wider ${active ? "text-emerald-200" : "text-emerald-100/60"}`}
      >
        {label}
        {active ? (
          sortDir === "asc" ? (
            <ChevronUp className="h-3 w-3" />
          ) : (
            <ChevronDown className="h-3 w-3" />
          )
        ) : null}
      </button>
    </th>
  );
}

function OrderDetailsModal({ orderId, onClose }: { orderId: string; onClose: () => void }) {
  const getOrder = useServerFn(adminGetOrderDetails);
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-order-details", orderId],
    queryFn: () => getOrder({ data: { orderId } }),
    staleTime: 30_000,
  });

  const money = (cents: number | null | undefined, cur?: string) =>
    typeof cents === "number" ? `${(cents / 100).toFixed(2)} ${cur ?? ""}`.trim() : "—";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-2xl overflow-hidden rounded-2xl border border-emerald-800/60 bg-[#0a1512] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between border-b border-emerald-900/60 px-5 py-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-emerald-50">Order details</h2>
            <p className="font-mono text-[11px] text-emerald-100/50">{orderId}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-emerald-100/70 hover:bg-white/5 hover:text-emerald-50"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </header>
        <div className="max-h-[70vh] overflow-y-auto p-5 text-sm text-emerald-50/90">
          {isLoading ? (
            <p className="flex items-center gap-2 text-emerald-100/70">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading order details…
            </p>
          ) : error ? (
            <p className="text-rose-200">
              We couldn't load this order. It may have been deleted, or the connection dropped —
              close this and try again.
            </p>
          ) : !data ? (
            <p className="text-emerald-100/70">This order is no longer available.</p>
          ) : (
            <>
              <dl className="grid grid-cols-2 gap-3">
                <Info label="Status" value={data.status} />
                <Info
                  label="User"
                  value={<span className="font-mono text-xs">{data.userId}</span>}
                />
                <Info label="Subtotal" value={money(data.subtotalCents, data.currency)} />
                <Info label="Shipping" value={money(data.shippingCents, data.currency)} />
                <Info label="Total" value={money(data.totalCents, data.currency)} />
                <Info label="Tracking" value={data.trackingNumber ?? "—"} />
                <Info
                  label="Ship to"
                  value={
                    [data.shippingCity, data.shippingCountry].filter(Boolean).join(", ") || "—"
                  }
                />
                <Info label="Created" value={new Date(data.createdAt).toLocaleString()} />
              </dl>

              <h3 className="mt-5 mb-2 font-display text-sm font-semibold text-emerald-100">
                Items ({data.items.length})
              </h3>
              <div className="overflow-hidden rounded-lg border border-emerald-900/50">
                <table className="min-w-full text-xs">
                  <thead className="bg-emerald-950/40 text-left text-[10px] uppercase tracking-wider text-emerald-100/60">
                    <tr>
                      <th className="px-3 py-2">Product</th>
                      <th className="px-3 py-2">Variant</th>
                      <th className="px-3 py-2">Qty</th>
                      <th className="px-3 py-2">Price</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-emerald-900/30">
                    {data.items.map((i: any) => (
                      <tr key={i.id}>
                        <td className="px-3 py-2">{i.productTitle ?? "—"}</td>
                        <td className="px-3 py-2 text-emerald-100/70">{i.variantLabel ?? "—"}</td>
                        <td className="px-3 py-2">{i.quantity}</td>
                        <td className="px-3 py-2">{money(i.unitPriceCents, data.currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Info({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[10px] uppercase tracking-wider text-emerald-100/50">{label}</dt>
      <dd className="mt-0.5 text-sm text-emerald-50">{value}</dd>
    </div>
  );
}

function StatCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: string | number;
  tone?: "active" | "muted";
}) {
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

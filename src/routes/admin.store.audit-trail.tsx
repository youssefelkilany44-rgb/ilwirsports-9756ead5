/**
 * Admin — Product Audit Trail.
 *
 * Compliance-focused view of restore + publish events per product from
 * `store_audit_log`. Search by product/action, filter by timestamp,
 * export to CSV. Admin-only via server fn (RLS + role check).
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { listProductAuditTrail } from "@/lib/product-drafts.functions";
import { downloadCSV } from "@/lib/admin-export";
import { Download, Loader2, Search } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/store/audit-trail")({
  component: AuditTrailPage,
});

function AuditTrailPage() {
  const load = useServerFn(listProductAuditTrail);
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const params = useMemo(
    () => ({
      search: search || null,
      from: from ? new Date(from).toISOString() : null,
      to: to ? new Date(to + "T23:59:59").toISOString() : null,
      limit: 200,
    }),
    [search, from, to],
  );
  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["admin-store-product-audit-trail", params],
    queryFn: () => load({ data: params }),
  });
  const rows = data ?? [];

  const onExport = () => {
    if (!rows.length) {
      toast.error("Nothing to export in the current filter.");
      return;
    }
    const header = ["timestamp", "action", "product", "product_id", "actor"];
    const body = rows.map((r: any) => [
      new Date(r.created_at).toISOString(),
      r.action,
      r.product_title,
      r.entity_id ?? "",
      r.actor ?? "system",
    ]);
    downloadCSV(`product-audit-trail-${new Date().toISOString().slice(0, 10)}.csv`, [
      header,
      ...body,
    ]);
    toast.success(`Exported ${rows.length} audit row(s).`);
  };

  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl text-pearl">Product audit trail</h1>
          <p className="mt-1 text-sm text-emerald-200/70">
            Every draft restore and product publish, per product — for compliance and support.
          </p>
        </div>
        <button
          onClick={onExport}
          disabled={!rows.length}
          className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-4 py-1.5 text-sm text-emerald-100 ring-1 ring-emerald-400/30 hover:bg-emerald-500/25 disabled:opacity-40"
        >
          <Download className="h-3.5 w-3.5" /> Export CSV
        </button>
      </header>

      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-2xl border border-emerald-900/40 bg-black/30 p-3 text-xs">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-emerald-200/40" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by product, action, or product id…"
            className="w-full rounded-lg border border-emerald-900/40 bg-black/40 py-1.5 pl-8 pr-3 text-emerald-50 outline-none focus:border-emerald-500/50"
          />
        </div>
        <label className="text-emerald-300/70">From</label>
        <input
          type="date"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
          className="rounded-lg border border-emerald-900/40 bg-black/40 px-2 py-1.5 text-emerald-50"
        />
        <label className="text-emerald-300/70">To</label>
        <input
          type="date"
          value={to}
          onChange={(e) => setTo(e.target.value)}
          className="rounded-lg border border-emerald-900/40 bg-black/40 px-2 py-1.5 text-emerald-50"
        />
        <button
          onClick={() => refetch()}
          disabled={isFetching}
          className="ml-auto rounded-full bg-emerald-500/15 px-3 py-1 text-emerald-100 ring-1 ring-emerald-400/30 hover:bg-emerald-500/25 disabled:opacity-50"
        >
          {isFetching ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      {isLoading ? (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-900/40 bg-black/30 p-6 text-emerald-200/80">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading audit trail…
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-100">
          No restore or publish events match the current filters.
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-emerald-900/40 bg-black/30">
          <table className="w-full text-left text-sm">
            <thead className="bg-emerald-950/40 text-[11px] uppercase tracking-widest text-emerald-200/60">
              <tr>
                <th className="px-4 py-3">When</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Actor</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r: any) => (
                <tr key={r.id} className="border-t border-emerald-900/30 hover:bg-emerald-500/5">
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-emerald-200/70">
                    {new Date(r.created_at).toLocaleString()}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[11px] ring-1 ${
                        r.action === "product_published"
                          ? "bg-emerald-500/15 text-emerald-100 ring-emerald-400/30"
                          : "bg-amber-500/15 text-amber-100 ring-amber-400/30"
                      }`}
                    >
                      {r.action === "product_published" ? "Published" : "Draft restored"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-emerald-50/90">
                    <div className="truncate">{r.product_title}</div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] text-emerald-200/40">
                        {r.entity_id}
                      </span>
                      {r.entity_id && (
                        <Link
                          to="/admin/store/audit-events/$productId"
                          params={{ productId: r.entity_id }}
                          className="text-[10px] text-emerald-300 hover:underline"
                          title="Open per-product events + date-range CSV export"
                        >
                          View events →
                        </Link>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-emerald-200/60">
                    {r.actor ? r.actor.slice(0, 8) : "system"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/**
 * Admin — Per-product audit events.
 *
 * Dedicated view for one product's restore + publish history, powered by
 * the same server function as the audit trail page (mirrors the MCP
 * `list_product_audit_events` tool). Includes a date-range CSV export
 * scoped to the selected product.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { listProductAuditTrail } from "@/lib/product-drafts.functions";
import { downloadCSV } from "@/lib/admin-export";
import { ArrowLeft, Download, Loader2 } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/store/audit-events/$productId")({
  component: ProductAuditEventsPage,
});

function ProductAuditEventsPage() {
  const { productId } = Route.useParams();
  const load = useServerFn(listProductAuditTrail);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const params = useMemo(
    () => ({
      search: productId,
      from: from ? new Date(from).toISOString() : null,
      to: to ? new Date(to + "T23:59:59").toISOString() : null,
      limit: 500,
    }),
    [productId, from, to],
  );
  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["admin-product-audit-events", productId, params],
    queryFn: () => load({ data: params }),
  });
  const rows = ((data ?? []) as any[]).filter((r) => r.entity_id === productId);
  const productTitle = rows[0]?.product_title ?? "(unknown product)";

  const onExport = () => {
    if (!rows.length) {
      toast.error("Nothing to export for the current range.");
      return;
    }
    const header = ["timestamp", "action", "product_id", "actor", "details"];
    const body = rows.map((r) => [
      new Date(r.created_at).toISOString(),
      r.action,
      r.entity_id ?? "",
      r.actor ?? "system",
      r.after ? JSON.stringify(r.after) : "",
    ]);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadCSV(`product-${productId.slice(0, 8)}-audit-${stamp}.csv`, [header, ...body]);
    toast.success(`Exported ${rows.length} event(s) for this product.`);
  };

  return (
    <div className="mx-auto max-w-4xl p-4 sm:p-6">
      <Link
        to="/admin/store/audit-trail"
        className="mb-3 inline-flex items-center gap-1 text-xs text-emerald-300/70 hover:text-emerald-200"
      >
        <ArrowLeft className="h-3 w-3" /> All products
      </Link>
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl text-pearl">{productTitle}</h1>
          <p className="mt-1 font-mono text-[11px] text-emerald-200/50">{productId}</p>
          <p className="mt-1 text-sm text-emerald-200/70">
            Every draft restore and publish for this product — including timestamps and actor.
          </p>
        </div>
        <button
          onClick={onExport}
          disabled={!rows.length}
          className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-4 py-1.5 text-sm text-emerald-100 ring-1 ring-emerald-400/30 hover:bg-emerald-500/25 disabled:opacity-40"
          title="Export events for this product in the selected date range as CSV"
        >
          <Download className="h-3.5 w-3.5" /> Export CSV
        </button>
      </header>

      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-2xl border border-emerald-900/40 bg-black/30 p-3 text-xs">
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
          <Loader2 className="h-4 w-4 animate-spin" /> Loading events…
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-100">
          No restore or publish events for this product in the selected range.
        </div>
      ) : (
        <ol className="space-y-2">
          {rows.map((r) => (
            <li
              key={r.id}
              className="rounded-2xl border border-emerald-900/40 bg-black/30 p-3 text-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`inline-flex rounded-full px-2 py-0.5 text-[11px] ring-1 ${
                    r.action === "product_published"
                      ? "bg-emerald-500/15 text-emerald-100 ring-emerald-400/30"
                      : "bg-amber-500/15 text-amber-100 ring-amber-400/30"
                  }`}
                >
                  {r.action === "product_published" ? "Published" : "Draft restored"}
                </span>
                <time className="text-xs text-emerald-200/70">
                  {new Date(r.created_at).toLocaleString()}
                </time>
              </div>
              <div className="mt-1 font-mono text-[11px] text-emerald-200/50">
                actor: {r.actor ? r.actor.slice(0, 8) : "system"}
              </div>
              {r.after && (
                <pre className="mt-2 overflow-x-auto rounded-lg bg-black/40 p-2 text-[10px] text-emerald-100/70">
                  {JSON.stringify(r.after, null, 2)}
                </pre>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

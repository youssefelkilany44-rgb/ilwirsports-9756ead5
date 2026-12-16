import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronLeft, Download, Shield, ExternalLink } from "lucide-react";
import { listAuthorizationOutcomes } from "@/lib/authorization-outcomes.functions";
import { toast } from "sonner";
import { csvCell } from "@/lib/csv";

export const Route = createFileRoute("/admin/authorization-outcomes")({
  head: () => ({ meta: [{ title: "Authorization Outcomes · ILWIR Admin" }] }),
  component: Page,
});

const PAGE_SIZE = 50;

type Row = {
  source: "notification" | "payment";
  id: string;
  user_id: string | null;
  at: string;
  category: string | null;
  status: string;
  detail: string | null;
  notification_id?: string | null;
  dedup_key?: string | null;
  payment_id?: string | null;
  session_id?: string | null;
};

function deepLink(r: Row): string | null {
  if (r.source === "notification") {
    const q = new URLSearchParams();
    q.set("delivery", r.id);
    if (r.notification_id) q.set("notification", r.notification_id);
    if (r.dedup_key) q.set("dedup", r.dedup_key);
    return `/admin/notifications/monitoring?${q.toString()}`;
  }
  if (r.payment_id) {
    const q = new URLSearchParams();
    q.set("payment_id", r.payment_id);
    if (r.session_id) q.set("session_id", r.session_id);
    q.set("audit", r.id);
    return `/admin/payments?${q.toString()}`;
  }
  return null;
}

function toCsv(rows: Row[]): string {
  const headers = [
    "at",
    "source",
    "category",
    "status",
    "user_id",
    "payment_id",
    "session_id",
    "notification_id",
    "dedup_key",
    "detail",
  ];
  // Formula-neutralised, not just quoted: a host's free-text payment reason is
  // exported here, and a leading =, +, - or @ would run in a spreadsheet.
  const esc = (v: unknown) => csvCell(v);
  return [
    headers.join(","),
    ...rows.map((r) =>
      [
        r.at,
        r.source,
        r.category ?? "",
        r.status,
        r.user_id ?? "",
        r.payment_id ?? "",
        r.session_id ?? "",
        r.notification_id ?? "",
        r.dedup_key ?? "",
        r.detail ?? "",
      ]
        .map(esc)
        .join(","),
    ),
  ].join("\n");
}

function Page() {
  const fetchFn = useServerFn(listAuthorizationOutcomes);
  const [category, setCategory] = useState("");
  const [userId, setUserId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(0);
  const [exporting, setExporting] = useState(false);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["authz-outcomes", category, userId, from, to, page],
    queryFn: () =>
      fetchFn({
        data: {
          limit: PAGE_SIZE,
          offset: page * PAGE_SIZE,
          category: category || undefined,
          userId: userId || undefined,
          from: from ? new Date(from).toISOString() : undefined,
          to: to ? new Date(to).toISOString() : undefined,
        },
      }),
  });

  const rows = (data?.rows ?? []) as Row[];
  const counts = data?.counts;
  const totalEstimate = useMemo(() => {
    if (!counts) return null;
    const n = (counts.notifications ?? 0) + (counts.payments ?? 0);
    return n;
  }, [counts]);

  async function exportCsv() {
    if (exporting) return;
    setExporting(true);
    try {
      const all: Row[] = [];
      for (let i = 0; i < 4; i++) {
        const res = await fetchFn({
          data: {
            limit: 500,
            offset: i * 500,
            category: category || undefined,
            userId: userId || undefined,
            from: from ? new Date(from).toISOString() : undefined,
            to: to ? new Date(to).toISOString() : undefined,
          },
        });
        all.push(...((res?.rows ?? []) as Row[]));
        if ((res?.rows?.length ?? 0) < 500) break;
      }
      const csv = toCsv(all);
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `authorization-outcomes-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(`Exported ${all.length} authorization outcomes.`);
    } catch {
      toast.error("Export failed. No CSV was downloaded. Retry when the source is available.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="min-h-screen bg-background p-4 md:p-6">
      <div className="mx-auto max-w-6xl space-y-4">
        <div className="flex items-center gap-3">
          <Link
            to="/admin"
            className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <ChevronLeft className="h-4 w-4" /> Admin
          </Link>
          <h1 className="flex items-center gap-2 text-xl font-semibold">
            <Shield className="h-5 w-5" /> Authorization Outcomes
          </h1>
        </div>

        <div className="flex flex-wrap items-end gap-2 rounded-lg border bg-card p-3">
          <input
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(0);
            }}
            placeholder="Category"
            className="h-9 rounded-md border bg-background px-3 text-sm"
            data-testid="authz-filter-category"
          />
          <input
            value={userId}
            onChange={(e) => {
              setUserId(e.target.value);
              setPage(0);
            }}
            placeholder="user_id / actor_id (uuid)"
            className="h-9 min-w-[260px] rounded-md border bg-background px-3 text-sm"
            data-testid="authz-filter-user"
          />
          <label className="flex flex-col text-xs text-muted-foreground">
            From
            <input
              type="datetime-local"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(0);
              }}
              className="h-9 rounded-md border bg-background px-2 text-sm"
              data-testid="authz-filter-from"
            />
          </label>
          <label className="flex flex-col text-xs text-muted-foreground">
            To
            <input
              type="datetime-local"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(0);
              }}
              className="h-9 rounded-md border bg-background px-2 text-sm"
              data-testid="authz-filter-to"
            />
          </label>
          <button
            onClick={() => refetch()}
            className="h-9 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground"
          >
            Refresh
          </button>
          <button
            onClick={exportCsv}
            disabled={exporting}
            aria-busy={exporting}
            className="inline-flex h-9 items-center gap-1 rounded-md border px-3 text-sm font-medium disabled:opacity-50"
            data-testid="authz-export-csv"
          >
            <Download className="h-4 w-4" /> {exporting ? "Exporting…" : "CSV"}
          </button>
        </div>

        {error && (
          <div
            className="rounded-md border border-destructive bg-destructive/10 p-3 text-sm text-destructive"
            data-testid="authz-error"
          >
            Authorization outcomes could not be loaded. No records were changed. Retry the query.
          </div>
        )}

        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full text-sm" data-testid="authz-table">
            <thead className="bg-muted/40 text-left">
              <tr>
                <th className="p-2">When</th>
                <th className="p-2">Source</th>
                <th className="p-2">Category / Action</th>
                <th className="p-2">User</th>
                <th className="p-2">Status</th>
                <th className="p-2">Detail</th>
                <th className="p-2">Link</th>
              </tr>
            </thead>
            <tbody>
              {isLoading && (
                <tr>
                  <td colSpan={7} className="p-4 text-center text-muted-foreground">
                    Loading…
                  </td>
                </tr>
              )}
              {!isLoading &&
                rows.map((r) => {
                  const href = deepLink(r);
                  return (
                    <tr key={`${r.source}:${r.id}`} className="border-t">
                      <td className="p-2 whitespace-nowrap">
                        {r.at ? new Date(r.at).toLocaleString() : "—"}
                      </td>
                      <td className="p-2">{r.source}</td>
                      <td className="p-2">{r.category ?? "—"}</td>
                      <td className="p-2 font-mono text-xs">{r.user_id ?? "—"}</td>
                      <td className="p-2">{r.status}</td>
                      <td className="p-2 font-mono text-xs text-muted-foreground">
                        {r.detail ?? "—"}
                      </td>
                      <td className="p-2">
                        {href ? (
                          <a
                            href={href}
                            className="inline-flex items-center gap-1 text-xs text-primary underline underline-offset-2"
                            data-testid="authz-deep-link"
                          >
                            Open <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              {!isLoading && rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="p-4 text-center text-muted-foreground">
                    No outcomes yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between text-sm">
          <div className="text-xs text-muted-foreground">
            Page {page + 1}
            {totalEstimate != null && <> · ~{totalEstimate} matching rows across both sources</>}
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={page === 0}
              className="h-8 rounded-md border px-3 text-sm disabled:opacity-40"
              data-testid="authz-prev"
            >
              Previous
            </button>
            <button
              onClick={() => setPage((p) => p + 1)}
              disabled={rows.length < PAGE_SIZE}
              className="h-8 rounded-md border px-3 text-sm disabled:opacity-40"
              data-testid="authz-next"
            >
              Next
            </button>
          </div>
        </div>

        <p className="text-xs text-muted-foreground">
          Breadcrumbs format matches the test pipeline on{" "}
          <Link to="/admin/notifications/monitoring" className="underline underline-offset-2">
            /admin/notifications/monitoring
          </Link>
          {": "}
          {
            "`delivered` / `skipped:<reason>` for notifications, `<prev> → <new>` for payment authorization transitions."
          }
        </p>
      </div>
    </div>
  );
}


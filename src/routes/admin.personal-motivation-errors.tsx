import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { requireAdminSession } from "@/lib/admin-guard";
import { getRecentPersonalMotivationIssues } from "@/lib/personal-motivation.functions";

export const Route = createFileRoute("/admin/personal-motivation-errors")({
  validateSearch: (search: Record<string, unknown>) => ({
    userId: typeof search.userId === "string" ? search.userId : undefined,
  }),
  beforeLoad: ({ location }) =>
    requireAdminSession("admin.personal-motivation-errors", location.pathname),
  component: AdminPersonalMotivationErrorsPage,
});

const PAGE_SIZE = 25;

function AdminPersonalMotivationErrorsPage() {
  const { userId: initialUserId } = Route.useSearch();
  const fetchIssues = useServerFn(getRecentPersonalMotivationIssues);
  const [limit, setLimit] = useState(200);
  const [query, setQuery] = useState(initialUserId ?? "");
  const [reason, setReason] = useState<string>("all");
  const [surface, setSurface] = useState<string>("all");
  const [page, setPage] = useState(0);

  const { data, isLoading, refetch, isFetching, error } = useQuery({
    queryKey: ["admin", "personal-motivation-errors", limit],
    queryFn: () => fetchIssues({ data: { limit } }),
    refetchOnWindowFocus: false,
    retry: false,
  });

  const allIssues = data?.issues ?? [];

  const reasons = useMemo(
    () => Array.from(new Set(allIssues.map((i) => i.reason).filter(Boolean))).sort(),
    [allIssues],
  );
  const surfaces = useMemo(
    () => Array.from(new Set(allIssues.map((i) => i.surface).filter(Boolean))).sort() as string[],
    [allIssues],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allIssues.filter((i) => {
      if (reason !== "all" && i.reason !== reason) return false;
      if (surface !== "all" && (i.surface ?? "") !== surface) return false;
      if (!q) return true;
      return [i.reason, i.surface, i.requestId, i.sessionId, i.userId, i.path, i.message]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [allIssues, query, reason, surface]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const paged = filtered.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  return (
    <div className="container max-w-5xl py-8 space-y-6">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Personal Motivation · Runtime Errors</h1>
          <p className="text-sm text-muted-foreground">
            {filtered.length} of {allIssues.length} loaded (buffer cap {data?.bufferMax ?? 500}).
            Persisted across redeploys.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={limit}
            onChange={(e) => {
              setLimit(Number(e.target.value));
              setPage(0);
            }}
            className="rounded-md border border-border bg-background px-2 py-1.5 text-sm"
          >
            <option value={50}>50</option>
            <option value={100}>100</option>
            <option value={200}>200</option>
            <option value={500}>500</option>
          </select>
          <button
            onClick={() => refetch()}
            disabled={isFetching}
            className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-accent disabled:opacity-50"
          >
            {isFetching ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </header>

      <div className="flex flex-wrap gap-2 rounded-md border border-border bg-muted/20 p-3 text-sm">
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(0);
          }}
          placeholder="Search reason, message, path, request/session/user id…"
          className="flex-1 min-w-[240px] rounded-md border border-border bg-background px-2 py-1.5"
        />
        <select
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            setPage(0);
          }}
          className="rounded-md border border-border bg-background px-2 py-1.5"
        >
          <option value="all">All reasons</option>
          {reasons.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        <select
          value={surface}
          onChange={(e) => {
            setSurface(e.target.value);
            setPage(0);
          }}
          className="rounded-md border border-border bg-background px-2 py-1.5"
        >
          <option value="all">All surfaces</option>
          {surfaces.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        {(query || reason !== "all" || surface !== "all") && (
          <button
            onClick={() => {
              setQuery("");
              setReason("all");
              setSurface("all");
              setPage(0);
            }}
            className="rounded-md border border-border px-2 py-1.5 hover:bg-accent"
          >
            Clear
          </button>
        )}
      </div>

      {error ? (
        <div className="rounded-md border border-destructive/30 bg-destructive/10 p-4 text-sm">
          {error instanceof Error ? error.message : "Failed to load issues."}
        </div>
      ) : isLoading ? (
        <div className="text-sm text-muted-foreground">Loading…</div>
      ) : !filtered.length ? (
        <div className="rounded-md border border-border p-6 text-sm text-muted-foreground">
          {allIssues.length
            ? "No issues match the current filters."
            : "No personal-motivation runtime errors recorded."}
        </div>
      ) : (
        <>
          <div className="overflow-hidden rounded-md border border-border">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left">Timestamp</th>
                  <th className="px-3 py-2 text-left">Reason</th>
                  <th className="px-3 py-2 text-left">Surface</th>
                  <th className="px-3 py-2 text-left">Request ID</th>
                  <th className="px-3 py-2 text-left">Session / User</th>
                  <th className="px-3 py-2 text-left">Path</th>
                  <th className="px-3 py-2 text-left">Message</th>
                </tr>
              </thead>
              <tbody>
                {paged.map((iss, i) => (
                  <tr key={`${iss.at}-${i}`} className="border-t border-border align-top">
                    <td className="px-3 py-2 whitespace-nowrap font-mono text-xs">{iss.at}</td>
                    <td className="px-3 py-2">{iss.reason}</td>
                    <td className="px-3 py-2">{iss.surface ?? "—"}</td>
                    <td className="px-3 py-2 font-mono text-xs">{iss.requestId ?? "—"}</td>
                    <td className="px-3 py-2 font-mono text-xs">
                      {iss.sessionId ?? "—"}
                      {iss.userId ? (
                        <div className="text-muted-foreground">u:{iss.userId}</div>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs">{iss.path ?? "—"}</td>
                    <td className="px-3 py-2 text-xs">{iss.message ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between text-sm">
            <div className="text-muted-foreground">
              Page {safePage + 1} of {pageCount} · showing {paged.length} of {filtered.length}
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                disabled={safePage === 0}
                className="rounded-md border border-border px-3 py-1.5 hover:bg-accent disabled:opacity-40"
              >
                ← Prev
              </button>
              <button
                onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
                disabled={safePage >= pageCount - 1}
                className="rounded-md border border-border px-3 py-1.5 hover:bg-accent disabled:opacity-40"
              >
                Next →
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { requireAdminSession } from "@/lib/admin-guard";
import { getRecentPersonalMotivationIssues } from "@/lib/personal-motivation.functions";

export const Route = createFileRoute("/admin/personal-motivation-errors")({
  beforeLoad: ({ location }) =>
    requireAdminSession("admin.personal-motivation-errors", location.pathname),
  component: AdminPersonalMotivationErrorsPage,
});

function AdminPersonalMotivationErrorsPage() {
  const fetchIssues = useServerFn(getRecentPersonalMotivationIssues);
  const { data, isLoading, refetch, isFetching, error } = useQuery({
    queryKey: ["admin", "personal-motivation-errors"],
    queryFn: () => fetchIssues({ data: { limit: 50 } }),
    refetchOnWindowFocus: false,
    retry: false,
  });

  return (
    <div className="container max-w-5xl py-8 space-y-6">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Personal Motivation · Runtime Errors</h1>
          <p className="text-sm text-muted-foreground">
            Last {data?.bufferMax ?? 100} structured runtime issues from in-process logs.
          </p>
        </div>
        <button
          onClick={() => refetch()}
          disabled={isFetching}
          className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-accent disabled:opacity-50"
        >
          {isFetching ? "Refreshing…" : "Refresh"}
        </button>
      </header>

      {error ? (
        <div className="rounded-md border border-destructive/30 bg-destructive/10 p-4 text-sm">
          {error instanceof Error ? error.message : "Failed to load issues."}
        </div>
      ) : isLoading ? (
        <div className="text-sm text-muted-foreground">Loading…</div>
      ) : !data?.issues?.length ? (
        <div className="rounded-md border border-border p-6 text-sm text-muted-foreground">
          No personal-motivation runtime errors recorded.
        </div>
      ) : (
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
              {data.issues.map((iss, i) => (
                <tr key={`${iss.at}-${i}`} className="border-t border-border align-top">
                  <td className="px-3 py-2 whitespace-nowrap font-mono text-xs">{iss.at}</td>
                  <td className="px-3 py-2">{iss.reason}</td>
                  <td className="px-3 py-2">{iss.surface ?? "—"}</td>
                  <td className="px-3 py-2 font-mono text-xs">{iss.requestId ?? "—"}</td>
                  <td className="px-3 py-2 font-mono text-xs">
                    {iss.sessionId ?? "—"}
                    {iss.userId ? <div className="text-muted-foreground">u:{iss.userId}</div> : null}
                  </td>
                  <td className="px-3 py-2 font-mono text-xs">{iss.path ?? "—"}</td>
                  <td className="px-3 py-2 text-xs">{iss.message ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

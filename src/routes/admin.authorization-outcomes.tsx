import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronLeft, Shield } from "lucide-react";
import { listAuthorizationOutcomes } from "@/lib/authorization-outcomes.functions";

export const Route = createFileRoute("/admin/authorization-outcomes")({
  head: () => ({ meta: [{ title: "Authorization Outcomes · ILWIR Admin" }] }),
  component: Page,
});

function Page() {
  const fetchFn = useServerFn(listAuthorizationOutcomes);
  const [category, setCategory] = useState("");
  const [userId, setUserId] = useState("");

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["authz-outcomes", category, userId],
    queryFn: () =>
      fetchFn({
        data: {
          limit: 100,
          category: category || undefined,
          userId: userId || undefined,
        },
      }),
  });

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

        <div className="flex flex-wrap gap-2 rounded-lg border bg-card p-3">
          <input
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Category (e.g. session_reminder)"
            className="h-9 rounded-md border bg-background px-3 text-sm"
          />
          <input
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            placeholder="user_id / actor_id (uuid)"
            className="h-9 min-w-[280px] rounded-md border bg-background px-3 text-sm"
          />
          <button
            onClick={() => refetch()}
            className="h-9 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground"
          >
            Refresh
          </button>
        </div>

        {error && (
          <div className="rounded-md border border-destructive bg-destructive/10 p-3 text-sm text-destructive">
            {(error as Error).message}
          </div>
        )}

        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left">
              <tr>
                <th className="p-2">When</th>
                <th className="p-2">Source</th>
                <th className="p-2">Category / Action</th>
                <th className="p-2">User</th>
                <th className="p-2">Status</th>
                <th className="p-2">Detail</th>
              </tr>
            </thead>
            <tbody>
              {isLoading && (
                <tr>
                  <td colSpan={6} className="p-4 text-center text-muted-foreground">
                    Loading…
                  </td>
                </tr>
              )}
              {!isLoading &&
                (data?.rows ?? []).map((r) => (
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
                  </tr>
                ))}
              {!isLoading && (data?.rows ?? []).length === 0 && (
                <tr>
                  <td colSpan={6} className="p-4 text-center text-muted-foreground">
                    No outcomes yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <p className="text-xs text-muted-foreground">
          Breadcrumbs format matches the test pipeline on{" "}
          <Link
            to="/admin/notifications/monitoring"
            className="underline underline-offset-2"
          >
            /admin/notifications/monitoring
          </Link>
          {": "}
          {"`delivered` / `skipped:<reason>` for notifications, `<prev> → <new>` for payment authorization transitions."}
        </p>
      </div>
    </div>
  );
}

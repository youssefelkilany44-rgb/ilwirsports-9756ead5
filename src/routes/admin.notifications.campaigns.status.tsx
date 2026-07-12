/**
 * Admin: push campaign status board.
 * Groups push_campaigns by status (draft / queued / sending / sent / failed / cancelled)
 * and shows per-row scheduled_at / created_at / updated_at timestamps.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

const STATUSES = ["draft", "queued", "sending", "sent", "failed", "cancelled"] as const;
type Status = (typeof STATUSES)[number];

export const Route = createFileRoute("/admin/notifications/campaigns/status")({
  head: () => ({ meta: [{ title: "Campaign Status · ILWIR Admin" }] }),
  component: CampaignStatusPage,
});

function CampaignStatusPage() {
  const [status, setStatus] = useState<Status | "all">("all");

  const { data, isLoading, error, refetch, isRefetching } = useQuery({
    queryKey: ["admin", "push_campaigns", "status", status],
    queryFn: async () => {
      let q = supabase
        .from("push_campaigns")
        .select("id,title,category,status,audience,scheduled_at,created_at,updated_at")
        .order("created_at", { ascending: false })
        .limit(200);
      if (status !== "all") q = q.eq("status", status);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });

  const buckets = useMemo(() => {
    const map: Record<
      Status,
      typeof data extends infer T ? Extract<T, unknown[]> : never
    > = Object.fromEntries(STATUSES.map((s) => [s, [] as unknown[]])) as never;
    (data ?? []).forEach((row: any) => {
      const s = (STATUSES as readonly string[]).includes(row.status) ? row.status : "draft";
      (map as any)[s].push(row);
    });
    return map as unknown as Record<Status, any[]>;
  }, [data]);

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Campaign Status</h1>
          <p className="text-sm text-muted-foreground">
            Push notification campaigns grouped by lifecycle status.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/admin/notifications/campaigns"
            className="rounded-md border px-3 py-1.5 text-sm hover:bg-muted"
          >
            ← Campaign Center
          </Link>
          <button
            onClick={() => refetch()}
            className="rounded-md border px-3 py-1.5 text-sm hover:bg-muted"
            disabled={isRefetching}
          >
            {isRefetching ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </header>

      <div className="mb-4 flex flex-wrap gap-2">
        <FilterChip active={status === "all"} onClick={() => setStatus("all")} label="All" />
        {STATUSES.map((s) => (
          <FilterChip
            key={s}
            active={status === s}
            onClick={() => setStatus(s)}
            label={`${s} (${buckets[s]?.length ?? 0})`}
          />
        ))}
      </div>

      {isLoading ? (
        <div className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
          Loading campaigns…
        </div>
      ) : error ? (
        <div className="rounded-lg border border-destructive/50 bg-destructive/5 p-4 text-sm text-destructive">
          Failed to load: {(error as Error).message}
        </div>
      ) : (data ?? []).length === 0 ? (
        <div className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
          No campaigns match this filter.
        </div>
      ) : (
        <div className="space-y-6">
          {STATUSES.filter((s) => status === "all" || status === s).map((s) =>
            buckets[s]?.length ? (
              <section key={s}>
                <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  {s} — {buckets[s].length}
                </h2>
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2">Title</th>
                        <th className="px-3 py-2">Category</th>
                        <th className="px-3 py-2">Scheduled</th>
                        <th className="px-3 py-2">Created</th>
                        <th className="px-3 py-2">Updated</th>
                      </tr>
                    </thead>
                    <tbody>
                      {buckets[s].map((row) => (
                        <tr key={row.id} className="border-t">
                          <td className="px-3 py-2 font-medium">{row.title}</td>
                          <td className="px-3 py-2">{row.category ?? "—"}</td>
                          <td className="px-3 py-2 text-muted-foreground">
                            {fmt(row.scheduled_at)}
                          </td>
                          <td className="px-3 py-2 text-muted-foreground">{fmt(row.created_at)}</td>
                          <td className="px-3 py-2 text-muted-foreground">{fmt(row.updated_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ) : null,
          )}
        </div>
      )}
    </div>
  );
}

function FilterChip({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded-full border px-3 py-1 text-xs capitalize transition ${
        active ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"
      }`}
    >
      {label}
    </button>
  );
}

function fmt(v: string | null | undefined): string {
  if (!v) return "—";
  try {
    return new Date(v).toLocaleString();
  } catch {
    return String(v);
  }
}

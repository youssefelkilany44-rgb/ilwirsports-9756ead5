import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { listReports, resolveReport } from "@/lib/admin.functions";
import { Flag } from "lucide-react";

export const Route = createFileRoute("/admin/reports")({ component: ReportsPage });

const STATUSES = ["open", "reviewing", "resolved", "dismissed"] as const;
type Status = (typeof STATUSES)[number];

function ReportsPage() {
  const [status, setStatus] = useState<Status>("open");
  const list = useServerFn(listReports);
  const resolve = useServerFn(resolveReport);
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["admin-reports", status],
    queryFn: () => list({ data: { status } }),
  });

  const mut = useMutation({
    mutationFn: (v: { id: string; status: Status; note?: string }) => resolve({ data: v }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-reports"] }),
  });

  return (
    <div className="p-6 md:p-10">
      <div className="flex items-center gap-3">
        <Flag className="h-6 w-6 text-emerald-300" />
        <h1 className="font-display text-3xl font-bold text-emerald-50">Reports</h1>
      </div>
      <p className="mt-1 text-sm text-emerald-200/60">Moderate flagged content</p>

      <div className="mt-6 flex flex-wrap gap-2">
        {STATUSES.map((s) => (
          <button
            key={s}
            onClick={() => setStatus(s)}
            className={`rounded-full px-4 py-1.5 text-xs uppercase tracking-wider ${
              status === s
                ? "bg-emerald-500/20 text-emerald-100 ring-1 ring-emerald-400/40"
                : "bg-black/40 text-emerald-200/60 ring-1 ring-emerald-900/40"
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      <div className="mt-6 space-y-3">
        {isLoading && <p className="text-emerald-200/50">Loading…</p>}
        {data?.length === 0 && <p className="text-emerald-200/50">No reports.</p>}
        {(data ?? []).map((r: any) => (
          <div
            key={r.id}
            className="rounded-2xl border border-emerald-900/40 bg-black/40 p-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-display text-sm uppercase tracking-widest text-amber-300/80">
                  {r.target_type} · {r.reason}
                </p>
                <p className="mt-1 text-xs text-emerald-200/40">target {r.target_id}</p>
                {r.details && (
                  <p className="mt-3 max-w-2xl text-sm text-emerald-100/80">{r.details}</p>
                )}
                <p className="mt-2 text-[11px] text-emerald-200/40">
                  {new Date(r.created_at).toLocaleString()} · status: {r.status}
                </p>
                {r.resolution_note && (
                  <p className="mt-2 text-xs text-emerald-200/60">Note: {r.resolution_note}</p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {(["reviewing", "resolved", "dismissed"] as const).map((next) => (
                  <button
                    key={next}
                    onClick={() => {
                      const note =
                        next !== "reviewing"
                          ? prompt(`Note for ${next}? (optional)`) ?? undefined
                          : undefined;
                      mut.mutate({ id: r.id, status: next, note: note || undefined });
                    }}
                    disabled={mut.isPending}
                    className="rounded-full bg-emerald-500/15 px-3 py-1.5 text-xs uppercase tracking-wider text-emerald-100 ring-1 ring-emerald-400/30 hover:bg-emerald-500/25 disabled:opacity-50"
                  >
                    {next}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Crown, Loader2, RotateCcw, Eye, Sparkles } from "lucide-react";
import { getMvpAuditLog } from "@/lib/mvp.functions";

export const Route = createFileRoute("/admin/mvp")({
  head: () => ({ meta: [{ title: "MVP Audit · ILWIR" }] }),
  component: MvpAuditPage,
});

function fmtDateTime(iso: string) {
  return new Date(iso).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const ACTION_META: Record<string, { label: string; tone: string; icon: any }> = {
  award: { label: "Award", tone: "border-gold/50 bg-gold/10 text-gold", icon: Crown },
  revoke: { label: "Revoke", tone: "border-destructive/50 bg-destructive/10 text-destructive", icon: RotateCcw },
  suggestions_view: { label: "Suggestions shown", tone: "border-emerald-core/40 bg-emerald-core/10 text-emerald-glow", icon: Eye },
};

function MvpAuditPage() {
  const fn = useServerFn(getMvpAuditLog);
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-mvp-audit"],
    queryFn: () => fn({ data: { limit: 200 } }),
    refetchInterval: 60_000,
  });

  const entries = data?.entries ?? [];

  return (
    <div className="p-5 md:p-8 lg:p-10">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">Fairness audit</p>
          <h1 className="mt-1 font-display text-2xl font-bold text-pearl">MVP Decision Log</h1>
          <p className="mt-1 text-sm text-mist">
            Every MVP award, revocation, and suggestion view recorded for fairness review.
          </p>
        </div>
        <Link
          to="/admin"
          className="rounded-full border border-border bg-card px-3 py-1.5 text-xs font-bold uppercase tracking-[0.18em] text-mist"
        >
          Back
        </Link>
      </div>

      {error ? (
        <div className="mt-6 rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
          {(error as Error).message}
        </div>
      ) : isLoading ? (
        <div className="grid place-items-center py-16 text-mist">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      ) : entries.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-border bg-card/60 p-8 text-center text-mist">
          No MVP activity yet.
        </div>
      ) : (
        <div className="mt-6 overflow-hidden rounded-3xl border border-border bg-card/60">
          <table className="w-full text-left text-sm">
            <thead className="bg-onyx/40 text-[10px] uppercase tracking-[0.18em] text-mist">
              <tr>
                <th className="px-4 py-3">When</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Host</th>
                <th className="px-4 py-3">Player</th>
                <th className="px-4 py-3">Session</th>
                <th className="px-4 py-3">Notes</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e: any) => {
                const meta = ACTION_META[e.action] ?? {
                  label: e.action,
                  tone: "border-border bg-card text-mist",
                  icon: Sparkles,
                };
                const Icon = meta.icon;
                return (
                  <tr key={e.id} className="border-t border-border/60 align-top">
                    <td className="px-4 py-3 text-mist whitespace-nowrap">{fmtDateTime(e.created_at)}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.18em] ${meta.tone}`}>
                        <Icon className="h-3 w-3" />
                        {meta.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-pearl">{e.category ?? "—"}</td>
                    <td className="px-4 py-3 text-pearl">{e.actor?.display_name ?? "—"}</td>
                    <td className="px-4 py-3 text-pearl">
                      {e.target?.display_name ?? "—"}
                      {e.ai_suggested && (
                        <span className="ml-1.5 rounded-full border border-emerald-core/40 bg-emerald-core/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-emerald-glow">
                          AI
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {e.session_id ? (
                        <Link
                          to="/sessions/$sessionId"
                          params={{ sessionId: e.session_id }}
                          className="text-emerald-glow underline-offset-2 hover:underline"
                        >
                          {e.session?.title ?? e.session_id.slice(0, 8)}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-3 text-mist max-w-[280px]">
                      {e.reason ?? (e.action === "suggestions_view"
                        ? `${(e.metadata?.candidate_ids?.length ?? 0)} candidates`
                        : "—")}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
